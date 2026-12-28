#!/usr/bin/env python3
"""Local review server for a prepared output folder.

Serves three fixed roots on 127.0.0.1 only, for looking at the review page in a browser:

    /        the folder given with --public (catalog.json, gallery/, artists/, presets/)
    /kit/    ./kit  (the renderer: the supplied scripts, cozmc-card.js with one local repair)
    /web/    ./web  (the adapter and the review page at /web/preview/)

GET and HEAD only. A request is answered only when its path, once decoded, names a regular file of a
known type that really lies inside its root; everything else is a 404. There are no directory listings,
nothing is written, and request lines are never logged: they are input.

    python3 -B tools/serve.py --public OUT/public [--port 8765] [--csp]
"""
from __future__ import annotations

import argparse
import os
import stat
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote_to_bytes

TOOL_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webp": "image/webp",
    ".png": "image/png",
    ".svg": "image/svg+xml",
}

# The website's policy (netlify.toml there sends it report-only; here --csp enforces it).
SITE_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob: https:; connect-src 'self' data:; worker-src 'self' blob:; "
    "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)
# An SVG opened as a page of its own could run script from a supplied file. As an <img> it never can;
# this keeps it inert when someone opens its address directly, with or without --csp.
SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox"

class ReviewHandler(BaseHTTPRequestHandler):
    """Static files from the three roots. `roots`, `hosts` and `csp` are set on a subclass by main()."""

    roots: dict[str, str] = {}
    hosts: frozenset[str] = frozenset()
    csp = False

    timeout = 30  # seconds a silent connection may hold a thread

    def version_string(self):
        return "cozmc-review"

    def log_message(self, format, *args):  # noqa: A002 (the base class's parameter name)
        """Nothing is logged: the request line and headers are raw input."""

    def send_error(self, code, message=None, explain=None):
        """The base class reports malformed requests through here; answer without echoing any of the request."""
        self._plain(code)

    def do_GET(self):
        self._serve()

    def do_HEAD(self):
        self._serve()

    def _refuse_method(self):
        self._plain(405, [("Allow", "GET, HEAD")])

    do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = _refuse_method

    def _serve(self):
        # A page on another site can point a name at 127.0.0.1 and read this server through it. A request
        # that did not ask for this server by its own address is refused.
        if self.headers.get("Host", "").lower() not in self.hosts:
            return self._plain(403)
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if path == "/favicon.ico":
            return self._head(204, [])
        found = self._resolve(path)
        if found is None:
            return self._plain(404)
        data, content_type = found
        extra = [("Content-Security-Policy", SVG_CSP)] if content_type == TYPES[".svg"] else []
        self._head(200, [("Content-Type", content_type), ("Content-Length", str(len(data))), *extra])
        if self.command != "HEAD":
            self.wfile.write(data)

    def _resolve(self, path: str):
        """The file's bytes and type for a request path, or None when the path is not to be served."""
        if not path.startswith("/"):
            return None
        try:
            path = unquote_to_bytes(path).decode("utf-8")
        except UnicodeDecodeError:
            return None
        if "\\" in path or any(ord(char) < 32 or ord(char) == 127 for char in path):
            return None
        parts = path[1:].split("/")
        if parts[-1] == "":
            parts[-1] = "index.html"  # a folder address shows its index page or nothing; never a listing
        # No empty, "." or ".." component, and no hidden file.
        if any(part == "" or part.startswith(".") for part in parts):
            return None
        content_type = TYPES.get(os.path.splitext(parts[-1])[1])
        if content_type is None:
            return None
        name = parts[0] if parts[0] in ("kit", "web") and len(parts) > 1 else "public"
        root = self.roots[name]
        real = os.path.realpath(os.path.join(root, *(parts if name == "public" else parts[1:])))
        # After every symlink is followed, the file must still be inside its root.
        try:
            if os.path.commonpath([real, root]) != root:
                return None
        except ValueError:  # no common path at all (another drive)
            return None
        try:
            # realpath left no symlink in the path; O_NOFOLLOW refuses one swapped in since.
            fd = os.open(real, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
        except OSError:
            return None
        try:
            if not stat.S_ISREG(os.fstat(fd).st_mode):
                return None
            with os.fdopen(fd, "rb", closefd=False) as handle:
                return handle.read(), content_type
        finally:
            os.close(fd)

    def _head(self, status: int, headers):
        self.send_response(status)
        for name, value in headers:
            self.send_header(name, value)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        # Review files are not for other sites to embed while this server runs.
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        if self.csp:
            self.send_header("Content-Security-Policy", SITE_CSP)
        self.end_headers()

    def _plain(self, status: int, headers=()):
        body = (HTTPStatus(status).phrase + "\n").encode("ascii")
        self._head(status, [("Content-Type", "text/plain; charset=utf-8"), ("Content-Length", str(len(body))), *headers])
        if self.command != "HEAD":
            self.wfile.write(body)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Serve a prepared public folder, ./kit and ./web on 127.0.0.1 for review.")
    parser.add_argument("--public", required=True, help="the prepared output's public folder (must exist)")
    parser.add_argument("--port", type=int, default=8765, help="port on 127.0.0.1 (0 picks a free one; default 8765)")
    parser.add_argument("--csp", action="store_true", help="send the website's content policy, enforced")
    args = parser.parse_args(argv)
    if not os.path.isdir(args.public):
        parser.error("--public must be an existing folder")
    if not 0 <= args.port <= 65535:
        parser.error("--port must be between 0 and 65535")
    roots = {"public": args.public, "kit": os.path.join(TOOL_ROOT, "kit"), "web": os.path.join(TOOL_ROOT, "web")}
    for name in ("kit", "web"):
        if not os.path.isdir(roots[name]):
            parser.error(f"the tool's {name} folder is missing")
    roots = {name: os.path.realpath(path) for name, path in roots.items()}

    handler = type("Handler", (ReviewHandler,), {"roots": roots, "csp": args.csp})
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    except OSError:
        parser.error("could not open that port on 127.0.0.1")
    port = server.server_address[1]
    handler.hosts = frozenset({f"127.0.0.1:{port}", f"localhost:{port}"})
    print(f"Serving on http://127.0.0.1:{port}/", flush=True)
    print(f"Review page: http://127.0.0.1:{port}/web/preview/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
