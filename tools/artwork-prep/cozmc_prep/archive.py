"""Source inventory: what a ZIP file or a folder of masters holds.

Read-only. Nothing is extracted to disk, repaired, renamed or skipped: every
problem becomes a blocking issue, and one blocking issue rejects the source.

``zipfile`` is used only to parse the central directory, and every entry of
``infolist()`` is walked by position, never through its name->entry map (a
duplicate name would hide an entry there). Member bytes are read here, not by
``ZipFile.open``: that reader cuts a member off at its declared size without
saying so, so it cannot report a member that inflates past its header.

Raw member names never go into an issue or a report: only the entry index, a
digest of the name, and the name itself when ``safe_label`` passes it.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import re
import stat
import struct
import time
import unicodedata
import zipfile
import zlib
from dataclasses import dataclass

from .codes import IssueLog, PrepError, digest, safe_label

_CHUNK = 1 << 20

_KINDS = {
    ".png": "image", ".webp": "image", ".jpg": "image", ".jpeg": "image",
    ".svg": "vector",
    ".txt": "document", ".md": "document", ".json": "document", ".sha256": "document",
}
_NESTED = frozenset((".zip", ".7z", ".rar", ".tar", ".gz", ".tgz", ".bz2", ".xz"))

_SEPARATOR = re.compile(r"[/\\]")
_CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f]")
_DRIVE = re.compile(r"^[A-Za-z]:")
_NOT_PORTABLE_CHARS = frozenset('<>:"|?*')
_RESERVED = frozenset(
    ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"]
    + [f"COM{n}" for n in range(1, 10)] + [f"LPT{n}" for n in range(1, 10)]
)
_MAX_COMPONENT_BYTES = 255
_MAX_PATH_BYTES = 1024

# A member smaller than this cannot be an expansion bomb, and tiny files
# compress at misleading ratios, so the ratio limit starts here.
_RATIO_FLOOR = 4096

_FLAG_ENCRYPTED = 0x0001
_FLAG_DESCRIPTOR = 0x0008       # sizes and CRC follow the data; the local header may hold zeros
_FLAG_PATCHED = 0x0020
_FLAG_STRONG_ENCRYPTION = 0x0040
_FLAG_UTF8 = 0x0800
_FLAG_MASKED = 0x2000
_DOS_DIRECTORY = 0x10
_ZIP32_MAX = 0xFFFFFFFF
_EXTRA_ZIP64 = 0x0001
_EXTRA_UNICODE_PATH = 0x7075

_LOCAL_HEADER = struct.Struct("<4sHHHHHIIIHH")
_LOCAL_SIGNATURE = b"PK\x03\x04"
_CENTRAL_SIGNATURE = b"PK\x01\x02"
_CENTRAL_FIXED = 46              # a central-directory entry without its name, extra field and comment
_DESCRIPTOR_SIGNATURE = b"PK\x07\x08"
_END_SIGNATURE = b"PK\x05\x06"
_END_RECORD = 22                 # the end-of-central-directory record without a comment
_ZIP64_END_SIGNATURE = b"PK\x06\x06"
_ZIP64_LOCATOR_SIGNATURE = b"PK\x06\x07"
_ZIP64_END_RECORDS = 56 + 20     # the ZIP64 end record (no extensible data) and its locator
# The ZIP64 end records are needed only past these values (zipfile writes them from here on; other
# tools later). Anywhere else they are bytes no reader needs, and readers disagree about using them.
_ZIP64_NEEDED_COUNT = 0xFFFF
_ZIP64_NEEDED_OFFSET = 0x7FFFFFFF
# The largest a central-directory entry can be: fixed part plus a full-length
# name, extra field and comment.
_CENTRAL_ENTRY_MAX = 46 + 3 * 65535
# zipfile looks for the end record in this many bytes at the end of the file:
# the record itself and the longest archive comment.
_END_RECORD_SEARCH = 22 + 65535
# zipfile builds one object per central-directory entry before the member
# limit can be applied. Every entry starts with the signature, so counting
# signatures in the file bounds that work: above twice the limit plus this
# slack the file is refused unparsed. The margin is there because member
# data can contain the same four bytes by chance.
_SIGNATURE_SLACK = 16

_LIMITS_FILE_MAX = 65536
_LIMIT_KEYS = {
    "maxMembers": ("max_members", int),
    "maxMemberBytes": ("max_member_bytes", int),
    "maxTotalBytes": ("max_total_bytes", int),
    "maxRatio": ("max_ratio", float),
    "maxPixels": ("max_pixels", int),
    "maxSeconds": ("max_seconds", float),
}


def _unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise PrepError("limits_invalid", reason="duplicate_key")
    return result


def _no_constant(_name):
    raise ValueError("NaN and Infinity are not limits")


def _limit_value(key, value, kind):
    """A positive whole number, or for the float limits any positive finite number."""
    acceptable = type(value) is int or (kind is float and type(value) is float and math.isfinite(value))
    if not acceptable or value <= 0:
        raise PrepError("limits_invalid", reason="bad_value", key=key)
    try:
        return kind(value)
    except OverflowError:
        raise PrepError("limits_invalid", reason="bad_value", key=key) from None


@dataclass
class Limits:
    """Tool defaults for review, not production policy; overridable from JSON."""

    max_members: int = 512
    max_member_bytes: int = 128 * 2**20
    max_total_bytes: int = 2 * 2**30
    max_ratio: float = 100.0          # uncompressed/compressed, per member and for the whole archive
    max_pixels: int = 64_000_000
    max_seconds: float = 600.0

    @classmethod
    def from_json(cls, path) -> "Limits":
        """Read overrides from a JSON object; keys left out keep their default.

        Anything unexpected (unknown or repeated key, wrong type, a number that
        is not positive and finite) raises ``PrepError('limits_invalid')``.
        """
        try:
            # Opened as the sources are: a link is not followed, and a pipe or device is refused
            # without waiting on it.
            with _open_regular(path) as handle:
                raw = handle.read(_LIMITS_FILE_MAX + 1)
        except (OSError, ValueError):
            raise PrepError("limits_invalid", reason="unreadable") from None
        if len(raw) > _LIMITS_FILE_MAX:
            raise PrepError("limits_invalid", reason="too_large")
        try:
            data = json.loads(raw.decode("utf-8"), object_pairs_hook=_unique_keys, parse_constant=_no_constant)
        except (ValueError, RecursionError):
            raise PrepError("limits_invalid", reason="not_json") from None
        if not isinstance(data, dict):
            raise PrepError("limits_invalid", reason="not_an_object")
        values = {}
        for key, value in data.items():
            if key not in _LIMIT_KEYS:
                raise PrepError("limits_invalid", reason="unknown_key", key_digest=digest(key))
            name, kind = _LIMIT_KEYS[key]
            values[name] = _limit_value(key, value, kind)
        return cls(**values)


@dataclass
class Member:
    index: int
    name: str            # raw name: NEVER printed or written to a report
    safe_name: str | None
    name_digest: str
    size: int
    sha256: str
    kind: str            # 'image' | 'vector' | 'document'


@dataclass
class SourceReport:
    kind: str                         # 'zip' | 'directory'
    verdict: str                      # 'ACCEPTED' | 'REJECTED'
    sha256: str | None                # of the ZIP file itself; None for a folder
    bytes: int | None
    members: list[Member]             # empty when REJECTED: no content is handed on

    def to_public(self) -> dict:
        """Safe summary: no raw names."""
        return {
            "kind": self.kind,
            "verdict": self.verdict,
            "sha256": self.sha256,
            "bytes": self.bytes,
            "memberCount": len(self.members),
            "totalBytes": sum(member.size for member in self.members),
            "members": [
                {"index": member.index, "safeName": member.safe_name, "nameDigest": member.name_digest,
                 "size": member.size, "sha256": member.sha256, "kind": member.kind}
                for member in self.members
            ],
        }


class _Abort(Exception):
    """Ends the inspection with one blocking issue about the source as a whole."""

    def __init__(self, code, **detail):
        super().__init__(code)
        self.code = code
        self.detail = detail


class _MemberError(Exception):
    """One member failed a check. ``reason`` is a fixed word, never input text."""

    def __init__(self, code, reason):
        super().__init__(code)
        self.code = code
        self.reason = reason


class _Deadline:
    def __init__(self, seconds):
        self._seconds = seconds
        self._end = time.monotonic() + seconds

    def check(self):
        if time.monotonic() > self._end:
            raise _Abort("limit_seconds", limit=self._seconds)


@dataclass
class _Entry:
    """One central-directory entry, or one item found in a folder."""

    index: int
    name: str                    # raw name
    path: str                    # the name without a ZIP folder entry's trailing '/'
    is_folder: bool
    size: int                    # declared size
    packed: int                  # compressed size (the same as size in a folder)
    readable: bool               # False when there are no bytes to read, or they cannot be decoded
    kind: str | None = None
    sha256: str | None = None
    raw_name: bytes = b""                    # ZIP: the name bytes as stored
    info: zipfile.ZipInfo | None = None      # ZIP only
    data_start: int | None = None            # ZIP: where this entry's data starts, once its local header was read
    data_end: int = 0                        # ZIP: where this entry's data has to end
    status: os.stat_result | None = None     # folder only: the lstat result


def _flag(found, entry, code, **detail):
    """Block on one member: its index and name digest, and its name only when safe to print."""
    label = safe_label(entry.path)
    if label is not None:
        detail["safe_name"] = label
    found.block(code, f"member_{entry.index}", index=entry.index, name_digest=digest(entry.name), **detail)


# --- names ---------------------------------------------------------------

def _name_codes(path: str) -> list[str]:
    """Issue codes for one member path. A backslash also counts as a separator
    here, so a Windows-style ``..\\x`` is seen as traversal too."""
    if path == "":
        return ["member_empty_name"]
    codes = []
    parts = _SEPARATOR.split(path)
    if path.startswith("/"):
        codes.append("member_absolute")
        parts = parts[1:]
    if "\\" in path:
        codes.append("member_backslash")
    if _DRIVE.match(path):
        codes.append("member_drive")
    if any(part in (".", "..") for part in parts):
        codes.append("member_traversal")
    if "" in parts:
        codes.append("member_empty_name")
    if _CONTROL.search(path):
        codes.append("member_control_char")
    try:
        encoded = path.encode("utf-8")
    except UnicodeEncodeError:      # undecodable bytes in a folder's file name
        codes.append("member_name_not_utf8")
        encoded = path.encode("utf-8", "surrogatepass")
    if len(encoded) > _MAX_PATH_BYTES or any(_not_portable(part) for part in parts):
        codes.append("member_not_portable")
    return codes


def _not_portable(part: str) -> bool:
    if part in ("", ".", ".."):     # reported under their own codes
        return False
    if part[-1] in " ." or not _NOT_PORTABLE_CHARS.isdisjoint(part):
        return True
    if len(part.encode("utf-8", "surrogatepass")) > _MAX_COMPONENT_BYTES:
        return True
    # Windows reserves these names with any extension: NUL, nul.txt, COM1.png
    return part.split(".", 1)[0].rstrip(" ").upper() in _RESERVED


class _Tree:
    """The folder tree the entries describe, one node per path component.

    It finds a file that another entry uses as a folder, and two different
    paths that are the same after NFC + casefold or after NFKC + casefold.
    Parent folders are paths too, so Art/a.png and art/b.png collide at their
    folders. Nodes are numbers and no path is stored as text, which keeps
    the tree's size in step with the total length of the names.
    """

    _FORMS = ("NFC", "NFKC")

    def __init__(self):
        self._children = {}     # (node, component) -> node, for the names as written
        self._files = set()
        self._folders = set()
        # The same tree again for each folded form of the names. Two nodes
        # that end at one folded node are a collision.
        self._folded = {}       # (form, folded node, folded component) -> folded node
        self._position = {(form, 0): 0 for form in self._FORMS}     # (form, node) -> its folded node
        self._claimed = {}      # (form, folded node) -> the first node that ended there

    def add(self, parts, is_folder):
        """Add one path. Returns (conflict, form of a collision or None)."""
        node = 0
        conflict = False
        collision = None
        for depth, part in enumerate(parts):
            child = self._children.get((node, part))
            if child is None:
                child = self._children[(node, part)] = len(self._children) + 1
                for form in self._FORMS:
                    at = self._position[(form, node)]
                    # Folding can produce a '/' of its own (NFKC turns a
                    # fullwidth solidus into one), so split the result again.
                    for piece in unicodedata.normalize(form, part).casefold().split("/"):
                        at = self._folded.setdefault((form, at, piece), len(self._folded) + 1)
                    self._position[(form, child)] = at
                    if self._claimed.setdefault((form, at), child) != child:
                        collision = collision or form
            node = child
            if is_folder or depth < len(parts) - 1:
                conflict = conflict or node in self._files
                self._folders.add(node)
            else:
                conflict = conflict or node in self._folders
                self._files.add(node)
        return conflict, collision


def _check_names(entries, found):
    """Name rules, duplicates, collisions, file/folder conflicts and member type by extension."""
    first_by_name = {}      # raw name -> index of its first entry
    tree = _Tree()
    for entry in entries:
        for code in _name_codes(entry.path):
            _flag(found, entry, code)
        first = first_by_name.setdefault(entry.name, entry.index)
        if first != entry.index:
            _flag(found, entry, "member_duplicate", first_index=first)
        # A path over the length limit is refused above and kept out of the
        # tree: a 64 KiB name can hold tens of thousands of components.
        if len(entry.path) <= _MAX_PATH_BYTES:
            conflict, collision = tree.add(entry.path.split("/"), entry.is_folder)
            if conflict:
                _flag(found, entry, "member_file_dir_conflict")
            if collision:
                _flag(found, entry, "member_collision", form=collision)
        _check_extension(entry, found)


def _check_extension(entry, found):
    if "__MACOSX" in entry.path.split("/"):
        _flag(found, entry, "member_unsupported", reason="macos_resource_folder")
    elif not entry.is_folder:
        extension = os.path.splitext(entry.path.rsplit("/", 1)[-1])[1].lower()
        if extension in _NESTED:
            _flag(found, entry, "member_nested_archive")
        elif extension in _KINDS:
            entry.kind = _KINDS[extension]
        else:
            _flag(found, entry, "member_unsupported", reason="extension_not_allowed")


# --- limits and content --------------------------------------------------

def _check_declared(entries, limits, found, *, compressed):
    """Limits on declared sizes, before any member is read."""
    if len(entries) > limits.max_members:
        found.block("limit_members", "source", count=len(entries), limit=limits.max_members)
    total = packed_total = 0
    for entry in entries:
        total += entry.size
        packed_total += entry.packed
        if entry.size > limits.max_member_bytes:
            _flag(found, entry, "limit_member_bytes", declared=entry.size, limit=limits.max_member_bytes)
        if compressed and entry.size >= _RATIO_FLOOR and entry.size > limits.max_ratio * entry.packed:
            _flag(found, entry, "limit_ratio", declared=entry.size, packed=entry.packed, limit=limits.max_ratio)
    if total > limits.max_total_bytes:
        found.block("limit_total_bytes", "source", declared=total, limit=limits.max_total_bytes)
    if compressed and total >= _RATIO_FLOOR and total > limits.max_ratio * packed_total:
        found.block("limit_ratio", "source", declared=total, packed=packed_total, limit=limits.max_ratio)


def _limit_hit(found) -> bool:
    return any(code.startswith("limit_") for code in found.codes())


def _read_entry(entry, chunks, found, deadline):
    """Hash one member from its chunk stream; a failed check becomes an issue."""
    hasher = hashlib.sha256()
    try:
        for chunk in chunks:
            hasher.update(chunk)
            deadline.check()
    except _MemberError as problem:
        _flag(found, entry, problem.code, reason=problem.reason)
    except OSError:
        _flag(found, entry, "source_unreadable", reason="member_read_failed")
    else:
        if not entry.is_folder:     # a ZIP folder entry has no content to compare or hand on
            entry.sha256 = hasher.hexdigest()


def _check_duplicate_content(entries, found):
    first_by_hash = {}
    for entry in entries:
        if entry.sha256 is not None:
            first = first_by_hash.setdefault(entry.sha256, entry.index)
            if first != entry.index:
                _flag(found, entry, "content_duplicate", first_index=first)


def _open_regular(path):
    """Open an existing regular file for reading: a final symlink is not
    followed, and a pipe or device is refused without blocking on it."""
    flags = os.O_RDONLY
    for name in ("O_NOFOLLOW", "O_NONBLOCK", "O_CLOEXEC", "O_BINARY"):
        flags |= getattr(os, name, 0)
    descriptor = os.open(path, flags)
    if not stat.S_ISREG(os.fstat(descriptor).st_mode):
        os.close(descriptor)
        raise OSError("not a regular file")
    return os.fdopen(descriptor, "rb")


# --- ZIP -----------------------------------------------------------------

class _CappedReader:
    """The file as zipfile sees it while parsing. zipfile reads the whole
    central directory in one call, at whatever size the end record claims;
    this refuses a single read larger than a real directory can be."""

    def __init__(self, handle, cap):
        self._handle = handle
        self._cap = cap

    def read(self, size=-1):
        # Python 3.11's zipfile reads the end of the file with no size given; the same cap holds for that.
        rest = size is None or size < 0
        if not rest and size > self._cap:
            raise ValueError("read larger than a central directory can be")
        if rest:                        # ask for what is there, not for the whole cap
            here = self._handle.tell()
            size = min(self._cap + 1, max(0, self._handle.seek(0, 2) - here))
            self._handle.seek(here)
        data = self._handle.read(size)
        if len(data) > self._cap:
            raise ValueError("read larger than a central directory can be")
        return data

    def seek(self, offset, whence=0):
        return self._handle.seek(offset, whence)

    def tell(self):
        return self._handle.tell()


def _hash_file(handle, deadline):
    """SHA-256 and size of the whole file, plus how often the central-directory signature occurs."""
    hasher = hashlib.sha256()
    size = signatures = 0
    tail = b""
    handle.seek(0)
    while chunk := handle.read(_CHUNK):
        hasher.update(chunk)
        size += len(chunk)
        window = tail + chunk       # so a signature across two chunks is counted, once
        signatures += window.count(_CENTRAL_SIGNATURE)
        tail = window[-(len(_CENTRAL_SIGNATURE) - 1):]
        deadline.check()
    return hasher.hexdigest(), size, signatures


def _zip_name(info):
    """The entry's name as text, as stored bytes, and whether the bytes are UTF-8.

    With the UTF-8 flag unset zipfile decodes the name as cp437, which never
    fails and can be undone exactly. Several common tools (macOS Archive
    Utility among them) write UTF-8 names without the flag, so such a name is
    read as UTF-8 when its bytes are valid UTF-8; any other non-ASCII name is
    in an unknown legacy code page and is reported, not guessed at.
    """
    text = info.orig_filename       # zipfile's own ``filename`` is cut at a NUL; this is not
    if info.flag_bits & _FLAG_UTF8:
        return text, text.encode("utf-8"), True
    stored = text.encode("cp437")
    if stored.isascii():
        return text, stored, True
    try:
        return stored.decode("utf-8"), stored, True
    except UnicodeDecodeError:
        return text, stored, False


def _extra_fields(extra: bytes):
    """(id, data) pairs of an extra field, read the way zipfile reads them; None when malformed."""
    fields = []
    position = 0
    while len(extra) - position >= 4:
        kind, length = struct.unpack_from("<HH", extra, position)
        position += 4 + length
        if position > len(extra):
            return None
        fields.append((kind, extra[position - length:position]))
    return fields


def _unicode_path_agrees(fields, stored_name: bytes) -> bool:
    """An Info-ZIP Unicode Path field carries a second name that some tools
    (zipfile included) use in place of the header name. It must be the same."""
    return all(len(data) >= 5 and data[5:] == stored_name
               for kind, data in fields if kind == _EXTRA_UNICODE_PATH)


def _zip_entry(index, info, found):
    name, stored, is_utf8 = _zip_name(info)
    is_folder = name.endswith("/")
    # A folder entry is read like any other, so that its local header and
    # position are checked too; it has to come out empty.
    entry = _Entry(index=index, name=name, path=name[:-1] if is_folder else name, is_folder=is_folder,
                   size=info.file_size, packed=info.compress_size, readable=True,
                   raw_name=stored, info=info)
    if not is_utf8:
        _flag(found, entry, "member_name_not_utf8")
    fields = _extra_fields(info.extra)
    if fields is None or not _unicode_path_agrees(fields, stored):
        _flag(found, entry, "member_header_mismatch", reason="unicode_path_extra")

    # The Unix mode sits in the high half of external_attr. It is honoured
    # whatever create_system says, because extractors honour it too.
    file_type = stat.S_IFMT(info.external_attr >> 16)
    if file_type == stat.S_IFLNK:
        _flag(found, entry, "member_symlink")
    elif file_type not in (0, stat.S_IFREG, stat.S_IFDIR):
        _flag(found, entry, "member_special_file", reason="mode")
    elif not is_folder and (file_type == stat.S_IFDIR or info.external_attr & _DOS_DIRECTORY):
        _flag(found, entry, "member_special_file", reason="folder_attribute_on_file_name")
    elif is_folder and info.file_size:
        _flag(found, entry, "member_special_file", reason="folder_entry_with_data")

    if info.flag_bits & (_FLAG_ENCRYPTED | _FLAG_STRONG_ENCRYPTION | _FLAG_MASKED):
        _flag(found, entry, "member_encrypted")
        entry.readable = False
    if info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) or info.flag_bits & _FLAG_PATCHED:
        _flag(found, entry, "member_compression_unsupported")
        entry.readable = False
    return entry


def _parse_zip(handle, read_cap, found):
    """(entries, directory start, directory end): every central-directory entry
    in directory order, and where the directory lies in the file. ``read_cap``
    is the largest single read zipfile is allowed while it parses."""
    try:
        with zipfile.ZipFile(_CappedReader(handle, read_cap)) as archive:
            infos = archive.infolist()
            directory_start = archive.start_dir
    except UnicodeDecodeError:      # a name flagged as UTF-8 that is not
        raise _Abort("member_name_not_utf8", reason="utf8_flag_on_invalid_bytes") from None
    except Exception:
        # zipfile's failures on a damaged or hostile directory are not a
        # closed list (BadZipFile, NotImplementedError, struct.error, ...).
        # Whatever it was, the file cannot be read as a ZIP.
        raise _Abort("source_unreadable", reason="not_a_readable_zip") from None

    entries = [_zip_entry(index, info, found) for index, info in enumerate(infos)]
    # An entry's header and data have to end before the next local header,
    # and before the central directory in any case. zipfile uses the same
    # rule to refuse overlapping entries.
    limit = directory_start
    for entry in sorted(entries, key=lambda item: item.info.header_offset, reverse=True):
        entry.data_end = limit
        limit = min(limit, entry.info.header_offset)
    # zipfile read the directory as one block that ends where the end record
    # it used begins; the entries it parsed fill that block.
    directory_end = directory_start + sum(
        _CENTRAL_FIXED + len(entry.raw_name) + len(entry.info.extra) + len(entry.info.comment) for entry in entries)
    return entries, directory_start, directory_end


def _local_data_start(handle, info, stored_name: bytes) -> int:
    """Check the local header against the central directory; return where the data starts."""
    def mismatch(reason):
        return _MemberError("member_header_mismatch", reason)

    handle.seek(info.header_offset)
    fixed = handle.read(_LOCAL_HEADER.size)
    if len(fixed) != _LOCAL_HEADER.size or not fixed.startswith(_LOCAL_SIGNATURE):
        raise mismatch("local_header_missing")
    (_, _, flags, method, _, _, crc, packed, size, name_length, extra_length) = _LOCAL_HEADER.unpack(fixed)
    name = handle.read(name_length)
    extra = handle.read(extra_length)
    if len(name) != name_length or len(extra) != extra_length:
        raise mismatch("local_header_missing")
    if name != stored_name:
        raise mismatch("name")
    if flags != info.flag_bits:
        raise mismatch("flags")
    if method != info.compress_type:
        raise mismatch("method")
    fields = _extra_fields(extra)
    if fields is None:
        raise mismatch("extra_field")
    if not _unicode_path_agrees(fields, stored_name):
        raise mismatch("unicode_path_extra")

    # ZIP64: a size of 0xFFFFFFFF is a marker; the real value is in the
    # ZIP64 extra field, uncompressed size first.
    if size == _ZIP32_MAX or packed == _ZIP32_MAX:
        zip64 = next((data for kind, data in fields if kind == _EXTRA_ZIP64), b"")
        wanted = (size == _ZIP32_MAX) + (packed == _ZIP32_MAX)
        if len(zip64) < 8 * wanted:
            raise mismatch("zip64_extra")
        values = list(struct.unpack_from(f"<{wanted}Q", zip64))
        if size == _ZIP32_MAX:
            size = values.pop(0)
        if packed == _ZIP32_MAX:
            packed = values.pop(0)

    # With a data descriptor the local header may hold zeros in place of the
    # values; anything else has to equal the central directory.
    deferred = bool(flags & _FLAG_DESCRIPTOR)
    for local, central in ((crc, info.CRC), (packed, info.compress_size), (size, info.file_size)):
        if local != central and not (deferred and local == 0):
            raise mismatch("sizes_or_crc")
    return info.header_offset + _LOCAL_HEADER.size + name_length + extra_length


def _zip_chunks(handle, entry):
    """Yield one member's bytes in chunks.

    Raises ``_MemberError`` as soon as the entry lies outside its bounds,
    the local header disagrees, the output passes the declared size, or at
    the end when the size or the CRC is wrong.
    """
    info = entry.info
    # The stated offset is untrusted and may be any 64-bit number (or
    # negative, after zipfile's adjustment for prepended data): check it
    # before seeking. Past this point every position is inside the file.
    if not 0 <= info.header_offset < entry.data_end:
        raise _MemberError("source_unreadable", "entry_out_of_bounds")
    start = entry.data_start = _local_data_start(handle, info, entry.raw_name)
    declared, left = info.file_size, info.compress_size
    if start + left > entry.data_end:
        raise _MemberError("source_unreadable", "entry_out_of_bounds")
    stored = info.compress_type == zipfile.ZIP_STORED
    if stored and left != declared:
        raise _MemberError("member_size_mismatch", "stored_sizes_differ")
    # A deflated member with no compressed bytes has no stream to finish.
    inflater = None if stored or left == 0 else zlib.decompressobj(-zlib.MAX_WBITS)
    produced = crc = 0
    handle.seek(start)
    while left > 0 and not (inflater and inflater.eof):
        packed = handle.read(min(_CHUNK, left))
        if not packed:
            raise _MemberError("source_unreadable", "member_data_truncated")
        left -= len(packed)
        while packed:
            if inflater is None:
                chunk, packed = packed, b""
            else:
                try:
                    # Never ask for more than one byte past the declared
                    # size: a lying header is caught without inflating on.
                    chunk = inflater.decompress(packed, min(_CHUNK, declared - produced + 1))
                except zlib.error:
                    raise _MemberError("source_unreadable", "member_data_corrupt") from None
                packed = b"" if inflater.eof else inflater.unconsumed_tail
            produced += len(chunk)
            if produced > declared:
                raise _MemberError("member_size_mismatch", "larger_than_declared")
            crc = zlib.crc32(chunk, crc)
            if chunk:
                yield chunk
    if inflater is not None:
        if not inflater.eof:
            raise _MemberError("source_unreadable", "member_data_incomplete")
        if left > 0 or inflater.unused_data:
            raise _MemberError("member_size_mismatch", "compressed_size")
    if produced != declared:
        raise _MemberError("member_size_mismatch", "smaller_than_declared")
    if crc != info.CRC:
        raise _MemberError("member_crc_mismatch", "crc")


def _descriptor_forms(info):
    """Every way a data descriptor can state this entry's CRC and sizes: 12 or
    20 bytes (32-bit or 64-bit sizes), or the same after its signature."""
    forms = [struct.pack("<IQQ", info.CRC, info.compress_size, info.file_size)]
    if info.compress_size <= _ZIP32_MAX and info.file_size <= _ZIP32_MAX:
        forms.append(struct.pack("<III", info.CRC, info.compress_size, info.file_size))
    return forms + [_DESCRIPTOR_SIGNATURE + form for form in forms]


def _zip64_end_records_needed(handle, directory_start, directory_end, count) -> bool:
    """True when the 76 bytes after the central directory are a plain ZIP64 end
    record and its locator, in an archive too large to do without them."""
    handle.seek(directory_end)
    data = handle.read(_ZIP64_END_RECORDS)
    locator = data[56:]
    return (len(data) == _ZIP64_END_RECORDS
            and data.startswith(_ZIP64_END_SIGNATURE)
            and struct.unpack_from("<Q", data, 4)[0] == 44          # no extensible data after the record
            and locator.startswith(_ZIP64_LOCATOR_SIGNATURE)
            and struct.unpack_from("<Q", locator, 8)[0] == directory_end
            and (count >= _ZIP64_NEEDED_COUNT or directory_start > _ZIP64_NEEDED_OFFSET
                 or directory_end - directory_start > _ZIP64_NEEDED_OFFSET))


def _check_tiling(handle, size, entries, directory_start, directory_end, found):
    """Every byte of the file has to belong to a listed entry, to the central
    directory or to the end record. Anything else (a second archive in front,
    local entries the directory does not list, an archive comment, bytes after
    the end) is content this inventory never read and another reader may
    unpack: ``source_unreferenced_bytes``, with where it lies and how much.
    """
    def unreferenced(where, count):
        found.block("source_unreferenced_bytes", "source", where=where, bytes=count)

    if any(entry.data_start is None for entry in entries):
        return                      # an entry was not read; it has its own issue
    position = 0
    for entry in sorted(entries, key=lambda item: item.info.header_offset):
        if entry.info.header_offset > position:
            unreferenced("front" if position == 0 else "between", entry.info.header_offset - position)
        position = entry.data_start + entry.info.compress_size
        # A data descriptor may follow the data: the entry's own CRC and
        # sizes once more, and nothing else.
        after = entry.data_end - position
        if after in (12, 16, 20, 24) and entry.info.flag_bits & _FLAG_DESCRIPTOR:
            handle.seek(position)
            if handle.read(after) in _descriptor_forms(entry.info):
                position = entry.data_end
    if directory_start > position:
        unreferenced("front" if position == 0 else "before_directory", directory_start - position)

    # The end record zipfile used: the last 22 bytes when they are a record
    # without a comment, else the last signature in the final 64 KiB.
    window_start = max(size - _END_RECORD_SEARCH, 0)
    handle.seek(window_start)
    window = handle.read(size - window_start)
    plain = (len(window) >= _END_RECORD and window[-_END_RECORD:].startswith(_END_SIGNATURE)
             and window.endswith(b"\x00\x00"))
    at = len(window) - _END_RECORD if plain else window.rfind(_END_SIGNATURE)
    if at < 0 or at + _END_RECORD > len(window) or window_start + at < directory_end:
        raise _Abort("source_unreadable", reason="end_record_not_found")
    comment_length = struct.unpack_from("<H", window, at + 20)[0]
    after = len(window) - (at + _END_RECORD)
    if after or comment_length:
        unreferenced("comment" if comment_length else "after_end", after)
    between = window_start + at - directory_end
    if between and not (between == _ZIP64_END_RECORDS
                        and _zip64_end_records_needed(handle, directory_start, directory_end, len(entries))):
        unreferenced("after_directory", between)


def _inspect_zip(path, limits, found, deadline, report):
    with _open_regular(path) as handle:
        opened = os.fstat(handle.fileno())
        report.sha256, report.bytes, signatures = _hash_file(handle, deadline)
        ceiling = 2 * limits.max_members + _SIGNATURE_SLACK
        if signatures > ceiling:
            raise _Abort("limit_members", limit=limits.max_members,
                         counted="central_directory_signatures", count=signatures)
        entries, directory_start, directory_end = _parse_zip(handle, ceiling * _CENTRAL_ENTRY_MAX, found)
        _check_names(entries, found)
        _check_declared(entries, limits, found, compressed=True)
        if not _limit_hit(found):
            for entry in entries:
                if entry.readable:
                    _read_entry(entry, _zip_chunks(handle, entry), found, deadline)
            _check_duplicate_content(entries, found)
            if not found.blocking():
                # Only for an archive that is otherwise sound: every entry's
                # extent is known then, and a damaged one has its own issues.
                _check_tiling(handle, report.bytes, entries, directory_start, directory_end, found)

        sha256, size, _ = _hash_file(handle, deadline)
        try:
            current = os.stat(path)
        except OSError:
            raise _Abort("source_changed") from None
        if (sha256, size) != (report.sha256, report.bytes) or (
                (current.st_dev, current.st_ino, current.st_size, current.st_mtime_ns)
                != (opened.st_dev, opened.st_ino, opened.st_size, opened.st_mtime_ns)):
            raise _Abort("source_changed")
    return entries


# --- folder --------------------------------------------------------------

def _join(root, relative):
    return os.path.join(root, *relative.split("/")) if relative else root


def _walk_folder(root, limits, found):
    """List the folder with lstat. Links and special files are reported, never followed."""
    entries = []
    pending = [""]      # relative folders still to list, each ending in '/' ('' is the root)
    while pending:
        prefix = pending.pop()
        names = []
        with os.scandir(_join(root, prefix)) as listing:
            for item in listing:
                names.append(item.name)
                if len(entries) + len(names) > limits.max_members:
                    # Stop here: the walk itself must stay bounded.
                    raise _Abort("limit_members", limit=limits.max_members)
        subfolders = []
        for name in sorted(names):
            relative = prefix + name
            status = os.lstat(_join(root, relative))
            regular = stat.S_ISREG(status.st_mode)
            size = status.st_size if regular else 0
            entry = _Entry(index=len(entries), name=relative, path=relative,
                           is_folder=stat.S_ISDIR(status.st_mode), size=size, packed=size,
                           readable=regular, status=status)
            entries.append(entry)
            if stat.S_ISLNK(status.st_mode):
                _flag(found, entry, "member_symlink")
            elif entry.is_folder:
                subfolders.append(relative + "/")
            elif not regular:
                _flag(found, entry, "member_special_file", reason="mode")
        pending.extend(reversed(subfolders))
    return entries


def _file_chunks(path, size, status=None):
    """Yield a regular file's bytes. It has to be the file that was listed
    (when ``status`` is given) and hold exactly ``size`` bytes throughout."""
    with _open_regular(path) as handle:
        opened = os.fstat(handle.fileno())
        if status is not None and (opened.st_dev, opened.st_ino) != (status.st_dev, status.st_ino):
            raise _MemberError("source_changed", "file_replaced")
        produced = 0
        while chunk := handle.read(min(_CHUNK, size - produced + 1)):
            produced += len(chunk)
            if produced > size:
                raise _MemberError("source_changed", "file_grew")
            yield chunk
        closing = os.fstat(handle.fileno())
        if produced != size or (closing.st_size, closing.st_mtime_ns) != (opened.st_size, opened.st_mtime_ns):
            raise _MemberError("source_changed", "file_changed_while_reading")


def _inspect_folder(root, limits, found, deadline):
    entries = _walk_folder(root, limits, found)
    _check_names(entries, found)
    _check_declared(entries, limits, found, compressed=False)
    if not _limit_hit(found):
        for entry in entries:
            if entry.readable:
                chunks = _file_chunks(_join(root, entry.path), entry.size, entry.status)
                _read_entry(entry, chunks, found, deadline)
        _check_duplicate_content(entries, found)
    return entries


# --- public --------------------------------------------------------------

def _source_path(path) -> str:
    """The path as text, without trailing separators: 'link/' would make lstat follow the link."""
    path = os.fsdecode(path)
    return path.rstrip(os.sep + (os.altsep or "")) or path


def inspect_source(path, limits: Limits, log: IssueLog) -> SourceReport:
    """Inventory a ZIP file or a folder. Never writes; never raises for bad content."""
    path = _source_path(path)
    found = IssueLog()
    report = SourceReport("zip", "REJECTED", None, None, [])
    deadline = _Deadline(limits.max_seconds)
    try:
        # lstat: the source itself must not be a link, a pipe or a device.
        mode = os.lstat(path).st_mode
        if stat.S_ISDIR(mode):
            report.kind = "directory"
            entries = _inspect_folder(path, limits, found, deadline)
        elif stat.S_ISREG(mode):
            entries = _inspect_zip(path, limits, found, deadline, report)
        else:
            raise _Abort("source_unreadable", reason="not_a_file_or_folder")
    except _Abort as stop:
        found.block(stop.code, "source", **stop.detail)
    except OSError:
        found.block("source_unreadable", "source", reason="os_error")
    else:
        if not found.blocking():
            report.verdict = "ACCEPTED"
            report.members = [
                Member(entry.index, entry.name, safe_label(entry.path), digest(entry.name),
                       entry.size, entry.sha256, entry.kind)
                for entry in entries if not entry.is_folder
            ]
    log.extend(found)
    return report


def read_member(path, report: SourceReport, member: Member) -> bytes:
    """The bytes of one member of an ACCEPTED source, read again from disk.

    The member must still have the size and SHA-256 recorded at inspection;
    any difference, or a source that no longer reads the same way, raises
    ``PrepError('source_changed')``.
    """
    if report.verdict != "ACCEPTED" or member not in report.members:
        raise PrepError("source_not_accepted")
    path = _source_path(path)
    try:
        if report.kind == "zip":
            data = _reread_zip_member(path, report, member)
        else:
            data = _reread_folder_member(path, member)
    except (_MemberError, _Abort, OSError):
        raise PrepError("source_changed", index=member.index) from None
    if len(data) != member.size or hashlib.sha256(data).hexdigest() != member.sha256:
        raise PrepError("source_changed", index=member.index)
    return data


def _reread_zip_member(path, report, member) -> bytes:
    with _open_regular(path) as handle:
        if os.fstat(handle.fileno()).st_size != report.bytes:
            raise _Abort("source_changed")
        # Issues were reported at inspection; here only the member's own
        # entry matters, and its bytes are checked against the recorded hash.
        # The directory cannot be larger than the file it is in.
        entries, _, _ = _parse_zip(handle, max(report.bytes, _END_RECORD_SEARCH), IssueLog())
        if not 0 <= member.index < len(entries):
            raise _Abort("source_changed")
        entry = entries[member.index]
        if entry.name != member.name or entry.size != member.size or not entry.readable:
            raise _Abort("source_changed")
        return b"".join(_zip_chunks(handle, entry))


def _reread_folder_member(root, member) -> bytes:
    # The name was checked at inspection; check again in case the report was
    # rebuilt by hand, and make sure no parent has become a link since.
    if _name_codes(member.name):
        raise _Abort("source_changed")
    parts = member.name.split("/")
    for depth in range(len(parts)):
        if not stat.S_ISDIR(os.lstat(_join(root, "/".join(parts[:depth]))).st_mode):
            raise _Abort("source_changed")
    return b"".join(_file_chunks(_join(root, member.name), member.size))
