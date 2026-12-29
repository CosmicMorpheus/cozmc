"""Privacy screens: private key names, public-text patterns and the scan of a finished output folder.

Nothing here prints or returns the text it matched. A screen answers with pattern ids only; a scan
finding names the file (or a digest of its path), what kind of place was hit and the pattern id.

These are screens for review, not proof of absence: they catch the common shapes of an address, a date,
a time, a place or a key. A hit means "a person must look", and no hit does not mean "safe".
"""
from __future__ import annotations

import base64
import binascii
import importlib
import json
import os
import re
import stat
import unicodedata

from .codes import PrepError, digest, safe_label

# Words that mark a manifest key as naming private data. Matched as substrings of the key after it is
# lower-cased and stripped of everything but letters and digits, so "birthDate", "date_of_birth",
# "seed-phrase" and "PrivateKey" all match. The price of substring matching is that a key such as
# "transparent" (it holds "parent") also counts as private; unknown keys block either way.
_PRIVATE_KEY_WORDS = (
    "birth", "dob", "born", "wallet", "address", "customer", "owner", "holder", "email", "phone",
    "parent", "chart", "starprint", "companion", "mnemonic", "secret", "privatekey", "seedphrase",
    "latitude", "longitude", "timezone",
)


def private_key_name(key) -> bool:
    """True when a key name suggests private data (birth details, wallets, contact or location)."""
    if not isinstance(key, str):
        return False
    folded = "".join(ch for ch in unicodedata.normalize("NFKC", key).casefold() if ch.isalnum())
    return any(word in folded for word in _PRIVATE_KEY_WORDS)


_DASH = r"[-\u2010-\u2015\u2212]"       # hyphen-minus, the Unicode hyphens and dashes, minus sign
_SIGN = r"[-+\u2212]?"

_SEP = rf"(?:[\s,./]|{_DASH}){{1,3}}"      # between the parts of a written date
_MONTH = (r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?"
          r"|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?")
_DAY = r"(?:3[01]|[12]\d|0?[1-9])(?:st|nd|rd|th)?"
_YEAR = r"'?(?:\d{4}|\d{2})(?!\d)"
_STREET = r"(?i:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|court|way)"

# Pattern ids in the order they are reported. Every expression is written to run in linear time:
# bounded repeats, no nested unbounded repeats.
_PATTERNS = (
    # 58 base32 characters in either case: an address typed in lower case is still an address.
    ("algorand_address", re.compile(r"[A-Za-z2-7]{58}")),
    ("email", re.compile(r"[^\s@]{1,64}@[^\s@.]{1,63}(?:\.[^\s@.]{1,63})+")),
    # Any scheme://, or a bare www. host.
    ("url", re.compile(r"[a-z][a-z0-9+.\-]{1,15}://|(?<![a-z0-9])www\.[a-z0-9\-]", re.IGNORECASE)),
    # Year first: 1990-04-17, 1990/4/17, 1990.04.17.
    ("iso_date", re.compile(rf"(?<!\d)\d{{4}}(?:{_DASH}|[/.])\d{{1,2}}(?:{_DASH}|[/.])\d{{1,2}}(?!\d)")),
    # Year last: 4/17/1990, 4/17/90, 17.04.1990, 17-04-1990. A dotted or dashed date needs a four-digit
    # year, so that a version number such as 3.13.18 is not read as a date.
    ("slash_date", re.compile(
        rf"(?<!\d)\d{{1,2}}/\d{{1,2}}/(?:\d{{4}}|\d{{2}})(?!\d)"
        rf"|(?<!\d)\d{{1,2}}(?:{_DASH}|\.)\d{{1,2}}(?:{_DASH}|\.)\d{{4}}(?!\d)")),
    # A month by name with a day AND a year, in any order: 17 April 1990, April 17, 1990, 17 Apr 90,
    # 1990 April 17. A month name alone, or with one number only, is not a date ("May the road rise",
    # "March of the Reapers", "12 May flowers").
    ("month_date", re.compile(
        rf"(?<![\dA-Za-z]){_DAY}{_SEP}(?:of\s{{1,3}})?{_MONTH}{_SEP}{_YEAR}"
        rf"|(?<![A-Za-z]){_MONTH}{_SEP}{_DAY}{_SEP}{_YEAR}"
        rf"|(?<!\d)\d{{4}}{_SEP}{_MONTH}{_SEP}{_DAY}(?!\d)", re.IGNORECASE)),
    # 07:45, 7:45 pm, 19:45:10, an hour with am/pm (7 pm), and hour and minutes written with a dot or a
    # space when am/pm follows (7.45pm, 7 45 am).
    ("clock_time", re.compile(
        r"(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)"
        r"|(?<![\dA-Za-z.])(?:1[0-2]|0?[1-9])\s?[ap]\.?m(?![A-Za-z])"
        r"|(?<![\d.:])(?:1[0-2]|0?[1-9])[. ][0-5]\d\s?[ap]\.?m(?![A-Za-z])", re.IGNORECASE)),
    # A decimal latitude, longitude pair; degrees with a compass letter, minutes or a second value;
    # a number named lat/latitude/lon/long/longitude; a decimal with a compass letter before or after
    # it; degrees, minutes and seconds written with spaces behind N/S and E/W.
    ("coordinates", re.compile(
        rf"(?<![\d.]){_SIGN}\d{{1,3}}\.\d{{2,}}\s{{0,4}}[,;]\s{{0,4}}{_SIGN}\d{{1,3}}\.\d{{2,}}"
        rf"|\d{{1,3}}(?:\.\d{{1,8}})?\s?\u00b0\s?(?:[NSEW](?![A-Za-z])|{_SIGN}\d)"
        rf"|(?<![A-Za-z0-9])[NSEW]\s?\d{{1,3}}(?:\.\d{{1,8}})?\s?\u00b0"
        rf"|(?<![A-Za-z])(?i:latitude|longitude|lat|lon|lng)[\s:=]{{0,3}}{_SIGN}\d{{1,3}}(?:\.\d{{1,12}})?"
        rf"|(?<![A-Za-z])(?i:long)[\s:=]{{0,3}}{_SIGN}\d{{1,3}}\.\d{{2,12}}"
        r"|(?<![\d.])\d{1,3}\.\d{2,12}\s?[NSEW](?![A-Za-z])"
        r"|(?<![A-Za-z0-9])[NSEW]\s?\d{1,3}\.\d{2,12}"
        r"|(?<![A-Za-z0-9])[NS]\s?\d{1,2}\s\d{1,2}\s\d{1,2}[\s,;]{1,4}[EW]\s?\d{1,3}\s\d{1,2}\s\d{1,2}(?!\d)")),
    # +1 555 123 4567, +44 20 7946 0958, (555) 123-4567, 555-123-4567, 555.123.4567. Three bare
    # numbers with spaces only (480 720 1600) are not read as a phone number.
    ("phone", re.compile(
        rf"(?<![\w+])\+[1-9]\d{{0,2}}(?:(?:[ .]|{_DASH}){{0,2}}\(?\d{{2,4}}\)?){{2,5}}"
        rf"|\(\d{{3}}\)\s?\d{{3}}(?:[ .]|{_DASH})\d{{4}}(?!\d)"
        rf"|(?<!\d)\d{{3}}(?:\.|{_DASH})\d{{3}}(?:\.|{_DASH})\d{{4}}(?!\d)")),
    ("long_number", re.compile(r"\d{9,}")),
    # "born on" needs "born" to start a word, so "reborn on" and "newborn" do not match;
    # "dob" must stand alone, so "Dobson" does not match.
    ("private_word", re.compile(
        r"birth[\s_\-]{0,4}(?:date|day)"
        r"|date[\s_\-]{0,4}of[\s_\-]{0,4}birth"
        r"|(?<![A-Za-z])born[\s_\-]{1,4}on(?![A-Za-z])"
        r"|(?<![A-Za-z0-9])d\.?o\.?b(?![A-Za-z0-9])"
        r"|wallet|mnemonic"
        r"|seed[\s_\-]{0,4}phrase|private[\s_\-]{0,4}key|recovery[\s_\-]{0,4}phrase", re.IGNORECASE)),
    ("hex_key", re.compile(r"[0-9A-Fa-f]{64}")),
    # A path on someone's machine: /home/..., /Users/..., ~/..., C:\..., \\host\share, file:...
    # A site-relative address such as /gallery/<id>/<file> is not one.
    ("file_path", re.compile(
        r"(?<![A-Za-z0-9._\-])/(?i:home|users)/[^\s/]"
        r"|(?<![A-Za-z0-9])~[/\\]"
        r"|(?<![A-Za-z0-9])[A-Za-z]:[\\/]"
        r"|(?<!\\)\\\\[A-Za-z0-9][A-Za-z0-9._$\-]{0,62}\\[^\s\\]"
        r"|(?<![A-Za-z0-9])(?i:file):(?=\S)")),
    # A house number, one to three capitalised words and a street word: 12 Elm Street.
    ("street_address", re.compile(
        rf"(?<![\dA-Za-z])\d{{1,5}}[A-Za-z]?\s(?:[A-Z][A-Za-z'\-]{{0,24}}\s){{1,3}}{_STREET}(?![A-Za-z])")),
)

PATTERN_IDS = tuple(name for name, _ in _PATTERNS)


def _fold(text: str) -> str:
    """Compatibility form without invisible format characters, so full-width digits or a zero-width
    space inside a word do not hide a pattern."""
    if text.isascii():
        return text                # nothing to fold, and megabytes of ASCII are common in output files
    plain = "".join(ch for ch in text if unicodedata.category(ch) != "Cf")
    return unicodedata.normalize("NFKC", plain)


def screen_public_text(text: str) -> list[str]:
    """Pattern ids found in a text meant for the public. Never the matched text."""
    if not isinstance(text, str):
        raise TypeError("screen_public_text needs a string")
    variants = {text, _fold(text)}
    hits = []
    for name, pattern in _PATTERNS:
        for variant in variants:
            # The e-mail expression is the only one that retries at every position; skip it early.
            if name == "email" and "@" not in variant:
                continue
            if pattern.search(variant):
                hits.append(name)
                break
    return hits


# ---------------------------------------------------------------------------------------------------
# Output scan

TEXT_SUFFIXES = (".json", ".ts", ".md", ".txt", ".svg", ".html", ".js", ".mjs", ".css")
RASTER_SUFFIXES = (".png", ".webp", ".jpg", ".jpeg")
_RASTER_TYPES = ("image/png", "image/webp", "image/jpeg")

# Pixel cap handed to images.probe for the bare check: the tool's default review limit.
_SCAN_MAX_PIXELS = 64_000_000
# Readable text inside an image file. Compressed picture data is as good as random, and megabytes of it
# hold short runs that look like anything (an e-mail address too). Runs of 20 readable characters turn up
# about once in 400 MB, so what they say is meant. Shorter hidden text is missed; canaries are not.
_TEXT_RUN = re.compile(rb"[\x20-\x7e]{20,}")

# The file types the tool writes under the public folder. Anything else there is reported.
PUBLIC_SUFFIXES = (".json", ".webp", ".png")
# The folder whose .ts file may carry a verified asset id line.
_ADDITIONS_PREFIX = "gallery-additions/"
# Keys under which a public JSON file carries a long whole number by design.
_PUBLIC_NUMBER_KEYS = frozenset(("seed", "bytes", "width", "height", "asaId"))
_LONG_DIGITS = re.compile(r"\d{9,}")

# Exactly what the tool writes: lowercase hex, 64 characters for a SHA-256, 16 for a name digest.
_HEX64 = re.compile(r"[0-9a-f]{64}")
_DIGEST16 = re.compile(r"[0-9a-f]{16}")
_UTC_STAMP = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00)")
_DATA_URI = re.compile(r"data:(image/(?:webp|png|jpeg));base64,([A-Za-z0-9+/]*={0,2})")
# The shape of codes.digest(): 16 lowercase hex characters standing alone. One with no letter at all is
# left in place, because it is also the shape of a 16-digit number.
_DIGEST_TOKEN = re.compile(r"(?<![0-9A-Za-z])(?=[0-9]{0,15}[a-f])[0-9a-f]{16}(?![0-9A-Za-z])")
# The namespace declarations every standalone SVG carries; not links.
_SVG_NAMESPACE = re.compile(
    r"xmlns(?::[A-Za-z][A-Za-z0-9]{0,15})?\s{0,4}=\s{0,4}([\"'])http://www\.w3\.org/(?:2000/svg|1999/xlink)\1")
# A verified asset id as the gallery additions file writes it: the whole line, nothing else on it.
_TS_ASSET_ID = re.compile(r'^\s{0,16}"asaId": [1-9][0-9]{0,15},?$', re.MULTILINE)


class _Pairs(list):
    """A JSON object kept as its list of (key, value) pairs, so a repeated key cannot hide a value."""


class _Canaries:
    """Known private values that must not appear anywhere in the output, matched case-insensitively."""

    def __init__(self, canaries):
        self._texts = []
        self._needles = set()
        for value in canaries:
            if not isinstance(value, str) or not value.strip():
                raise ValueError("a canary must be a non-empty string")
            self._texts.append(_fold(value).casefold())
            # Raw bytes are lower-cased bytewise before the search, so each needle is too. UTF-16 is
            # included because image metadata (EXIF, XMP) often stores text that way.
            for form in {value, value.lower(), value.upper(), value.casefold()}:
                for encoding in ("utf-8", "utf-16-le", "utf-16-be"):
                    self._needles.add(form.encode(encoding, "surrogatepass").lower())

    def in_text(self, text: str) -> bool:
        if not self._texts:
            return False
        folded = _fold(text).casefold()
        return any(value in folded for value in self._texts)

    def in_bytes(self, data: bytes) -> bool:
        if not self._needles:
            return False
        lowered = data.lower()
        return any(needle in lowered for needle in self._needles)


def _screen(text: str) -> list[str]:
    """Pattern ids in output text, ignoring the tool's own 16-character digests."""
    return screen_public_text(_DIGEST_TOKEN.sub(" ", text))


def _long_number(key, value) -> bool:
    """True for a JSON number in a public file that reads as a long number: a whole number of nine
    or more digits, unless it sits directly under one of the keys that carry one by design (a preset
    seed, a byte count, a pixel size, a verified asset id); or any other number written with a run
    of nine or more digits."""
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return key not in _PUBLIC_NUMBER_KEYS and len(str(abs(value))) >= 9
    return isinstance(value, float) and _LONG_DIGITS.search(repr(value)) is not None


def _text_in_bytes(data: bytes) -> set:
    """Pattern ids found in the readable text runs of an image file, and ``readable_text`` for a long run
    of any wording. A finished picture has no reason to hold either: this catches text tucked into picture
    data, a colour profile or any other place."""
    found = set()
    for run in _TEXT_RUN.findall(data):
        # A flat picture compresses to long runs of a few repeated characters, which can look like a long number.
        if len(set(run)) < 5:
            continue
        found.update(_screen(run.decode("ascii")))
        if len(run) >= 32 and len(set(run)) >= 12:
            found.add("readable_text")
    return found


def _scan_json(document, canaries: _Canaries, images, private: bool, public: bool, profiles) -> set:
    """Walk parsed JSON. Returns (kind, pattern) pairs for keys, string values and, in a public
    file, numbers.

    These values are expected and not pattern-screened, each only in its exact shape:
    a hash of 64 lowercase hex characters under a key ending in sha256/Sha256; a name digest of 16
    lowercase hex characters under a key ending in digest/Digest; a UTC timestamp under a key ending
    in AtUtc; a base64 image data URI, whose decoded bytes are checked instead (it must really be that
    kind of image, and must hold no canary); only in a file of the private review folder
    (``private``), the text under the key "evidence": an approval reference is a private note that
    may well name a date or a hash.
    In a file of the public folder (``public``) a key that ``private_key_name`` knows is reported
    (kind private_key) whatever it holds, and numbers are screened (see ``_long_number``). Elsewhere
    JSON numbers are not screened: the review records hold sizes and counts.
    Canaries are searched everywhere, exempt or not.
    """
    hits = set()
    stack = [(None, document)]
    while stack:
        key, node = stack.pop()
        if isinstance(node, _Pairs):
            for name, value in node:
                hits.update(("text", pattern) for pattern in _screen(name))
                if canaries.in_text(name):
                    hits.add(("text", "canary"))
                if public and private_key_name(name):
                    hits.add(("private_key", "key_name"))
                stack.append((name, value))
        elif isinstance(node, list):
            stack.extend((None, item) for item in node)
        elif isinstance(node, str):
            hits.update(_scan_json_string(key, node, canaries, images, private, public, profiles))
        elif public and _long_number(key, node):
            hits.add(("text", "long_number"))
    return hits


def _scan_json_string(key, value: str, canaries: _Canaries, images, private: bool, public: bool,
                      profiles) -> set:
    embedded = _DATA_URI.fullmatch(value)
    if embedded:
        try:
            payload = base64.b64decode(embedded.group(2), validate=True)
        except (binascii.Error, ValueError):
            payload = None
        if payload is not None:
            hits = set()
            if canaries.in_bytes(payload):
                hits.add(("embedded", "canary"))
            if images.sniff_media_type(payload) != embedded.group(1):
                hits.add(("embedded", "type_mismatch"))
            else:
                hits.update(("embedded", pattern) for _, pattern in _scan_image(payload, images, profiles))
            return hits
    hits = set()
    if canaries.in_text(value):
        hits.add(("text", "canary"))
    if key is not None:
        if key.endswith(("sha256", "Sha256")) and _HEX64.fullmatch(value):
            return hits
        if key.endswith(("digest", "Digest")) and _DIGEST16.fullmatch(value):
            return hits
        if private and key == "evidence":
            return hits
        if key.endswith("AtUtc") and _UTC_STAMP.fullmatch(value):
            return hits
    hits.update(("text", pattern) for pattern in _screen(value))
    return hits


def _suffix(rel: str) -> str:
    """The lower-case extension that decides how a file is scanned. Trailing dots, spaces and
    unprintable characters are ignored, so "notes.txt " or "notes.txt<newline>" is still a text file."""
    name = rel.rsplit("/", 1)[-1]
    while name and (name[-1] in " ." or not name[-1].isprintable()):
        name = name[:-1]
    return os.path.splitext(name)[1].lower()


def _scan_text(suffix: str, data: bytes, canaries: _Canaries, images, private: bool, public: bool,
               additions: bool, profiles) -> set:
    """Screen a text file. ``private``, ``public`` and ``additions`` say which folder it is in."""
    hits = set()
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        hits.add(("text", "not_utf8"))
        text = data.decode("utf-8", "replace")
    if suffix == ".json":
        try:
            document = json.loads(text, object_pairs_hook=_Pairs)
        except (ValueError, RecursionError):
            hits.add(("text", "invalid_json"))        # fall through: scan it as plain text, no exemptions
        else:
            return hits | _scan_json(document, canaries, images, private, public, profiles)
    if suffix == ".svg":
        text = _SVG_NAMESPACE.sub(" ", text)
    if suffix == ".ts" and additions:
        text = _TS_ASSET_ID.sub(" ", text)
    if canaries.in_text(text):
        hits.add(("text", "canary"))
    hits.update(("text", pattern) for pattern in _screen(text))
    return hits


def _scan_image(data: bytes, images, profiles) -> set:
    """Every published picture, signature files included, must be bare. The one exception is a colour
    profile whose exact SHA-256 was approved for this run (``profiles``)."""
    try:
        info = images.probe(data, max_pixels=_SCAN_MAX_PIXELS)
        # An approved profile's bytes are approved text and all (many carry a maker's copyright line).
        approved = info.metadata.get("icc") and images.color_profile_sha256(data) in profiles
        searched = images.without_color_profile(data) if approved else data
        hits = {("image", pattern) for pattern in _text_in_bytes(searched)}
        if images.bare(info) or set(name for name, size in info.metadata.items() if size) == {"icc"}:
            if images.extra_parts(data, max_pixels=_SCAN_MAX_PIXELS):
                hits.add(("image", "not_only_picture"))
        if images.bare(info):
            return hits
        if all(size == 0 for name, size in info.metadata.items() if name != "icc"):
            if images.color_profile_sha256(data) in profiles:
                return hits
            return hits | {("image", "color_profile_not_approved")}
    except PrepError as exc:
        return {("image", exc.code)}
    return hits | {("image", "not_bare")}


def _read(path: str) -> bytes:
    """The whole of a regular file, never through a link."""
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0)
    try:
        descriptor = os.open(path, flags)
    except OSError:
        raise PrepError("scan_unreadable") from None
    try:
        chunks = []
        while chunk := os.read(descriptor, 1 << 20):
            chunks.append(chunk)
        return b"".join(chunks)
    except OSError:
        raise PrepError("scan_unreadable") from None
    finally:
        os.close(descriptor)


def _walk_failed(error):
    raise PrepError("scan_unreadable") from None


def _images():
    # Required, not optional: without the image module the bare check cannot run, and a scan that
    # skips a check must not report a clean result.
    return importlib.import_module(".images", __package__)


def _folder_entries(root: str):
    """(relative path, entry, read) for everything under a folder; entry is dir, file, symlink or special."""
    for folder, dirnames, filenames in os.walk(root, followlinks=False, onerror=_walk_failed):
        dirnames.sort()
        filenames.sort()
        for name in dirnames + filenames:
            full = os.path.join(folder, name)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            try:
                mode = os.lstat(full).st_mode
            except OSError:
                raise PrepError("scan_unreadable") from None
            if stat.S_ISLNK(mode):
                yield rel, "symlink", None
            elif stat.S_ISREG(mode):
                yield rel, "file", lambda full=full: _read(full)
            elif stat.S_ISDIR(mode):
                yield rel, "dir", None
            else:
                yield rel, "special", None


def _mapping_entries(files):
    """The same entries for files that are not on disk yet: every folder a path implies, then the files."""
    folders, contents = set(), {}
    for rel, data in files.items():
        if not isinstance(rel, str):
            raise TypeError("scan_files needs relative POSIX paths as keys")
        parts = rel.split("/")
        if any(part in ("", ".", "..") for part in parts):
            raise ValueError("scan_files needs relative POSIX paths as keys")
        if not isinstance(data, (bytes, bytearray, memoryview)):
            raise TypeError("scan_files needs bytes as values")
        folders.update("/".join(parts[:count]) for count in range(1, len(parts)))
        contents[rel] = bytes(data)
    if folders & contents.keys():
        raise ValueError("scan_files was given a path that is both a file and a folder")
    for rel in sorted(folders):
        yield rel, "dir", None
    for rel in sorted(contents):
        yield rel, "file", lambda rel=rel: contents[rel]


def _scan(entries, images, canaries, public_dir: str, private_dir: str, profiles) -> list[dict]:
    """The scan itself, shared by scan_output (a folder) and scan_files (files not yet written)."""
    known = _Canaries(canaries)
    public_prefix = public_dir.strip("/") + "/"
    private_prefix = private_dir.strip("/") + "/"
    profiles = frozenset(profiles)
    findings = set()

    for rel, entry, read in entries:
        hits = {("path", pattern) for pattern in screen_public_text(rel)}
        if known.in_text(rel):
            hits.add(("path", "canary"))
        # A path that tripped a screen holds the matched text, so it is named by digest only;
        # so is one with a line break or other unprintable character in it.
        label = safe_label(rel) if rel.isprintable() and not hits else None
        if label is None:
            label = "item_" + digest(rel)

        if entry == "symlink":
            hits.add(("file", "symlink"))
        elif entry == "special":
            hits.add(("file", "special_file"))
        elif entry == "file":
            data = read()
            if known.in_bytes(data):
                hits.add(("bytes", "canary"))
            suffix = _suffix(rel)
            # Case is ignored, so on a file system that ignores it a differently spelled folder is checked.
            public = rel.casefold().startswith(public_prefix.casefold())
            if suffix in TEXT_SUFFIXES:
                hits |= _scan_text(suffix, data, known, images, rel.startswith(private_prefix), public,
                                   rel.startswith(_ADDITIONS_PREFIX), profiles)
            if public and suffix not in PUBLIC_SUFFIXES:
                hits.add(("unexpected_file_type", "extension"))
            if public and (suffix in RASTER_SUFFIXES or images.sniff_media_type(data) in _RASTER_TYPES):
                hits |= _scan_image(data, images, profiles)
        findings.update((label, kind, pattern) for kind, pattern in hits)

    return [{"path": path, "kind": kind, "pattern": pattern} for path, kind, pattern in sorted(findings)]


def scan_output(root, *, canaries=(), public_dir="public", private_dir="review",
                approved_profiles=()) -> list[dict]:
    """Scan a finished output folder. Returns findings; an empty list means nothing was found.

    For every entry the relative path is screened. Text files (TEXT_SUFFIXES) are screened by content.
    Every file's raw bytes are searched for the canaries, which catches one inside image metadata.
    Every raster image under ``public_dir``, and every image embedded in a preset, must be bare (no
    metadata container) and hold no readable private-looking text; signature files too. The only
    container allowed is a colour profile whose SHA-256 (images.color_profile_sha256) is in
    ``approved_profiles``. Links and special files are reported and never opened.
    In JSON files under ``private_dir`` the text of an "evidence" value is not pattern-screened.
    Under ``public_dir`` only .json, .webp and .png files are expected (any other file is reported),
    a JSON key that names private data is reported, and JSON numbers are screened as well as strings.
    A verified asset id line is expected only in a .ts file under gallery-additions/.

    A finding is ``{"path", "kind", "pattern"}``: ``path`` is the relative path when it is safe to
    print and itself clean, else ``item_<digest>``; ``kind`` is path, text, bytes, embedded, image,
    file, private_key or unexpected_file_type; ``pattern`` is a pattern id, ``canary``, or a short
    reason. Never the matched text.
    """
    images = _images()
    root = os.fspath(root)
    if os.path.islink(root) or not os.path.isdir(root):
        raise PrepError("scan_root_not_directory")
    return _scan(_folder_entries(root), images, canaries, public_dir, private_dir, approved_profiles)


def scan_files(files, *, canaries=(), public_dir="public", private_dir="review",
               approved_profiles=()) -> list[dict]:
    """Scan files before they are written. ``files`` maps a relative POSIX path to the bytes that
    would be written there. The findings are those scan_output gives for a folder holding exactly
    these files: same checks, same exemptions, same shape, same order. The folders the paths imply
    are screened by name as the folders on disk would be.

    A key that is not a relative path (empty, or with an empty, "." or ".." part) or a value that is
    not bytes is an error, not a finding: a scan that cannot say what it looked at must not answer.
    """
    return _scan(_mapping_entries(files), _images(), canaries, public_dir, private_dir, approved_profiles)
