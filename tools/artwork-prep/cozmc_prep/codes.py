"""Shared issue log, safe labels and error type for cozmc_prep.

Reports never echo raw values that came from an input (archive member names,
manifest strings, file metadata). A value is printed only when it passes
``safe_label``; otherwise it is replaced by a short SHA-256 digest of the value.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field

SEVERITIES = ("block", "warn", "info")

# Conservative: plain ASCII words, digits and a few separators. No control
# characters, no backslash, no colon, no quotes, no angle brackets.
_SAFE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._()+,/\-]{0,159}\Z")
_CODE = re.compile(r"^[a-z][a-z0-9_]{2,63}\Z")
_HEX64 = re.compile(r"^[a-f0-9]{64}\Z")


def digest(value) -> str:
    """First 16 hex characters of the SHA-256 of a value, for naming it safely."""
    if isinstance(value, str):
        value = value.encode("utf-8", "surrogateescape")
    return hashlib.sha256(bytes(value)).hexdigest()[:16]


def safe_label(value, limit: int = 160):
    """Return ``value`` if it is safe to print in a report, else ``None``."""
    if not isinstance(value, str) or len(value) > limit:
        return None
    if not _SAFE.match(value):
        return None
    parts = value.split("/")
    if any(p in ("", ".", "..") for p in parts):
        return None
    return value


def _clean(value):
    """Reduce a detail value to something safe to serialise."""
    if value is None or isinstance(value, (bool, int)):
        return value
    if isinstance(value, float):
        return round(value, 4)
    if isinstance(value, str):
        if _HEX64.match(value) or safe_label(value) is not None:
            return value
        return {"withheld": True, "digest": digest(value), "length": len(value)}
    if isinstance(value, (list, tuple)):
        return [_clean(v) for v in value][:64]
    if isinstance(value, dict):
        return {str(k) if _CODE.match(str(k)) or safe_label(str(k)) else "key_" + digest(str(k)): _clean(v)
                for k, v in list(value.items())[:64]}
    return {"withheld": True, "type": type(value).__name__}


@dataclass(frozen=True)
class Issue:
    code: str
    severity: str
    subject: str
    detail: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {"code": self.code, "severity": self.severity, "subject": self.subject, "detail": self.detail}


class IssueLog:
    """Collects review issues. ``block`` issues stop a preparation."""

    def __init__(self):
        self._issues: list[Issue] = []

    def add(self, code: str, severity: str, subject: str = "run", **detail) -> Issue:
        if not _CODE.match(code):
            raise ValueError("issue code must be a short lowercase identifier")
        if severity not in SEVERITIES:
            raise ValueError("unknown severity")
        subject = subject if safe_label(subject) is not None else "item_" + digest(subject)
        issue = Issue(code, severity, subject, _clean(detail))
        self._issues.append(issue)
        return issue

    def block(self, code: str, subject: str = "run", **detail) -> Issue:
        return self.add(code, "block", subject, **detail)

    def warn(self, code: str, subject: str = "run", **detail) -> Issue:
        return self.add(code, "warn", subject, **detail)

    def info(self, code: str, subject: str = "run", **detail) -> Issue:
        return self.add(code, "info", subject, **detail)

    def extend(self, other: "IssueLog") -> None:
        self._issues.extend(other._issues)

    @property
    def issues(self) -> list[Issue]:
        return list(self._issues)

    def blocking(self) -> list[Issue]:
        return [i for i in self._issues if i.severity == "block"]

    def has(self, code: str) -> bool:
        return any(i.code == code for i in self._issues)

    def codes(self) -> list[str]:
        return [i.code for i in self._issues]

    def to_list(self) -> list[dict]:
        return [i.to_dict() for i in self._issues]


class PrepError(Exception):
    """A coded failure. ``code`` is safe to print; ``detail`` goes through the same cleaning."""

    def __init__(self, code: str, **detail):
        super().__init__(code)
        self.code = code
        self.detail = _clean(detail)
