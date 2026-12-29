"""The output folder: made new and exclusively, written once, hashed, and verifiable afterwards.

Rules kept here:
- the folder must not exist, its parent must, and no part of its path may be a symlink or ``..``;
- it is made with an exclusive ``os.mkdir`` and every file in it is opened with ``xb``: nothing is ever
  overwritten, cleaned up or retried in place (recovery from a failed run is a new folder);
- ``PREPARATION.json`` is written first, saying STARTED, and replaced atomically by the final record
  as the last step, so a run that dies cannot leave a folder that claims to be complete;
- ``review/output-hashes.json`` lists every other file with its size and SHA-256, and the final record
  carries the SHA-256 of that list.
"""
from __future__ import annotations

import contextlib
import hashlib
import json
import os
import re
import stat

from .codes import PrepError, digest, safe_label
from .privacy import screen_public_text

RECORD = "PREPARATION.json"
HASH_RECORD = "review/output-hashes.json"
PARTIAL_RECORD = "PREPARATION.json.partial"     # exists only between writing the final record and renaming it
COMPLETE_STATUSES = ("PREPARED_FOR_REVIEW", "INCOMPLETE_MASTERS_NOT_VERIFIED")
# Every status this tool writes. Nothing else found in a record is ever reported back as a status.
KNOWN_STATUSES = ("STARTED", "FAILED", *COMPLETE_STATUSES)
# The two hashed review files a record's status is checked against.
ISSUES_FILE = "review/issues.json"
SOURCE_HASHES_FILE = "review/source-hashes.json"
# The outcome of the run, scan of the written folder included, in a file the hash list covers: the
# final record must agree with it, so changing the record alone cannot turn a failure into a success.
RUN_RESULT_FILE = "review/run-result.json"
FAILED_MARK = "review/run-failed.json"
RUN_RESULT_SCHEMA = "cozmc-run-result/1"

_COMPONENT = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,254}")
_SHA256 = re.compile(r"[a-f0-9]{64}")
_CHUNK = 1 << 20
_MAX_RECORD_BYTES = 4 * 2**20
_MAX_HASH_RECORD_BYTES = 32 * 2**20
_MAX_LISTED_FILES = 100_000


def json_bytes(obj) -> bytes:
    """The one way JSON files are written: stable key order as built, two-space indent, final newline."""
    return (json.dumps(obj, indent=2, ensure_ascii=False, sort_keys=False, allow_nan=False) + "\n").encode("utf-8")


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _relative_parts(rel: str) -> list[str]:
    """The components of a path inside the output folder, or ValueError when it is not a plain one."""
    parts = rel.split("/") if isinstance(rel, str) else []
    if not parts or any(not _COMPONENT.fullmatch(part) or part.endswith(".") for part in parts):
        raise ValueError("not a plain relative path")
    return parts


def resolve_new_output(path) -> str:
    """The absolute path of an output folder that may be created, or PrepError:
    ``output_unsafe_path`` (a ``..`` or a symlink anywhere in it), ``output_parent_missing``,
    ``output_exists``, ``output_unwritable`` (the system will not even look the name up: too long,
    or no permission). Nothing is created here."""
    try:
        text = os.fspath(path)
    except TypeError:
        raise PrepError("output_unsafe_path") from None
    if not isinstance(text, str) or not text or "\x00" in text:
        raise PrepError("output_unsafe_path")
    separators = os.sep + (os.altsep or "")
    if ".." in re.split("[" + re.escape(separators) + "]", text):
        raise PrepError("output_unsafe_path")
    absolute = os.path.abspath(text)
    parent, name = os.path.split(absolute)
    if not name:                        # the file system root itself
        raise PrepError("output_unsafe_path")

    # Every existing part of the path is looked at without following links.
    drive, tail = os.path.splitdrive(parent)
    current = drive + os.sep
    for part in [piece for piece in tail.split(os.sep) if piece]:
        current = os.path.join(current, part)
        try:
            mode = os.lstat(current).st_mode
        except OSError:
            raise PrepError("output_parent_missing") from None
        if stat.S_ISLNK(mode):
            raise PrepError("output_unsafe_path")
        if not stat.S_ISDIR(mode):
            raise PrepError("output_parent_missing")
    try:
        mode = os.lstat(absolute).st_mode
    except FileNotFoundError:
        return absolute
    except OSError:
        raise PrepError("output_unwritable") from None
    raise PrepError("output_unsafe_path" if stat.S_ISLNK(mode) else "output_exists")


class OutputFolder:
    """A new output folder and the record of what was written into it."""

    def __init__(self, root: str):
        self.root = root
        self._written: dict[str, tuple[int, str]] = {}      # relative path -> (bytes, sha256)
        self._folders: set[str] = set()                     # relative folders this run made
        self._reserved: set[str] = set()                    # the two record files, written by their own steps

    @classmethod
    def create_exclusive(cls, path) -> "OutputFolder":
        root = resolve_new_output(path)
        try:
            os.mkdir(root, 0o755)
        except FileExistsError:
            raise PrepError("output_exists") from None
        except FileNotFoundError:
            raise PrepError("output_parent_missing") from None
        except OSError:
            # No permission, a read-only file system, a name the file system will not take: a
            # refusal like the others, with nothing written, not a traceback.
            raise PrepError("output_unwritable") from None
        return cls(root)

    def _full(self, parts: list[str]) -> str:
        return os.path.join(self.root, *parts)

    def _write_new(self, rel: str, data: bytes) -> None:
        parts = _relative_parts(rel)
        for depth in range(1, len(parts)):
            folder = "/".join(parts[:depth])
            if folder not in self._folders:
                os.mkdir(self._full(parts[:depth]), 0o755)      # fails if it exists: this run did not make it
                self._folders.add(folder)
        with open(self._full(parts), "xb") as handle:           # never overwrites
            handle.write(data)

    def write(self, rel: str, data: bytes) -> str:
        """Write one new file and record its size and SHA-256. Returns the SHA-256."""
        if rel in (RECORD, HASH_RECORD, PARTIAL_RECORD) or rel in self._written:
            raise ValueError("this output path is reserved or already written")
        self._write_new(rel, data)
        self._written[rel] = (len(data), sha256_hex(data))
        return self._written[rel][1]

    def write_json(self, rel: str, obj) -> str:
        return self.write(rel, json_bytes(obj))

    def files(self) -> list[dict]:
        """Every file written so far, by path: {"path", "bytes", "sha256"}."""
        return [{"path": rel, "bytes": size, "sha256": sha256}
                for rel, (size, sha256) in sorted(self._written.items())]

    def write_started(self, record: dict) -> None:
        """The first file of a run: the record saying STARTED."""
        self._reserve(RECORD)
        self._write_new(RECORD, json_bytes(record))

    def write_hash_record(self) -> str:
        """Write review/output-hashes.json for every file written so far; returns its own SHA-256."""
        self._reserve(HASH_RECORD)
        data = json_bytes({"files": self.files()})
        self._write_new(HASH_RECORD, data)
        return sha256_hex(data)

    def finish(self, record: dict) -> None:
        """Replace the STARTED record with the final one in a single rename."""
        partial = os.path.join(self.root, PARTIAL_RECORD)
        data = json_bytes(record)
        with open(partial, "xb") as handle:
            made = True
            try:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
            except OSError:
                made = False
        try:
            if not made:
                raise PrepError("record_write_failed")
            os.replace(partial, os.path.join(self.root, RECORD))
        except OSError:
            made = False
            raise PrepError("record_write_failed") from None     # the system's own message quotes the path
        finally:
            if not made:
                with contextlib.suppress(OSError):
                    os.remove(partial)                            # this call made it
        _sync_folder(self.root)

    def abandon(self, record: dict) -> None:
        """Mark a run that went wrong inside. The hash list may already be written and complete by then, so a
        file it does not know is added: whatever is later typed into the record, the folder does not verify.
        Never raises for a full or failing disk; the record then still says STARTED, which does not verify."""
        with contextlib.suppress(OSError, PrepError, ValueError):
            self.write(FAILED_MARK, json_bytes({"schema": "cozmc-run-failed/1", "status": "FAILED"}))
        with contextlib.suppress(OSError, PrepError):
            self.finish(record)

    def _reserve(self, rel: str) -> None:
        if rel in self._reserved:
            raise ValueError("this record was already written")
        self._reserved.add(rel)


def _sync_folder(path: str) -> None:
    """Ask the system to make a rename durable. Not every platform can open a folder; that is not an error."""
    try:
        descriptor = os.open(path, os.O_RDONLY)
    except OSError:
        return
    try:
        os.fsync(descriptor)
    except OSError:
        pass
    finally:
        os.close(descriptor)


# ---------------------------------------------------------------------------------------------------
# Verification

def _label(rel: str) -> str:
    """A path found in the folder, printable only when it is plainly harmless."""
    harmless = rel.isprintable() and safe_label(rel) is not None and not screen_public_text(rel)
    return rel if harmless else "item_" + digest(rel)


def _read_regular(path: str, limit: int) -> bytes | None:
    """A regular file's bytes, never through a link and never past ``limit``; None otherwise."""
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0)
    try:
        descriptor = os.open(path, flags)
    except OSError:
        return None
    try:
        if not stat.S_ISREG(os.fstat(descriptor).st_mode):
            return None
        chunks, total = [], 0
        while total <= limit:
            chunk = os.read(descriptor, min(_CHUNK, limit + 1 - total))
            if not chunk:
                return b"".join(chunks)
            chunks.append(chunk)
            total += len(chunk)
        return None
    except OSError:
        return None
    finally:
        os.close(descriptor)


def _hash_regular(path: str, expected_size: int) -> tuple[int, str] | None:
    """(size, sha256) of a regular file read in chunks, stopping one chunk past the expected size."""
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0)
    try:
        descriptor = os.open(path, flags)
    except OSError:
        return None
    try:
        if not stat.S_ISREG(os.fstat(descriptor).st_mode):
            return None
        hasher, size = hashlib.sha256(), 0
        while size <= expected_size:
            chunk = os.read(descriptor, _CHUNK)
            if not chunk:
                break
            hasher.update(chunk)
            size += len(chunk)
        return size, hasher.hexdigest()
    except OSError:
        return None
    finally:
        os.close(descriptor)


def _load_object(data: bytes | None):
    """Parsed JSON object, or None for anything that is not one."""
    if data is None:
        return None
    try:
        parsed = json.loads(data.decode("utf-8"))
    except (ValueError, RecursionError):
        return None
    return parsed if isinstance(parsed, dict) else None


def _listed_files(hash_record: dict) -> dict[str, tuple[int, str]] | None:
    """The hash record's entries as {path: (bytes, sha256)}, or None when any entry is not exactly
    {"path", "bytes", "sha256"} with a plain relative path, or two entries name one file."""
    entries = hash_record.get("files")
    if set(hash_record) != {"files"} or not isinstance(entries, list) or len(entries) > _MAX_LISTED_FILES:
        return None
    listed, folded = {}, set()
    for entry in entries:
        if not isinstance(entry, dict) or set(entry) != {"path", "bytes", "sha256"}:
            return None
        rel, size, sha256 = entry["path"], entry["bytes"], entry["sha256"]
        try:
            _relative_parts(rel)
        except ValueError:
            return None
        if type(size) is not int or size < 0 or not isinstance(sha256, str) or not _SHA256.fullmatch(sha256):
            return None
        # Case is ignored for "the same file": the folder may sit on a file system that ignores it.
        if rel in (RECORD, HASH_RECORD, PARTIAL_RECORD) or rel.casefold() in folded:
            return None
        folded.add(rel.casefold())
        listed[rel] = (size, sha256)
    return listed


def _walk(root: str):
    """Yield (relative path, lstat mode) for everything under root, without following links."""
    pending = [""]
    while pending:
        prefix = pending.pop()
        with os.scandir(os.path.join(root, *prefix.split("/")) if prefix else root) as listing:
            names = sorted(item.name for item in listing)
        for name in names:
            rel = prefix + "/" + name if prefix else name
            mode = os.lstat(os.path.join(root, *rel.split("/"))).st_mode
            yield rel, mode
            if stat.S_ISDIR(mode):
                pending.append(rel)


def run_result(status: str, issue_counts: dict, release_blockers: list, scan_findings: list) -> dict:
    """The content of review/run-result.json."""
    return {"schema": RUN_RESULT_SCHEMA, "status": status,
            "issues": {name: issue_counts[name] for name in ("block", "warn", "info")},
            "releaseBlockers": release_blockers,
            "privacyScanOfOutput": {"findings": len(scan_findings), "items": list(scan_findings)}}


def _severity_counts(entries) -> dict:
    return {name: sum(entry.get("severity") == name for entry in entries) for name in ("block", "warn", "info")}


def _record_is_clean(record: dict) -> bool:
    """Whether nothing in the record itself speaks against a complete status."""
    counts, scan = record.get("issues"), record.get("privacyScan")
    return ("internalError" not in record
            and isinstance(counts, dict) and set(counts) == {"block", "warn", "info"}
            and all(type(count) is int and count >= 0 for count in counts.values()) and counts["block"] == 0
            and isinstance(scan, dict) and type(scan.get("findings")) is int and scan["findings"] == 0
            and scan.get("items") == [])


def verify_output(path) -> dict:
    """Check a finished output folder against its own records. Read-only.

    Returns {"ok", "status", "filesListed", "problems": [{"code", "path"}]}. It is ``ok`` only when
    the run finished with a complete status, the hash list is the one the final record names, every
    listed file is present with the listed size and SHA-256, nothing else is in the folder, and the
    record's status does not contradict the hashed review files.
    PREPARATION.json itself is covered by no hash: it is the record that holds the hash of the list.
    So ``status`` is given only when it is one of the statuses this tool writes (anything else found
    there is never repeated), and a complete status must agree with everything else on record:
    the record itself (no privacy finding, no blocking issue, no internal error:
    ``record_contradicts_itself``), review/run-result.json (the hashed outcome of the run, its final
    privacy scan included: ``record_contradicts_run_result``), review/issues.json
    (``record_contradicts_issues``) and review/source-hashes.json (a master not verified there rules
    out PREPARED_FOR_REVIEW: ``record_contradicts_source_hashes``). ``review_file_unreadable`` when
    one of the three cannot be read for the comparison.

    This finds a folder whose parts disagree. It is no proof of who made the folder: someone who can
    rewrite every file and every hash in it can make a consistent one. Only a hash kept elsewhere
    (the SHA-256 of the delivered archive) answers that.
    """
    result = {"ok": False, "status": None, "filesListed": 0, "problems": []}

    def problem(code: str, rel: str | None = None) -> None:
        result["problems"].append({"code": code, "path": None if rel is None else _label(rel)})

    try:
        root = os.fspath(path)
        is_folder = stat.S_ISDIR(os.lstat(root).st_mode)
    except (OSError, TypeError, ValueError):
        is_folder = False
    if not is_folder:
        problem("output_not_found")
        return result

    record = _load_object(_read_regular(os.path.join(root, RECORD), _MAX_RECORD_BYTES))
    if record is None:
        problem("record_unreadable", RECORD)
        return result
    status = record.get("status")
    if isinstance(status, str) and status in KNOWN_STATUSES:
        result["status"] = status
    if not isinstance(status, str) or status not in COMPLETE_STATUSES:
        problem("run_not_complete", RECORD)
    elif not _record_is_clean(record):
        problem("record_contradicts_itself", RECORD)

    hash_bytes = _read_regular(os.path.join(root, *HASH_RECORD.split("/")), _MAX_HASH_RECORD_BYTES)
    hash_record = _load_object(hash_bytes)
    listed = _listed_files(hash_record) if hash_record is not None else None
    if listed is None:
        problem("hash_record_unreadable", HASH_RECORD)
        return result
    if record.get("outputHashesSha256") != sha256_hex(hash_bytes):
        problem("hash_record_mismatch", HASH_RECORD)
    result["filesListed"] = len(listed)

    expected_folders = set()
    for rel in list(listed) + [HASH_RECORD]:
        parts = rel.split("/")
        expected_folders.update("/".join(parts[:depth]) for depth in range(1, len(parts)))

    try:
        found = dict(_walk(root))
    except OSError:
        problem("output_unreadable")
        return result
    for rel, mode in found.items():
        if stat.S_ISDIR(mode):
            if rel not in expected_folders:
                problem("folder_not_listed", rel)
        elif not stat.S_ISREG(mode):
            problem("entry_not_regular", rel)
        elif rel not in listed and rel not in (RECORD, HASH_RECORD):
            problem("file_not_listed", rel)

    for rel, (size, sha256) in sorted(listed.items()):
        mode = found.get(rel)
        if mode is None:
            problem("file_missing", rel)
        elif stat.S_ISREG(mode):        # anything else was reported above
            actual = _hash_regular(os.path.join(root, *rel.split("/")), size)
            if actual is None:
                problem("file_unreadable", rel)
            elif actual[0] != size:
                problem("file_size_mismatch", rel)
            elif actual[1] != sha256:
                problem("file_hash_mismatch", rel)

    if all(seen["code"] == "record_contradicts_itself" for seen in result["problems"]):
        # Every listed file is intact, so the review files can be read as what the run wrote. The
        # record's own status is the one thing no hash covers: it must agree with them.
        issues = _load_object(_read_regular(os.path.join(root, *ISSUES_FILE.split("/")), _MAX_HASH_RECORD_BYTES))
        entries = issues.get("issues") if ISSUES_FILE in listed and issues is not None else None
        usable = isinstance(entries, list) and all(isinstance(entry, dict) for entry in entries)
        if not usable:
            problem("review_file_unreadable", ISSUES_FILE)
        elif any(entry.get("severity") == "block" for entry in entries):
            problem("record_contradicts_issues", ISSUES_FILE)       # a complete status, and a blocking issue
        elif record.get("issues") != _severity_counts(entries):
            problem("record_contradicts_issues", ISSUES_FILE)       # the counts are not those of the list
        outcome = _load_object(_read_regular(os.path.join(root, *RUN_RESULT_FILE.split("/")), _MAX_HASH_RECORD_BYTES))
        if RUN_RESULT_FILE not in listed or outcome is None:
            problem("review_file_unreadable", RUN_RESULT_FILE)
        elif usable and outcome != run_result(status, _severity_counts(entries), record.get("releaseBlockers"), []):
            problem("record_contradicts_run_result", RUN_RESULT_FILE)
        hashes = _load_object(_read_regular(os.path.join(root, *SOURCE_HASHES_FILE.split("/")), _MAX_HASH_RECORD_BYTES))
        artworks = hashes.get("artworks") if SOURCE_HASHES_FILE in listed and hashes is not None else None
        if not isinstance(artworks, list) or not all(isinstance(entry, dict) for entry in artworks):
            problem("review_file_unreadable", SOURCE_HASHES_FILE)
        elif status == "PREPARED_FOR_REVIEW" and any(entry.get("verified") is not True for entry in artworks):
            problem("record_contradicts_source_hashes", SOURCE_HASHES_FILE)

    result["ok"] = not result["problems"]
    return result
