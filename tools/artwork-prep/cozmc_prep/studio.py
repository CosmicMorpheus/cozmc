"""Holo Studio import limits.

The Studio is not part of this package. ``DOCUMENTED`` holds the numbers read
from the built BEX-signed Holo Studio (see docs/SPEC.md, A7).
``detect_limits`` can confirm that a supplied Studio (a ``studio/studio.js``, or
a built Studio ``.html`` file) still contains those numbers; it never reads
different numbers out of the source.
"""
from __future__ import annotations

import hashlib
import os
import re
import stat
from dataclasses import dataclass, replace


@dataclass(frozen=True)
class StudioLimits:
    upload_bytes: int
    embedded_chars: int
    art_types: tuple[str, ...]
    signature_types: tuple[str, ...]
    source: str                 # 'documented' | 'detected'
    note: str
    max_pixels: int = 48_000_000       # width * height of an embedded or uploaded image
    preset_bytes: int = 50_000_000     # size of a preset file the Studio will open
    text_maxlength: int = 28           # the Studio's three text boxes
    source_sha256: str | None = None   # of the file the numbers were found in
    webp_confirmed: bool = False       # the file's own image pattern names webp


DOCUMENTED = StudioLimits(
    upload_bytes=17_825_792,
    embedded_chars=24_000_000,
    art_types=("image/webp", "image/png", "image/jpeg"),
    signature_types=("image/webp", "image/png"),
    source="documented",
    note="Read from the built BEX-signed Holo Studio (docs/SPEC.md, A7). No Studio was supplied to this run, "
         "or the one supplied did not show the numbers, so they are not confirmed here.",
)

_DETECTED_NOTE = ("The upload, embedded-length and pixel limits were found in the supplied Studio. Finding the "
                  "numbers does not prove how the Studio applies them.")

# A built Studio is about 8 MB with its embedded pictures; anything far bigger is not read.
_MAX_SOURCE_BYTES = 64 * 2**20

# The number must stand alone: not part of a longer number, a name or a colour such as #24e6.
_ALONE = r"(?<![\w.$#]){}(?![\w$]|\.\d)"
_UPLOAD = re.compile(_ALONE.format(r"(?:17825792|17\s*\*\s*1024\s*\*\s*1024|17\s*\*\s*2\s*\*\*\s*20)"))
_EMBEDDED = re.compile(_ALONE.format(r"(?:24000000|24e6|24_000_000)"))
_PIXELS = re.compile(_ALONE.format(r"(?:48000000|48e6|48_000_000)"))
# The Studio's own test for an embedded picture, e.g. /^data:image\/(png|webp|jpeg);base64,/i
_WEBP = re.compile(r"data:image\\?/\((?:[a-z]+\|)*webp(?:\|[a-z]+)*\);base64")


def _read_text(path) -> str | None:
    """A regular, modest, UTF-8 text file's content, or None for anything else."""
    try:
        if not stat.S_ISREG(os.lstat(path).st_mode):         # no symlink, device or pipe
            return None
        # Where the system has them, O_NOFOLLOW and O_NONBLOCK cover a swap for a link or a pipe
        # after the check above; the opened file is then checked again.
        handle = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
    except (OSError, ValueError):
        return None
    try:
        with os.fdopen(handle, "rb") as source:
            if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
                return None
            raw = source.read(_MAX_SOURCE_BYTES + 1)             # one byte over the cap shows it is too big
    except OSError:
        return None
    if len(raw) > _MAX_SOURCE_BYTES or b"\x00" in raw:
        return None
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return None


def detect_limits(studio_source) -> StudioLimits | None:
    """Limits marked 'detected' when one Studio file holds the upload, embedded-length and pixel
    limits, else None.

    ``studio_source`` may be a built Studio ``.html`` file, the folder that contains
    ``studio/studio.js``, or the ``studio`` folder itself. This is a text search, not an
    analysis of the script.
    """
    if studio_source is None:
        return None
    try:
        root = os.fspath(studio_source)
    except TypeError:
        return None
    if not isinstance(root, str):
        return None
    candidates = [root] if root.lower().endswith((".html", ".htm")) else [
        os.path.join(root, "studio", "studio.js"), os.path.join(root, "studio.js")]
    for path in candidates:
        text = _read_text(path)
        if text is not None and _UPLOAD.search(text) and _EMBEDDED.search(text) and _PIXELS.search(text):
            return replace(DOCUMENTED, source="detected", note=_DETECTED_NOTE,
                           source_sha256=hashlib.sha256(text.encode("utf-8")).hexdigest(),
                           webp_confirmed=bool(_WEBP.search(text)))
    return None


def fits_pixels(limits, width, height) -> bool:
    """True when a picture of this size is within the Studio's pixel cap (the cap itself fits)."""
    return all(isinstance(n, int) and not isinstance(n, bool) and n > 0 for n in (width, height)) \
        and width * height <= limits.max_pixels


def fits_upload(limits, size) -> bool:
    """True when a file of ``size`` bytes is within the Studio's upload cap (the cap itself fits)."""
    return isinstance(size, int) and not isinstance(size, bool) and 0 <= size <= limits.upload_bytes


def fits_embedded(limits, uri) -> bool:
    """True when an embedded image string is within the Studio's length cap (the cap itself fits).

    The Studio measures a JavaScript string, so length is counted in UTF-16 units.
    """
    if not isinstance(uri, str):
        return False
    units = len(uri) if uri.isascii() else len(uri.encode("utf-16-le", "surrogatepass")) // 2
    return units <= limits.embedded_chars
