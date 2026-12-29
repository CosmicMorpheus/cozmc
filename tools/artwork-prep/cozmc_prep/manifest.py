"""Strict loader for ``cozmc-collection-manifest/1``.

The manifest is input from outside and is treated as hostile: every key must be one the schema names,
every value is type- and range-checked, and nothing missing is filled with a guess. A manifest that
raises any blocking issue is not returned at all.

Issues carry the location of the problem as their subject, written with schema key names and list
indexes only (``artworks/3/title``; ``manifest`` for the document itself). The offending key or value
is never put in an issue: an unknown key is named by a digest.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import re
import stat
import unicodedata
from dataclasses import dataclass

from .codes import IssueLog, digest
from .privacy import private_key_name, screen_public_text

SCHEMA = "cozmc-collection-manifest/1"
SIGNS = ("aries", "taurus", "gemini", "cancer", "leo", "virgo", "libra", "scorpio", "sagittarius",
         "capricorn", "aquarius", "pisces")
STATUS_FIELDS = ("artworkApproval", "signatureSelection", "signaturePlacement", "holoDerivativePermission",
                 "mintStatus", "releasePermission")
APPROVAL_STATES = ("unknown", "pending", "reported_approved", "approved", "declined")
MINT_STATES = ("unknown", "not_minted", "minted")
EVIDENCED_STATES = ("reported_approved", "approved")
KINDS = ("zodiac-12", "open")
REFERENCE_ROLES = ("overview", "reference")
MASTER_MEDIA_TYPES = ("image/png", "image/webp", "image/jpeg")
ALPHA_EXPECTATIONS = ("opaque", "transparent", "any")
SIGNATURE_USES = ("dark", "light")
DEFAULT_EFFECTS = {"foil": 72, "stars": 68, "tilt": 12}
EFFECT_MAXIMUM = {"foil": 100, "stars": 100, "tilt": 18}

MAX_BYTES = 4 * 2**20
MAX_DEPTH = 16                  # the schema itself nests 6 deep
MAX_STRING = 2000               # characters, any string in the manifest
MAX_ID = 64
MAX_ARTWORKS = 512              # for kind "open"; "zodiac-12" is exactly 12
MAX_SIGNATURES = 16
MAX_WIDTHS = 8
MAX_FACES = 4
MAX_GLOW_POINTS = 32
MAX_REFERENCES = 64
MAX_PAGE = 100_000              # a page number in a referenced document
MAX_ISSUES = 200                # blocking issues reported for one manifest before the rest are counted only
CARD_TEXT_UNITS = 48            # UTF-16 units the renderer draws before it cuts the text
SAFE_INTEGER = 2**53 - 1
MAX_DIMENSION = 65535

_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
_SHA256 = re.compile(r"[a-f0-9]{64}")
_COLOR = re.compile(r"#[0-9a-f]{6}")
_FILE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,119}")
# Names Windows keeps for devices, whatever the extension. Ids become folder names, files stay files.
_RESERVED = frozenset(["con", "prn", "aux", "nul"] + [f"com{n}" for n in range(1, 10)]
                      + [f"lpt{n}" for n in range(1, 10)])
# Unicode categories refused in every string: controls, invisible format characters (zero-width,
# direction overrides), lone surrogates, line and paragraph separators.
_REFUSED_CATEGORIES = ("Cc", "Cf", "Cs", "Zl", "Zp")

_ROOT_KEYS = ("schema", "collection", "masters", "derivatives", "signatures", "selectedSignature", "holo",
              "status", "sourceReferences", "artworks")
_COLLECTION_KEYS = ("id", "name", "series", "version", "kind", "artist", "description", "coverArtworkId",
                    "galleryOrder")
_ARTIST_KEYS = ("id", "name")
_MASTERS_KEYS = ("mediaType", "width", "height", "alpha")
_DERIVATIVES_KEYS = ("widths", "quality")
_SIGNATURE_KEYS = ("id", "file", "sha256", "tone", "useOn", "vectorFile", "vectorSha256", "colorProfileSha256")
_STATUS_KEYS = ("state", "evidence", "assetId")
_ARTWORK_KEYS = ("id", "sign", "title", "cardLabel", "approvedVersion", "alt", "faces", "master",
                 "priorDerivatives", "glow", "symbolism", "status")
_MASTER_KEYS = ("sha256", "bytes")
_PRIOR_KEYS = ("width", "file", "sha256", "bytes")
_GLOW_KEYS = ("points", "review")
_REVIEW_KEYS = ("state", "evidence", "facesReviewed")
_POINT_KEYS = ("x", "y", "color", "radius")
_REFERENCE_KEYS = ("sha256", "role")
_SYMBOLISM_KEYS = ("documentSha256", "page")
# Every key name the schema uses anywhere: the only names a reported location may contain.
_SCHEMA_KEYS = frozenset(
    _ROOT_KEYS + _COLLECTION_KEYS + _ARTIST_KEYS + _MASTERS_KEYS + _DERIVATIVES_KEYS + _SIGNATURE_KEYS
    + _STATUS_KEYS + _ARTWORK_KEYS + _MASTER_KEYS + _PRIOR_KEYS + _GLOW_KEYS + _REVIEW_KEYS + _POINT_KEYS
    + _REFERENCE_KEYS + _SYMBOLISM_KEYS
    + STATUS_FIELDS + ("effects",) + tuple(DEFAULT_EFFECTS))


@dataclass(frozen=True)
class Status:
    state: str
    evidence: str | None            # a reference to a record held elsewhere; recorded, never verified
    asset_id: int | None = None     # only ever set on a minted mintStatus


@dataclass(frozen=True)
class Signature:
    id: str
    file: str
    sha256: str
    tone: str
    use_on: str
    vector_file: str | None
    vector_sha256: str | None
    color_profile_sha256: str | None = None      # the one colour profile this file may carry


@dataclass(frozen=True)
class PriorDerivative:
    width: int
    file: str
    sha256: str
    bytes: int


@dataclass(frozen=True)
class SourceReference:
    """An image that travels with the masters as a reference (an overview sheet): accepted in the
    source, never published, derived from or embedded."""
    sha256: str
    role: str


@dataclass(frozen=True)
class Symbolism:
    """A pointer into a symbolism document held elsewhere: its hash and a page. Never the text."""
    document_sha256: str
    page: int


@dataclass(frozen=True)
class Artwork:
    id: str
    sign: str | None
    title: str
    card_label: str | None
    approved_version: str
    alt: str
    faces: int
    master_sha256: str
    master_bytes: int | None
    prior_derivatives: tuple
    glow_points: tuple              # dicts {x, y, color, radius}
    glow_review: dict | None        # {state, evidence, facesReviewed} as supplied
    symbolism: Symbolism | None
    status: dict                    # all six STATUS_FIELDS, collection status with this artwork's overrides

    def card_text(self) -> str:
        """The text drawn on the card: the short label when there is one, else the title."""
        return self.card_label or self.title


@dataclass(frozen=True)
class Manifest:
    schema: str
    collection_id: str
    name: str
    series: str
    version: str
    kind: str
    artist_id: str
    artist_name: str
    description: str | None
    cover_artwork_id: str | None
    gallery_order: int | float | None
    master_media_type: str
    master_width: int
    master_height: int
    master_alpha: str
    widths: tuple
    quality: int
    signatures: tuple
    selected_signature: Signature
    effects: dict
    status: dict                    # all six STATUS_FIELDS
    source_references: tuple
    artworks: tuple
    sha256: str                     # of the manifest file bytes; '' when validated from memory


def utf16_units(text: str) -> int:
    """Length as the renderer (JavaScript) counts it: a character outside the BMP is two units."""
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


class _JsonObject(dict):
    """A parsed JSON object that remembers how many of its keys were repeats."""
    __slots__ = ("duplicates",)


def _object_from_pairs(pairs):
    parsed = _JsonObject(pairs)
    parsed.duplicates = len(pairs) - len(parsed)
    return parsed


class _NonFiniteNumber(ValueError):
    pass


def _refuse_constant(name):
    raise _NonFiniteNumber(name)


_STRUCTURE = re.compile(r'[\\"\[\]{}]')


def _nesting_depth(text: str) -> int:
    """Deepest nesting of arrays and objects in JSON text, found without parsing it."""
    depth = deepest = 0
    in_string = False
    escaped_at = -1
    for match in _STRUCTURE.finditer(text):
        position = match.start()
        char = text[position]
        if in_string:
            if position == escaped_at:
                continue
            if char == "\\":
                escaped_at = position + 1
            elif char == '"':
                in_string = False
        elif char == '"':
            in_string = True
        elif char in "[{":
            depth += 1
            deepest = max(deepest, depth)
        elif char in "]}":
            depth -= 1
    return deepest


def _join(at: str, key) -> str:
    return f"{at}/{key}" if at else str(key)


class _Validator:
    """Checks one manifest. Each helper returns the checked value, or None after reporting a problem."""

    def __init__(self, log: IssueLog):
        self.log = log
        self.blocks = 0
        self.evidence_recorded = False
        self.collection_id = None       # set once each has passed its checks: they name public folders
        self.artist_id = None
        self.faces_omitted = 0

    def block(self, code: str, at: str, **detail) -> None:
        self.blocks += 1
        if self.blocks <= MAX_ISSUES:
            self.log.block(code, at or "manifest", **detail)
        elif self.blocks == MAX_ISSUES + 1:
            self.log.block("manifest_too_many_issues", "manifest", limit=MAX_ISSUES)

    # -- whole-document checks ----------------------------------------------------------------------

    def scan_tree(self, data) -> None:
        """Visit every node, including those under keys the schema does not know: private key names,
        repeated keys and non-finite numbers are refused wherever they are."""
        stack = [(data, "", 1)]
        while stack:
            node, at, depth = stack.pop()
            if isinstance(node, float) and not math.isfinite(node):
                self.block("manifest_invalid_number", at)
            if not isinstance(node, (dict, list)):
                continue
            if depth > MAX_DEPTH:
                self.block("manifest_too_deep", at, limit=MAX_DEPTH)
                continue
            if isinstance(node, list):
                stack.extend((item, _join(at, index), depth + 1) for index, item in enumerate(node))
                continue
            if getattr(node, "duplicates", 0):
                self.block("manifest_duplicate_key", at, repeated=node.duplicates)
            for key, value in node.items():
                if private_key_name(key):
                    self.block("manifest_private_field", at, key_digest=digest(str(key)), key_length=len(key))
                # Only schema names are printed; any other key is hostile until proven otherwise.
                stack.append((value, _join(at, key if key in _SCHEMA_KEYS else "unknown-key"), depth + 1))

    # -- value helpers ------------------------------------------------------------------------------

    def obj(self, value, at: str, allowed: tuple, required: tuple = ()):
        if not isinstance(value, dict):
            self.block("manifest_wrong_type", at, expected="object")
            return None
        for key in value:
            # Private-looking keys were already reported by scan_tree as manifest_private_field.
            if key not in allowed and not private_key_name(key):
                self.block("manifest_unknown_key", at, key_digest=digest(str(key)), key_length=len(str(key)))
        for key in required:
            if value.get(key) is None:        # absent or null: reported, never filled with a guess
                self.block("manifest_missing_field", _join(at, key))
        return value

    def array(self, value, at: str, minimum: int, maximum: int, code: str = "manifest_invalid_value"):
        if not isinstance(value, list):
            self.block("manifest_wrong_type", at, expected="array")
            return None
        if not minimum <= len(value) <= maximum:
            self.block(code, at, minimum=minimum, maximum=maximum, count=len(value))
            return None
        return value

    def string(self, value, at: str, maximum: int = MAX_STRING):
        if not isinstance(value, str):
            self.block("manifest_wrong_type", at, expected="string")
            return None
        if not value:
            self.block("manifest_empty_string", at)
            return None
        problems = []
        if len(value) > maximum:
            problems.append("manifest_string_too_long")
            value = value[:maximum]       # bound the work below; the string is refused either way
        if any(unicodedata.category(ch) in _REFUSED_CATEGORIES for ch in value):
            problems.append("manifest_control_character")
        if value != value.strip():
            problems.append("manifest_string_whitespace")
        if not unicodedata.is_normalized("NFC", value):
            problems.append("manifest_string_not_nfc")
        for code in problems:
            self.block(code, at)
        return None if problems else value

    def public_text(self, value, at: str):
        """A string that will be shown to the public: also screened for private-looking content."""
        text = self.string(value, at)
        return None if text is None else self.screened(text, at)

    def screened(self, value: str, at: str):
        """Hold a value to the public-text screens. A hit is reported by pattern id only."""
        patterns = screen_public_text(value)
        for pattern in patterns:
            self.block("public_text_private_pattern", at, pattern=pattern)
        return None if patterns else value

    def joined(self, paths, at: str, joined_with: str) -> None:
        """Ids, widths and file names are joined into public paths, and a join can read as something
        no part does: an id ending -12-25 followed by the width 1600 is a date. The parts have each
        passed the screens already, so a hit here comes from the join; it is reported at ``at``."""
        patterns = {pattern for path in paths for pattern in screen_public_text(path)}
        for pattern in sorted(patterns):
            self.block("public_text_private_pattern", at, pattern=pattern, joined_with=joined_with)

    def ident(self, value, at: str):
        if not isinstance(value, str):
            self.block("manifest_wrong_type", at, expected="string")
            return None
        if len(value) > MAX_ID or not _ID.fullmatch(value) or value in _RESERVED:
            self.block("manifest_invalid_id", at)
            return None
        # An id becomes part of a URL and of file names: it is public, so it is screened like public text.
        return self.screened(value, at)

    def sha256(self, value, at: str):
        if not isinstance(value, str):
            self.block("manifest_wrong_type", at, expected="string")
            return None
        if not _SHA256.fullmatch(value):
            self.block("manifest_invalid_hash", at)
            return None
        return value

    def file_name(self, value, at: str, extensions: tuple):
        if not isinstance(value, str):
            self.block("manifest_wrong_type", at, expected="string")
            return None
        stem = value.split(".", 1)[0].lower()
        if not _FILE_NAME.fullmatch(value) or not value.endswith(extensions) or stem in _RESERVED:
            self.block("manifest_unsafe_file_name", at)
            return None
        # A file name is public too (signature files are published under their own names).
        return self.screened(value, at)

    def integer(self, value, at: str, minimum: int, maximum: int):
        if type(value) is not int:          # bool is an int subclass, 1.0 is a float: neither is accepted
            self.block("manifest_wrong_type", at, expected="integer")
            return None
        if not minimum <= value <= maximum:
            self.block("manifest_invalid_value", at, minimum=minimum, maximum=maximum)
            return None
        return value

    def number(self, value, at: str, minimum: float, maximum: float, code: str = "manifest_invalid_value"):
        if type(value) not in (int, float):
            self.block("manifest_wrong_type", at, expected="number")
            return None
        # isfinite is asked of floats only: it cannot take an integer too large for a float.
        if (isinstance(value, float) and not math.isfinite(value)) or not minimum <= value <= maximum:
            self.block(code, at, minimum=minimum, maximum=maximum)
            return None
        return value

    def choice(self, value, at: str, options: tuple, code: str = "manifest_invalid_value"):
        if not isinstance(value, str):
            self.block("manifest_wrong_type", at, expected="string")
            return None
        if value not in options:
            self.block(code, at, allowed=list(options))
            return None
        return value

    def field(self, parent: dict, key: str, at: str, check, *args):
        """Check ``parent[key]`` when it is present and not null. Absence is the caller's business."""
        value = parent.get(key)
        return None if value is None else check(value, _join(at, key), *args)

    # -- sections -----------------------------------------------------------------------------------

    def status_entry(self, value, at: str, mint: bool):
        entry = self.obj(value, at, _STATUS_KEYS, required=("state",))
        if entry is None:
            return None
        states = MINT_STATES if mint else APPROVAL_STATES
        state = self.field(entry, "state", at, self.choice, states, "status_invalid_state")
        evidence = self.field(entry, "evidence", at, self.string)
        asset_id = None
        if "assetId" in entry:
            # Only a minted mintStatus may carry an asset id; nowhere else, not even as null.
            if not (mint and state == "minted"):
                self.block("status_asset_id_not_allowed", _join(at, "assetId"))
            elif type(entry["assetId"]) is not int or not 1 <= entry["assetId"] <= SAFE_INTEGER:
                self.block("status_asset_id_invalid", _join(at, "assetId"))
            else:
                asset_id = entry["assetId"]
        if state is None:
            return None
        if not mint and state == "declined":
            # Nothing is prepared for the public from something that was declined.
            self.block("status_declined", at)
        needs_evidence = state != "unknown" if mint else state in EVIDENCED_STATES
        if needs_evidence and evidence is None:
            self.block("status_without_evidence", at)
        if evidence is not None:
            self.evidence_recorded = True
        return Status(state, evidence, asset_id)

    def status_block(self, value, at: str) -> dict:
        """The status fields that are given. The six are separate: none is inferred from another."""
        block = self.obj(value, at, STATUS_FIELDS)
        given = {}
        for name in STATUS_FIELDS if block else ():
            entry = self.field(block, name, at, self.status_entry, name == "mintStatus")
            if entry is not None:
                given[name] = entry
        return given

    def collection(self, value) -> dict:
        at = "collection"
        section = self.obj(value, at, _COLLECTION_KEYS, required=("id", "name", "series", "version", "kind", "artist"))
        if section is None:
            return {}
        out = {
            "collection_id": self.field(section, "id", at, self.ident),
            "name": self.field(section, "name", at, self.public_text),
            "series": self.field(section, "series", at, self.public_text),
            "version": self.field(section, "version", at, self.public_text),
            "kind": self.field(section, "kind", at, self.choice, KINDS),
            "description": self.field(section, "description", at, self.public_text),
            "cover_artwork_id": self.field(section, "coverArtworkId", at, self.ident),
            "gallery_order": self.field(section, "galleryOrder", at, self.number, -1_000_000, 1_000_000),
        }
        artist = self.field(section, "artist", at, self.obj, _ARTIST_KEYS, ("id", "name")) or {}
        out["artist_id"] = self.field(artist, "id", "collection/artist", self.ident)
        out["artist_name"] = self.field(artist, "name", "collection/artist", self.public_text)
        self.collection_id, self.artist_id = out["collection_id"], out["artist_id"]
        # Both are drawn on every card, and the renderer cuts card text without saying so.
        for where, text in (("collection/name", out["name"]), ("collection/artist/name", out["artist_name"])):
            if text is not None and utf16_units(text) > CARD_TEXT_UNITS:
                self.block("collection_text_exceeds_renderer_limit", where, maximum=CARD_TEXT_UNITS)
        if section.get("description") is not None:
            self.log.warn("copy_needs_approval", "collection/description")
        if section.get("coverArtworkId") is None:
            self.log.warn("gallery_cover_not_chosen", "collection/coverArtworkId")
        return out

    def masters(self, value) -> dict:
        at = "masters"
        section = self.obj(value, at, _MASTERS_KEYS, required=_MASTERS_KEYS)
        if section is None:
            return {}
        return {
            "master_media_type": self.field(section, "mediaType", at, self.choice, MASTER_MEDIA_TYPES),
            "master_width": self.field(section, "width", at, self.integer, 1, MAX_DIMENSION),
            "master_height": self.field(section, "height", at, self.integer, 1, MAX_DIMENSION),
            "master_alpha": self.field(section, "alpha", at, self.choice, ALPHA_EXPECTATIONS),
        }

    def derivatives(self, value) -> dict:
        at = "derivatives"
        section = self.obj(value, at, _DERIVATIVES_KEYS, required=_DERIVATIVES_KEYS)
        if section is None:
            return {}
        widths = None
        raw = section.get("widths")
        if raw is not None:
            at_widths = "derivatives/widths"
            if not isinstance(raw, list):
                self.block("manifest_wrong_type", at_widths, expected="array")
            elif not 1 <= len(raw) <= MAX_WIDTHS:
                self.block("derivative_widths_invalid", at_widths, rule="count", minimum=1, maximum=MAX_WIDTHS)
            elif not all(type(width) is int and 16 <= width <= 8192 for width in raw):
                self.block("derivative_widths_invalid", at_widths, rule="integer_range", minimum=16, maximum=8192)
            elif any(later <= earlier for earlier, later in zip(raw, raw[1:])):
                # Strictly ascending also means unique; the last width is the primary.
                self.block("derivative_widths_invalid", at_widths, rule="ascending_unique")
            else:
                widths = tuple(raw)
        return {"widths": widths, "quality": self.field(section, "quality", at, self.integer, 1, 100)}

    def signatures(self, value) -> tuple:
        entries = self.array(value, "signatures", 1, MAX_SIGNATURES)
        found, ids, files = [], set(), set()
        for index, raw in enumerate(entries or ()):
            at = _join("signatures", index)
            entry = self.obj(raw, at, _SIGNATURE_KEYS, required=("id", "file", "sha256", "tone", "useOn"))
            if entry is None:
                continue
            signature = Signature(
                id=self.field(entry, "id", at, self.ident),
                file=self.field(entry, "file", at, self.file_name, (".webp", ".png")),
                sha256=self.field(entry, "sha256", at, self.sha256),
                tone=self.field(entry, "tone", at, self.ident),
                use_on=self.field(entry, "useOn", at, self.choice, SIGNATURE_USES),
                vector_file=self.field(entry, "vectorFile", at, self.file_name, (".svg",)),
                vector_sha256=self.field(entry, "vectorSha256", at, self.sha256),
                color_profile_sha256=self.field(entry, "colorProfileSha256", at, self.sha256),
            )
            if signature.file is not None and self.artist_id is not None:
                self.joined([f"artists/{self.artist_id}/{signature.file}"], _join(at, "file"), "artist_id")
            # A vector is named together with its hash, or not at all.
            for present, absent in (("vectorFile", "vectorSha256"), ("vectorSha256", "vectorFile")):
                if entry.get(present) is not None and entry.get(absent) is None:
                    self.block("manifest_missing_field", _join(at, absent))
            if signature.id is not None:
                if signature.id in ids:
                    self.block("signature_id_duplicate", _join(at, "id"))
                ids.add(signature.id)
            # Signature files share one public folder, on file systems that may ignore case.
            for key, name in (("file", signature.file), ("vectorFile", signature.vector_file)):
                if name is not None:
                    if name.lower() in files:
                        self.block("signature_file_duplicate", _join(at, key))
                    files.add(name.lower())
            found.append(signature)
        return tuple(found)

    def effects(self, value) -> dict:
        effects = dict(DEFAULT_EFFECTS)
        holo = self.obj(value, "holo", ("effects",)) if value is not None else None
        raw = self.field(holo, "effects", "holo", self.obj, tuple(DEFAULT_EFFECTS)) if holo else None
        for name in DEFAULT_EFFECTS if raw else ():
            given = self.field(raw, name, "holo/effects", self.integer, 0, EFFECT_MAXIMUM[name])
            if given is not None:
                effects[name] = given
        return effects

    def source_references(self, value) -> tuple:
        entries = self.array(value, "sourceReferences", 0, MAX_REFERENCES)
        found, seen = [], set()
        for index, raw in enumerate(entries or ()):
            at = _join("sourceReferences", index)
            entry = self.obj(raw, at, _REFERENCE_KEYS, required=_REFERENCE_KEYS)
            if entry is None:
                continue
            reference = SourceReference(
                sha256=self.field(entry, "sha256", at, self.sha256),
                role=self.field(entry, "role", at, self.choice, REFERENCE_ROLES),
            )
            if reference.sha256 is not None:
                if reference.sha256 in seen:
                    self.block("source_reference_duplicate", _join(at, "sha256"))
                seen.add(reference.sha256)
            found.append(reference)
        return tuple(found)

    def symbolism(self, value, at: str):
        """A reference to a page of a document, or None. The document's text is never in the manifest."""
        entry = self.obj(value, at, _SYMBOLISM_KEYS, required=_SYMBOLISM_KEYS)
        if entry is None:
            return None
        document = self.field(entry, "documentSha256", at, self.sha256)
        page = self.field(entry, "page", at, self.integer, 1, MAX_PAGE)
        if document is None or page is None:
            return None
        return Symbolism(document, page)

    def glow(self, value, at: str, faces):
        """Returns (points, review, reviewed): ``reviewed`` is True only for an approved, evidenced
        review that covers every face of this artwork."""
        section = self.obj(value, at, _GLOW_KEYS) if value is not None else None
        if section is None:
            return (), None, False
        review, reviewed = None, False
        at_review = _join(at, "review")
        raw_review = self.field(section, "review", at, self.obj, _REVIEW_KEYS, ("state",))
        if raw_review is not None:
            state = self.field(raw_review, "state", at_review, self.choice, APPROVAL_STATES, "status_invalid_state")
            evidence = self.field(raw_review, "evidence", at_review, self.string)
            faces_reviewed = self.field(raw_review, "facesReviewed", at_review, self.integer, 1, MAX_FACES)
            if state in EVIDENCED_STATES and evidence is None:
                self.block("status_without_evidence", at_review)
            if evidence is not None:
                self.evidence_recorded = True
            review = {"state": state, "evidence": evidence, "facesReviewed": faces_reviewed}
            reviewed = state == "approved" and evidence is not None and faces is not None and faces_reviewed == faces

        at_points = _join(at, "points")
        raw_points = section.get("points")
        if raw_points is None:
            raw_points = []
        if not isinstance(raw_points, list):
            self.block("manifest_wrong_type", at_points, expected="array")
            return (), review, reviewed
        if len(raw_points) > MAX_GLOW_POINTS:
            self.block("glow_too_many_points", at_points, maximum=MAX_GLOW_POINTS, count=len(raw_points))
            return (), review, reviewed
        if raw_points and not reviewed:
            self.block("glow_points_without_review", at_points)
        points = []
        for index, raw in enumerate(raw_points):
            at_point = _join(at_points, index)
            point = self.obj(raw, at_point, _POINT_KEYS, required=_POINT_KEYS)
            if point is None:
                continue
            color = point.get("color")
            if color is not None and not (isinstance(color, str) and _COLOR.fullmatch(color)):
                self.block("glow_point_invalid", _join(at_point, "color"))
            points.append({
                "x": self.field(point, "x", at_point, self.number, 0, 1, "glow_point_invalid"),
                "y": self.field(point, "y", at_point, self.number, 0, 1, "glow_point_invalid"),
                "color": color,
                "radius": self.field(point, "radius", at_point, self.number, 0.005, 0.25, "glow_point_invalid"),
            })
        return tuple(points), review, reviewed

    def prior_derivatives(self, value, at: str, widths, seen_files: set, seen_hashes: set) -> tuple:
        entries = self.array(value, at, 0, MAX_WIDTHS) if value is not None else None
        found, seen_widths = [], set()
        for index, raw in enumerate(entries or ()):
            at_entry = _join(at, index)
            entry = self.obj(raw, at_entry, _PRIOR_KEYS, required=_PRIOR_KEYS)
            if entry is None:
                continue
            prior = PriorDerivative(
                width=self.field(entry, "width", at_entry, self.integer, 16, 8192),
                file=self.field(entry, "file", at_entry, self.file_name, (".webp",)),
                sha256=self.field(entry, "sha256", at_entry, self.sha256),
                bytes=self.field(entry, "bytes", at_entry, self.integer, 1, SAFE_INTEGER),
            )
            if prior.width is not None:
                if widths is not None and prior.width not in widths:
                    self.block("prior_derivative_width_unknown", _join(at_entry, "width"))
                if prior.width in seen_widths:
                    self.block("prior_derivative_width_duplicate", _join(at_entry, "width"))
                seen_widths.add(prior.width)
            # Across the whole manifest: one file, one image. Nothing is de-duplicated silently.
            if prior.file is not None:
                if prior.file.lower() in seen_files:
                    self.block("prior_derivative_file_duplicate", _join(at_entry, "file"))
                seen_files.add(prior.file.lower())
            if prior.sha256 is not None:
                if prior.sha256 in seen_hashes:
                    self.block("prior_derivative_hash_duplicate", _join(at_entry, "sha256"))
                seen_hashes.add(prior.sha256)
            found.append(prior)
        return tuple(found)

    def artwork(self, raw, at: str, kind, widths, collection_status: dict, seen: dict):
        entry = self.obj(raw, at, _ARTWORK_KEYS, required=("id", "title", "approvedVersion", "alt", "master"))
        if entry is None:
            return None

        artwork_id = self.field(entry, "id", at, self.ident)
        if artwork_id is not None:
            if artwork_id in seen["ids"]:
                self.block("artwork_id_duplicate", _join(at, "id"))
            seen["ids"].add(artwork_id)
            if self.collection_id is not None:
                self.joined((f"gallery/{self.collection_id}/{artwork_id}-{width}.webp" for width in widths or ()),
                            _join(at, "id"), "collection_id_and_width")

        # The sign comes from the manifest and nowhere else: there is no date or birthday fallback.
        sign = None
        if kind == "zodiac-12":
            if entry.get("sign") is None:
                self.block("manifest_missing_field", _join(at, "sign"))
            elif entry["sign"] not in SIGNS:
                self.block("sign_invalid", _join(at, "sign"))
            else:
                sign = entry["sign"]
                if sign in seen["signs"]:
                    self.block("sign_duplicate", _join(at, "sign"))
                seen["signs"].add(sign)
        elif kind == "open" and "sign" in entry:
            self.block("sign_not_allowed", _join(at, "sign"))

        title = self.field(entry, "title", at, self.public_text)
        card_label = self.field(entry, "cardLabel", at, self.public_text)
        label_fits = card_label is not None and utf16_units(card_label) <= CARD_TEXT_UNITS
        if entry.get("cardLabel") is not None:
            self.log.warn("card_label_needs_approval", _join(at, "cardLabel"))
            if card_label is not None and not label_fits:
                self.block("card_label_exceeds_renderer_limit", _join(at, "cardLabel"), maximum=CARD_TEXT_UNITS)
        if title is not None and utf16_units(title) > CARD_TEXT_UNITS and not label_fits:
            # The renderer would cut the title without saying so; a short label must be supplied.
            self.block("title_exceeds_renderer_limit", _join(at, "title"), maximum=CARD_TEXT_UNITS)

        faces = 1 if entry.get("faces") is None else self.integer(entry["faces"], _join(at, "faces"), 1, MAX_FACES)
        if entry.get("faces") is None:
            self.faces_omitted += 1         # the default stands, and is said once for the manifest

        master_sha256, master_bytes = None, None
        master = self.field(entry, "master", at, self.obj, _MASTER_KEYS, ("sha256",))
        if master is not None:
            at_master = _join(at, "master")
            master_sha256 = self.field(master, "sha256", at_master, self.sha256)
            master_bytes = self.field(master, "bytes", at_master, self.integer, 1, SAFE_INTEGER)
            if master_sha256 is not None:
                if master_sha256 in seen["masters"]:
                    self.block("master_hash_duplicate", _join(at_master, "sha256"))
                seen["masters"].add(master_sha256)

        glow_points, glow_review, reviewed = self.glow(entry.get("glow"), _join(at, "glow"), faces)
        if faces is not None and faces > 1 and not reviewed:
            self.log.warn("multi_face_review_required", _join(at, "faces"), faces=faces)

        symbolism = self.field(entry, "symbolism", at, self.symbolism)
        if entry.get("symbolism") is None:
            self.log.info("symbolism_not_supplied", _join(at, "symbolism"))

        status = dict(collection_status)
        if entry.get("status") is not None:
            status.update(self.status_block(entry["status"], _join(at, "status")))

        return Artwork(
            id=artwork_id, sign=sign, title=title, card_label=card_label,
            approved_version=self.field(entry, "approvedVersion", at, self.public_text),
            alt=self.field(entry, "alt", at, self.public_text),
            faces=faces, master_sha256=master_sha256, master_bytes=master_bytes,
            prior_derivatives=self.prior_derivatives(
                entry.get("priorDerivatives"), _join(at, "priorDerivatives"), widths,
                seen["prior_files"], seen["prior_hashes"]),
            glow_points=glow_points, glow_review=glow_review, symbolism=symbolism, status=status,
        )

    def artworks(self, value, kind, widths, collection_status: dict) -> tuple:
        if not isinstance(value, list):
            self.block("manifest_wrong_type", "artworks", expected="array")
            return ()
        expected = (12, 12) if kind == "zodiac-12" else (1, MAX_ARTWORKS)
        if not expected[0] <= len(value) <= expected[1]:
            self.block("artwork_count_invalid", "artworks", minimum=expected[0], maximum=expected[1], count=len(value))
        if len(value) > MAX_ARTWORKS:
            return ()
        seen = {"ids": set(), "signs": set(), "masters": set(), "prior_files": set(), "prior_hashes": set()}
        found = []
        for index, raw in enumerate(value):
            artwork = self.artwork(raw, _join("artworks", index), kind, widths, collection_status, seen)
            if artwork is not None:
                found.append(artwork)
        if self.faces_omitted:
            # One face is assumed where none is declared; a picture with more needs a person's review.
            self.log.warn("faces_not_declared", "artworks", count=self.faces_omitted)
        if kind == "zodiac-12":
            for sign in SIGNS:
                if sign not in seen["signs"]:
                    self.block("sign_missing", "artworks", sign=sign)
        return tuple(found)

    # -- the document -------------------------------------------------------------------------------

    def manifest(self, data, sha256: str):
        if not isinstance(data, dict):
            self.block("manifest_not_object", "")
            return None
        self.scan_tree(data)
        root = self.obj(data, "", _ROOT_KEYS, required=(
            "schema", "collection", "masters", "derivatives", "signatures", "selectedSignature", "artworks"))

        schema = root.get("schema")
        if schema is not None and schema != SCHEMA:
            self.block("manifest_schema_unsupported", "schema")

        collection = self.collection(root["collection"]) if root.get("collection") is not None else {}
        masters = self.masters(root["masters"]) if root.get("masters") is not None else {}
        derivatives = self.derivatives(root["derivatives"]) if root.get("derivatives") is not None else {}
        signatures = self.signatures(root["signatures"]) if root.get("signatures") is not None else ()

        selected = None
        selected_id = self.field(root, "selectedSignature", "", self.ident)
        if selected_id is not None:
            selected = next((entry for entry in signatures if entry.id == selected_id), None)
            if selected is None:
                self.block("selected_signature_unknown", "selectedSignature")

        effects = self.effects(root.get("holo"))

        # Missing status fields are "unknown": the absence of a statement, not a guess.
        status = {name: Status("unknown", None) for name in STATUS_FIELDS}
        if root.get("status") is not None:
            status.update(self.status_block(root["status"], "status"))

        artworks = ()
        if root.get("artworks") is not None:
            artworks = self.artworks(root["artworks"], collection.get("kind"), derivatives.get("widths"), status)

        references = ()
        if root.get("sourceReferences") is not None:
            references = self.source_references(root["sourceReferences"])
        masters_declared = {artwork.master_sha256 for artwork in artworks}
        for index, reference in enumerate(references):
            # One file cannot be both a master to publish and a reference never to publish.
            if reference.sha256 is not None and reference.sha256 in masters_declared:
                self.block("source_reference_is_master", _join(_join("sourceReferences", index), "sha256"))

        cover = collection.get("cover_artwork_id")
        if cover is not None and all(artwork.id != cover for artwork in artworks):
            self.block("cover_artwork_unknown", "collection/coverArtworkId")

        if self.evidence_recorded:
            # Said once: an evidence reference points at a record held elsewhere, which the tool cannot see.
            self.log.info("approval_reference_not_verified", "manifest")

        if self.blocks:
            return None
        return Manifest(
            schema=SCHEMA, sha256=sha256, signatures=signatures, selected_signature=selected, effects=effects,
            status=status, source_references=references, artworks=artworks,
            **collection, **masters, **derivatives)


def validate_manifest_data(data, log: IssueLog, *, sha256: str = "") -> Manifest | None:
    """Validate an already-parsed manifest object. None when anything blocking was logged."""
    return _Validator(log).manifest(data, sha256)


def _read_limited(path) -> bytes | None:
    """Up to MAX_BYTES + 1 bytes of a regular file; None when it cannot be read as one."""
    # Non-blocking open, so a FIFO or device named by mistake is refused instead of read forever.
    flags = os.O_RDONLY | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0)
    try:
        descriptor = os.open(path, flags)
    except OSError:
        return None
    try:
        if not stat.S_ISREG(os.fstat(descriptor).st_mode):
            return None
        chunks, remaining = [], MAX_BYTES + 1
        while remaining > 0:
            chunk = os.read(descriptor, min(remaining, 1 << 20))
            if not chunk:
                break
            chunks.append(chunk)
            remaining -= len(chunk)
        return b"".join(chunks)
    except OSError:
        return None
    finally:
        os.close(descriptor)


def load_manifest(path, log: IssueLog) -> Manifest | None:
    """Read, parse and validate a manifest file. None when anything blocking was logged."""
    raw = _read_limited(path)
    if raw is None:
        log.block("manifest_unreadable", "manifest")
        return None
    if len(raw) > MAX_BYTES:
        log.block("manifest_too_large", "manifest", maximum=MAX_BYTES)
        return None
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        log.block("manifest_not_utf8", "manifest")
        return None
    if _nesting_depth(text) > MAX_DEPTH:
        log.block("manifest_too_deep", "manifest", limit=MAX_DEPTH)
        return None
    try:
        data = json.loads(text, object_pairs_hook=_object_from_pairs, parse_constant=_refuse_constant)
    except _NonFiniteNumber:
        log.block("manifest_invalid_number", "manifest")
        return None
    except json.JSONDecodeError as error:
        log.block("manifest_invalid_json", "manifest", line=error.lineno, column=error.colno)
        return None
    except (ValueError, RecursionError):
        # ValueError: a number too long to convert. RecursionError: the depth check should prevent it.
        log.block("manifest_invalid_json", "manifest")
        return None
    return validate_manifest_data(data, log, sha256=hashlib.sha256(raw).hexdigest())
