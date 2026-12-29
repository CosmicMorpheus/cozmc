"""The two runs: ``run_inspect`` (read-only) and ``run_prepare`` (writes one new output folder).

Both make the same checks in the same order (spec section 7), hold everything they would write in
memory and run the privacy scan on it there: a finding is a blocking issue like any other, so nothing
that was built is written. ``run_inspect`` stops there. ``run_prepare`` first makes the output folder
and its STARTED record, then evaluates, writes, hashes and scans the written folder as a second check,
and last of all replaces the record.

Nothing here prints. Issues and records carry ids the manifest loader has checked, fixed words,
numbers and hashes. The name of a source member is never written, not even a harmless-looking one (a
file name can be a person's name): a member is known by its index and a digest of its name. A kit file
name or a name from the command line is shown only when ``_printable`` passes it.
"""
from __future__ import annotations

import datetime
import hashlib
import os
import platform
import re
import stat
import time
from dataclasses import dataclass, field

import PIL
from PIL import features

from . import TOOL_NAME, __version__, archive, images, privacy, project, studio
from .codes import IssueLog, PrepError, digest, safe_label
from .manifest import load_manifest, utf16_units as manifest_units
from .output import RUN_RESULT_FILE, OutputFolder, json_bytes, resolve_new_output, run_result, sha256_hex

RECORD_SCHEMA = "cozmc-preparation/1"
ISSUES_SCHEMA = "cozmc-issues/1"
SOURCE_HASHES_SCHEMA = "cozmc-source-hashes/1"

STARTED = "STARTED"
PREPARED = "PREPARED_FOR_REVIEW"
INCOMPLETE = "INCOMPLETE_MASTERS_NOT_VERIFIED"
FAILED = "FAILED"
EXIT_CODES = {PREPARED: 0, INCOMPLETE: 3, FAILED: 1}

KIT_SCRIPTS = ("cozmc-card.js", "galaxy.js", "nebula.js")
DEFAULT_KIT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "kit")

# Thresholds for a prior derivative compared with its master (spec section 4).
MIN_PSNR = 28.0
MIN_EDGE_PSNR = 26.0
# A prior derivative passes the averages when it meets BOTH floors, or is at least as good, on BOTH
# measures, as the derivative this tool makes from the same master at the same width (no slack).
# Detailed 4096 px artwork at 480 px scores 27.4 to 28.6 dB at quality 82 whoever encodes it.
#
# Averages miss a small change, so it must also stay within this factor of the tool's own derivative
# in its worst small area (images.local_difference). Chosen on one collection, twelve real
# artworks at four widths: the 48 genuine images score 1.0 to 1.5, the same with one eye or forehead
# mark painted out 5.9 or more, weaker encodings up to 4.4. Not a universal figure; docs/SPEC.md, A9.
MAX_LOCAL_DIFFERENCE = 3.0
PRIMARY_SIZE_ADVICE = 500_000
MAX_CHECKSUM_LIST_BYTES = 2**20
MAX_RUN_LABEL = 120
# Words a run label may not use, whatever the sentence around them: the label is printed beside the
# status, and no line of a record may read as a claim this tool cannot make.
_RUN_LABEL_CLAIMS = re.compile(
    r"(?<![A-Za-z0-9])(?:minted|released|published|live|verified|ready|approved\s+for)(?![A-Za-z0-9])", re.IGNORECASE)
# A raw member name shorter than this is too ordinary to search the output for.
_MIN_CANARY = 6

_HEX64_TOKEN = re.compile(r"(?<![0-9A-Fa-f])[0-9A-Fa-f]{64}(?![0-9A-Fa-f])")
_CHUNK = 1 << 20


@dataclass(frozen=True)
class Inputs:
    """What a run was pointed at. Paths are used to read; they are never written to a record."""
    manifest: str
    source: str | None = None
    signatures: str | None = None
    prior_derivatives: str | None = None
    approval_checksums: str | None = None
    approval_checksums_in_source: str | None = None
    symbolism_guide: str | None = None
    studio_source: str | None = None
    kit: str | None = None
    limits: str | None = None
    allow_missing_masters: bool = False
    run_label: str | None = None


@dataclass
class Result:
    command: str                # 'inspect' | 'prepare'
    status: str                 # for inspect: the status prepare would record
    exit_code: int
    issues: list                # codes.Issue
    record: dict                # the run record (for inspect: what prepare would record, without times)
    internal_error: bool = False
    # Findings of the privacy scan made on the built files before any is written; None when no file
    # was built, so there was nothing to scan. Each finding is also a blocking issue in ``issues``.
    scan_before_writing: int | None = None


@dataclass
class _ArtworkState:
    artwork: object
    member: object = None               # the source member whose SHA-256 is this artwork's master hash
    info: object = None                 # images.ImageInfo of that member
    verified: bool = False              # hash matched, decoded, and as the manifest's ``masters`` expects
    origin: str | None = None           # project.GENERATED | project.COPIED
    images: dict = field(default_factory=dict)        # width -> WebP bytes
    variants: list = field(default_factory=list)      # project.Variant, ascending width
    art_opaque: bool | None = None
    priors: list = field(default_factory=list)        # prior derivatives looked at, for the records
    studio_upload_fits: bool | None = None


def _printable(value):
    """``value`` when it may be shown in a record or report, else None. Stricter than ``safe_label``:
    no line break at the end, and nothing that looks like a date, an address or a key."""
    if safe_label(value) is None or not value.isprintable() or privacy.screen_public_text(value):
        return None
    return value


def _utc_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _read_file(path: str, limit: int):
    """(bytes, None) for a regular file of at most ``limit`` bytes, else (None, reason). The last
    part of the path is never followed as a link, and a pipe or device is refused without waiting."""
    flags = os.O_RDONLY
    for name in ("O_NOFOLLOW", "O_NONBLOCK", "O_BINARY"):
        flags |= getattr(os, name, 0)
    try:
        descriptor = os.open(path, flags)
    except (FileNotFoundError, NotADirectoryError):
        return None, "missing"
    except (OSError, ValueError):
        return None, "unreadable"
    try:
        if not stat.S_ISREG(os.fstat(descriptor).st_mode):
            return None, "not_a_regular_file"
        chunks, total = [], 0
        while total <= limit:
            chunk = os.read(descriptor, min(_CHUNK, limit + 1 - total))
            if not chunk:
                return b"".join(chunks), None
            chunks.append(chunk)
            total += len(chunk)
        return None, "too_large"
    except OSError:
        return None, "unreadable"
    finally:
        os.close(descriptor)


def _hash_file(path: str):
    """(sha256, bytes) of a regular file read in chunks, or None. The content is never parsed."""
    flags = os.O_RDONLY
    for name in ("O_NOFOLLOW", "O_NONBLOCK", "O_BINARY"):
        flags |= getattr(os, name, 0)
    try:
        descriptor = os.open(path, flags)
    except (OSError, ValueError):
        return None
    try:
        if not stat.S_ISREG(os.fstat(descriptor).st_mode):
            return None
        hasher, size = hashlib.sha256(), 0
        while chunk := os.read(descriptor, _CHUNK):
            hasher.update(chunk)
            size += len(chunk)
        return hasher.hexdigest(), size
    except OSError:
        return None
    finally:
        os.close(descriptor)


def _containers(metadata: dict) -> dict:
    """The metadata containers that carry bytes: names and sizes, never contents."""
    return {name: size for name, size in metadata.items() if size}


def _bytes_after_image(data: bytes, media_type: str) -> int:
    """How many bytes follow the end of a decodable PNG (after its IEND chunk) or WebP (after the
    size its RIFF header states). ``images`` counts such bytes together with unknown chunks as
    ``other``; this tells the two apart for the one place that treats them differently."""
    if media_type == images.PNG:
        position = 8
        while position + 12 <= len(data):
            size = int.from_bytes(data[position:position + 4], "big")
            tag = data[position + 4:position + 8]
            position += 12 + size
            if tag == b"IEND":
                return max(0, len(data) - position)
        return 0
    if media_type == images.WEBP:
        return max(0, len(data) - (8 + int.from_bytes(data[4:8], "little")))
    return 0


def _copy_issue(log: IssueLog, issue, *, without=()) -> None:
    """Add an issue found by another module to the run's log, leaving out the named detail keys."""
    detail = {("detail_" + key if key in ("self", "code", "severity", "subject") else key): value
              for key, value in issue.detail.items() if key not in without}
    log.add(issue.code, issue.severity, issue.subject, **detail)


def _image_facts(info) -> dict:
    return {"mediaType": info.media_type, "width": info.width, "height": info.height, "mode": info.mode,
            "fullyOpaque": info.fully_opaque, "metadata": _containers(info.metadata)}


class _Run:
    """One evaluation of the inputs: every check, and the files a preparation would write."""

    def __init__(self, inputs: Inputs, limits: archive.Limits):
        self.inputs = inputs
        self.limits = limits
        self.log = IssueLog()
        self.manifest = None
        self.source = None                  # archive.SourceReport when --source was given
        self.source_usable = False          # given and ACCEPTED
        self.states: list[_ArtworkState] = []
        self.references: list[dict] = []
        self.approved_profiles: set = set()     # colour profiles the manifest approves, seen in a signature
        self.signatures: dict = {}          # signature id -> (project.SignatureFile, bytes, facts dict)
        self.kit: list[dict] = []
        self.approval = {"supplied": False, "origin": None, "sha256": None, "hashesListed": 0,
                         "mastersListed": 0, "notInManifest": 0}
        self.guide = {"supplied": False, "sha256": None, "bytes": None}
        self.studio_limits = studio.DOCUMENTED
        self.files: dict[str, bytes] = {}   # relative output path -> content, in writing order
        self.scan_findings: int | None = None       # of the scan before writing; None while it has not run
        # The run's time limit covers the image work too, counted from here.
        self.deadline = time.monotonic() + limits.max_seconds
        self.out_of_time = False

    # -- the checks, in the spec's order -------------------------------------------------------------

    def evaluate(self) -> None:
        found = IssueLog()
        self.manifest = load_manifest(self.inputs.manifest, found)
        for issue in found.issues:
            # Copy that needs approval is raised once for the whole run (note_gallery_choices), with
            # everything it covers; the loader's own mention of the description is not repeated.
            if not (issue.code == "copy_needs_approval" and self.manifest is not None):
                _copy_issue(self.log, issue)
        self.inventory_source()
        if self.manifest is None:
            return
        self.states = [_ArtworkState(artwork) for artwork in self.manifest.artworks]
        self.note_gallery_choices()
        self.map_source_images()
        self.check_approval_checksums()
        self.check_symbolism_guide()
        self.check_signatures()
        self.make_derivatives()
        self.note_fixed_effects()
        self.check_studio_limits()
        self.check_kit()
        if not self.log.blocking():
            self.build_files()
            self.scan_built_files()

    def time_left(self) -> bool:
        """False once the run has used its time (``max_seconds`` from its start). Asked before every
        image decode and every derivative; the first refusal is one blocking issue, and no image
        work is started after it."""
        if not self.out_of_time and time.monotonic() > self.deadline:
            self.out_of_time = True
            self.log.block("limit_seconds", "run", limit=self.limits.max_seconds)
        return not self.out_of_time

    def inventory_source(self) -> None:
        if self.inputs.source is None:
            return
        found = IssueLog()
        self.source = archive.inspect_source(self.inputs.source, self.limits, found)
        self.source_usable = self.source.verdict == "ACCEPTED"
        for issue in found.issues:
            # The inventory adds a member's name to an issue when the name looks harmless. It is left out here.
            _copy_issue(self.log, issue, without=("safe_name",))

    def note_gallery_choices(self) -> None:
        if project.gallery_description(self.manifest)[1]:
            self.log.warn("gallery_description_missing", "collection/description")
        if self.manifest.gallery_order is None:
            self.log.warn("gallery_order_not_chosen", "collection/galleryOrder")
        copy = project.copy_needing_approval(self.manifest)
        if copy is not None:
            self.log.warn("copy_needs_approval", "manifest", **copy)

    def _member_issue(self, severity: str, code: str, member) -> None:
        self.log.add(code, severity, f"member_{member.index}", index=member.index, name_digest=member.name_digest)

    def _read_member(self, member):
        try:
            return archive.read_member(self.inputs.source, self.source, member)
        except PrepError as error:
            self._member_issue("block", error.code, member)
            return None

    def map_source_images(self) -> None:
        """Step 3: every image member is matched to an artwork by the SHA-256 of its bytes, and the
        ones the manifest names are probed. Its name plays no part. An image the manifest does not
        name is told from its hash alone: it is refused without being read again or decoded."""
        manifest = self.manifest
        found = {}
        if self.source_usable:
            by_master = {state.artwork.master_sha256: state for state in self.states}
            listed = {reference.sha256 for reference in manifest.source_references}
            for member in self.source.members:
                if member.kind != "image":
                    continue        # listed and hashed by the inventory, otherwise ignored
                state = by_master.get(member.sha256)
                if state is None and member.sha256 not in listed:
                    self._member_issue("block", "source_image_not_in_manifest", member)
                    continue
                if not self.time_left():
                    break
                data = self._read_member(member)
                if data is None:
                    continue
                try:
                    info = images.probe(data, max_pixels=self.limits.max_pixels)
                except PrepError as error:
                    info = None
                    self._member_issue("block", error.code, member)
                del data
                if state is not None:
                    state.member = member
                    state.info = info
                    if info is not None:
                        self._check_master(state)
                else:
                    found[member.sha256] = (member, info)
        for index, reference in enumerate(manifest.source_references):
            member, info = found.get(reference.sha256, (None, None))
            entry = {"sha256": reference.sha256, "role": reference.role, "present": member is not None,
                     "bytes": None if member is None else member.size, "published": False}
            if info is not None:
                entry.update(_image_facts(info))
            self.references.append(entry)
            # With a rejected source, or one not looked through to the end, nothing can be said
            # about what it held.
            if member is None and (self.source is None or self.source_usable) and not self.out_of_time:
                self.log.warn("source_reference_missing", f"sourceReferences/{index}")

    def _check_master(self, state: _ArtworkState) -> None:
        manifest, info, artwork = self.manifest, state.info, state.artwork
        differs = []
        if info.media_type != manifest.master_media_type:
            differs.append("mediaType")
        if info.width != manifest.master_width:
            differs.append("width")
        if info.height != manifest.master_height:
            differs.append("height")
        if manifest.master_alpha != "any" and info.fully_opaque != (manifest.master_alpha == "opaque"):
            differs.append("alpha")
        if artwork.master_bytes is not None and artwork.master_bytes != state.member.size:
            differs.append("bytes")
        subject = f"artworks/{artwork.id}"
        if differs:
            self.log.block("master_expectation_mismatch", subject, fields=differs)
        else:
            state.verified = True
        if not images.bare(info):
            self.log.info("master_carries_metadata", subject, containers=_containers(info.metadata))

    def check_approval_checksums(self) -> None:
        """Step 4. The list is read as data: every 64-hex token on any line, nothing else."""
        inputs = self.inputs
        data = None
        if inputs.approval_checksums is not None:
            self.approval.update(supplied=True, origin="file")
            data, reason = _read_file(inputs.approval_checksums, MAX_CHECKSUM_LIST_BYTES)
            if data is None:
                self.log.block("approval_checksums_unreadable", "approval-checksums", reason=reason)
                return
        elif inputs.approval_checksums_in_source is not None:
            self.approval.update(supplied=True, origin="source_member")
            members = self.source.members if self.source_usable else []
            matches = [member for member in members if member.name == inputs.approval_checksums_in_source]
            if len(matches) != 1:
                # The name given is shown only when it is plainly harmless.
                self.log.block("approval_checksums_member_not_found", "approval-checksums",
                               name=_printable(inputs.approval_checksums_in_source),
                               source_accepted=self.source_usable)
                return
            self.log.info("approval_checksums_from_same_archive", "approval-checksums")
            if matches[0].size > MAX_CHECKSUM_LIST_BYTES:
                self.log.block("approval_checksums_unreadable", "approval-checksums", reason="too_large")
                return
            data = self._read_member(matches[0])
            if data is None:
                return
        else:
            self.log.warn("approval_checksums_not_supplied", "approval-checksums")
            return
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            self.log.block("approval_checksums_unreadable", "approval-checksums", reason="not_utf8")
            return
        hashes = {token.lower() for token in _HEX64_TOKEN.findall(text)}
        masters = {state.artwork.master_sha256 for state in self.states}
        known = masters | {reference.sha256 for reference in self.manifest.source_references}
        self.approval.update(sha256=sha256_hex(data), hashesListed=len(hashes),
                             mastersListed=len(hashes & masters), notInManifest=len(hashes - known))
        for state in self.states:
            if state.artwork.master_sha256 not in hashes:
                self.log.block("approval_checksum_missing", f"artworks/{state.artwork.id}")
        if hashes - known:
            self.log.warn("approval_checksum_not_in_manifest", "approval-checksums", count=len(hashes - known))

    def check_symbolism_guide(self) -> None:
        """Amendment A2: the guide is hashed, never parsed, and must be the document each artwork names."""
        referring = [state.artwork for state in self.states if state.artwork.symbolism is not None]
        if self.inputs.symbolism_guide is None:
            if referring:
                self.log.info("symbolism_document_not_supplied", "symbolism-guide", artworks=len(referring))
            return
        self.guide["supplied"] = True
        hashed = _hash_file(self.inputs.symbolism_guide)
        if hashed is None:
            self.log.block("symbolism_document_unreadable", "symbolism-guide")
            return
        self.guide.update(sha256=hashed[0], bytes=hashed[1])
        for artwork in referring:
            if artwork.symbolism.document_sha256 != hashed[0]:
                self.log.block("symbolism_document_hash_mismatch", f"artworks/{artwork.id}/symbolism")

    def check_signatures(self) -> None:
        """Step 5. Signature files are checked and later copied as they are; nothing is stripped."""
        for signature in self.manifest.signatures:
            if not self.time_left():
                break
            subject = f"signatures/{signature.id}"
            facts = {"id": signature.id, "file": signature.file, "sha256": signature.sha256,
                     "selected": signature is self.manifest.selected_signature, "verified": False}
            data = self._signature_bytes(signature.file, signature.sha256, subject, "raster")
            if data is not None:
                checked = self._check_signature(signature, data, subject)
                if checked is not None:
                    facts.update(verified=True, bytes=len(data), **_image_facts(checked[1]))
                    self.signatures[signature.id] = (checked[0], data, facts)
            if signature.vector_file is not None:
                vector = self._signature_bytes(signature.vector_file, signature.vector_sha256, subject, "vector")
                is_svg = vector is not None and images.sniff_media_type(vector) == images.SVG
                if vector is not None and not is_svg:
                    self.log.block("signature_vector_not_svg", subject)
                # The vector is checked and recorded. It is not copied anywhere: nothing uses it.
                facts["vector"] = {"file": signature.vector_file, "sha256": signature.vector_sha256,
                                   "verified": is_svg, "published": False}
            self.signatures.setdefault(signature.id, (None, None, facts))

    def _signature_bytes(self, file: str, sha256: str, subject: str, role: str):
        if self.inputs.signatures is None:
            self.log.block("signature_missing", subject, role=role, reason="signatures_not_supplied")
            return None
        data, reason = _read_file(os.path.join(self.inputs.signatures, file), self.limits.max_member_bytes)
        if data is None:
            self.log.block("signature_missing", subject, role=role, reason=reason)
            return None
        actual = sha256_hex(data)
        if actual != sha256:
            self.log.block("signature_hash_mismatch", subject, role=role, actual_sha256=actual)
            return None
        return data

    def _check_signature(self, signature, data: bytes, subject: str):
        media_type = images.sniff_media_type(data)
        if media_type not in (images.PNG, images.WEBP):
            self.log.block("signature_not_raster", subject, reason="not_png_or_webp")
            return None
        if not signature.file.endswith("." + media_type.split("/")[1]):
            # The catalog states the type by the file's extension; the bytes must agree.
            self.log.block("signature_type_mismatch", subject)
            return None
        try:
            info = images.probe(data, max_pixels=self.limits.max_pixels)
        except PrepError as error:
            self.log.block("signature_not_raster", subject, reason=error.code)
            return None
        if info.fully_opaque:
            self.log.block("signature_opaque", subject)
            return None
        # The file is published byte for byte, so nothing may ride along with the picture. The one
        # exception is a colour profile the manifest approves by its exact hash. An approved mark is
        # never cleaned here: a cleaned copy is a different file, with its own hash and approval.
        trailing = _bytes_after_image(data, info.media_type)
        if trailing:
            self.log.block("signature_trailing_bytes", subject, bytes=trailing)
            return None
        try:
            hidden = images.bytes_after_pixels(data)
        except PrepError as error:
            self.log.block("signature_not_raster", subject, reason=error.code)
            return None
        if hidden:
            self.log.block("signature_bytes_after_picture_data", subject, bytes=hidden)
            return None
        carried = _containers(info.metadata)
        private = {name: size for name, size in carried.items() if name != "icc"}
        if private:
            self.log.block("signature_carries_private_metadata", subject, containers=private)
            return None
        extra = images.extra_parts(data, max_pixels=self.limits.max_pixels)
        if extra:
            self.log.block("signature_not_only_picture", subject, parts=extra)
            return None
        if "icc" in carried:
            profile = images.color_profile_sha256(data)
            if profile != signature.color_profile_sha256:
                self.log.block("signature_color_profile_not_approved", subject, bytes=carried["icc"],
                               actual_sha256=profile, declared=signature.color_profile_sha256 is not None)
                return None
            self.approved_profiles.add(profile)
            self.log.info("signature_carries_metadata", subject, containers={"icc": carried["icc"]})
        return project.SignatureFile(signature.id, signature.file, info.media_type, info.width, info.height,
                                     len(data), signature.sha256), info

    def make_derivatives(self) -> None:
        """Step 6. From a verified master, every width is generated. For a missing master, and only
        when that was allowed, verified prior derivatives are taken as they are."""
        if self.source is not None and not self.source_usable:
            return                  # a rejected source hands nothing on, so nothing can be said per master
        compared_without_files = 0
        for state in self.states:
            if not self.time_left():
                return              # nothing can be said about the artworks not reached
            if state.verified:
                compared_without_files += self._generate(state)
                images.forget_large()           # this master is done with
            elif state.member is None:
                self._take_prior_derivatives(state)
            # else: the master was found and already refused (decode or expectations).
        if self.out_of_time:
            return
        if compared_without_files:
            self.log.info("prior_derivatives_not_compared", "prior-derivatives", artworks=compared_without_files)
        copied = sum(len(state.variants) for state in self.states if state.origin == project.COPIED)
        if copied:
            # A copied file was checked by hash, size and what the file is made of. Whether it shows
            # the approved picture was not looked at, and cannot be without the master.
            self.log.warn("copied_derivative_picture_not_compared", "prior-derivatives", count=copied)

        seen = {}
        for state in self.states:
            if not state.variants:
                continue
            subject = f"artworks/{state.artwork.id}"
            for variant in state.variants:
                # The adapter traces an embedded image back to one artwork by its hash.
                if seen.setdefault(variant.sha256, state.artwork.id) != state.artwork.id:
                    self.log.block("derivative_hash_duplicate", subject, width=variant.width)
            if state.variants[-1].bytes > PRIMARY_SIZE_ADVICE:
                self.log.info("derivative_over_size_advice", subject, bytes=state.variants[-1].bytes,
                              advised=PRIMARY_SIZE_ADVICE)

    def _add_variant(self, state: _ArtworkState, width: int, data: bytes, info) -> None:
        state.images[width] = data
        state.variants.append(project.Variant(width, info.height, len(data), sha256_hex(data)))

    def _generate(self, state: _ArtworkState) -> int:
        """Make every width from the master. Returns 1 when prior derivatives were listed but could
        not be compared because their folder was not given."""
        artwork, subject = state.artwork, f"artworks/{state.artwork.id}"
        master = self._read_member(state.member)
        if master is None:
            return 0
        complete = True
        for width in self.manifest.widths:
            if not self.time_left():
                complete = False
                break
            try:
                data = images.make_derivative(master, width, quality=self.manifest.quality,
                                              max_pixels=self.limits.max_pixels)
                info = images.probe(data, max_pixels=self.limits.max_pixels, decode=False)
            except PrepError as error:
                self.log.block(error.code, subject, width=width)
                complete = False
                continue
            self._add_variant(state, width, data, info)
        if complete:
            state.origin = project.GENERATED
            state.art_opaque = state.info.fully_opaque
        else:
            state.images, state.variants = {}, []

        if not artwork.prior_derivatives or self.out_of_time:
            return 0
        if self.inputs.prior_derivatives is None:
            return 1
        # Supplied prior derivatives are not used: each is checked and compared with the master.
        for prior in artwork.prior_derivatives:
            if not self.time_left():
                break
            loaded = self._load_prior(state, prior)
            if loaded is None:
                continue
            try:
                result = images.consistency(master, loaded[0], max_pixels=self.limits.max_pixels)
            except PrepError as error:
                self.log.block("prior_derivative_unreadable", subject, width=prior.width, reason=error.code)
                continue
            measured = {"sizeMatch": result["sizeMatch"], "psnr": round(result["psnr"], 2),
                        "edgePsnr": round(result["edgePsnr"], 2)}
            # The yardstick is this tool's own derivative of the same master at the same width.
            fixed_ok = result["psnr"] >= MIN_PSNR and result["edgePsnr"] >= MIN_EDGE_PSNR
            relative_ok, local_ok, impossible = False, False, None
            own = state.images.get(prior.width)
            if own is None:
                impossible = "own_derivative_missing"
            else:
                try:
                    reference = images.consistency(master, own, max_pixels=self.limits.max_pixels)
                    local = images.local_difference(master, loaded[0], own, max_pixels=self.limits.max_pixels)
                except PrepError as error:
                    impossible = error.code  # nothing to measure against: the prior derivative is refused
                else:
                    measured["ownPsnr"] = round(reference["psnr"], 2)
                    measured["ownEdgePsnr"] = round(reference["edgePsnr"], 2)
                    measured["localDifference"] = round(local, 2)
                    relative_ok = (result["psnr"] >= reference["psnr"]
                                   and result["edgePsnr"] >= reference["edgePsnr"])
                    local_ok = local <= MAX_LOCAL_DIFFERENCE
            state.priors.append({"width": prior.width, "sha256": prior.sha256, "bytes": prior.bytes,
                                 "use": "compared", **measured})
            if impossible is not None and result["sizeMatch"]:
                self.log.block("prior_derivative_not_comparable", subject, width=prior.width, reason=impossible,
                               **measured)
            elif not (result["sizeMatch"] and (fixed_ok or relative_ok)) or "localDifference" not in measured:
                self.log.block("derivative_inconsistent_with_master", subject, width=prior.width, **measured)
            elif not local_ok:
                # Right overall, much worse somewhere: a small part was changed, or the picture was
                # saved at a clearly lower quality. The numbers cannot tell which, so a person looks.
                self.log.block("prior_derivative_differs_locally", subject, width=prior.width,
                               limit=MAX_LOCAL_DIFFERENCE, **measured)
            elif not fixed_ok:
                # Below a fixed floor and let through only by the comparison with the tool's own
                # derivative: a person looks at it, and the run says so every time.
                self.log.warn("prior_derivative_passed_relative_floor", subject, width=prior.width,
                              **{name: value for name, value in measured.items() if name != "sizeMatch"})
        return 0

    def _load_prior(self, state: _ArtworkState, prior):
        """(bytes, ImageInfo) of a prior derivative that is the file the manifest describes: same
        SHA-256, a decodable WebP of the declared width. Otherwise a blocking issue and None."""
        subject = f"artworks/{state.artwork.id}"
        data, reason = _read_file(os.path.join(self.inputs.prior_derivatives, prior.file),
                                  self.limits.max_member_bytes)
        if data is None:
            self.log.block("prior_derivative_missing", subject, width=prior.width, reason=reason)
            return None
        actual = sha256_hex(data)
        if actual != prior.sha256 or len(data) != prior.bytes:
            self.log.block("prior_derivative_hash_mismatch", subject, width=prior.width, actual_sha256=actual)
            return None
        try:
            info = images.probe(data, max_pixels=self.limits.max_pixels)
        except PrepError as error:
            self.log.block("prior_derivative_unreadable", subject, width=prior.width, reason=error.code)
            return None
        if info.media_type != images.WEBP:
            self.log.block("prior_derivative_not_webp", subject, width=prior.width)
            return None
        if info.width != prior.width:
            self.log.block("prior_derivative_width_mismatch", subject, width=prior.width, actual=info.width)
            return None
        return data, info

    def _take_prior_derivatives(self, state: _ArtworkState) -> None:
        artwork, subject = state.artwork, f"artworks/{state.artwork.id}"
        if not self.inputs.allow_missing_masters:
            self.log.block("master_missing", subject)
            return
        by_width = {prior.width: prior for prior in artwork.prior_derivatives}
        if self.inputs.prior_derivatives is None:
            self.log.block("master_missing", subject, reason="prior_derivatives_not_supplied")
            return
        if any(width not in by_width for width in self.manifest.widths):
            self.log.block("master_missing", subject, reason="prior_derivatives_incomplete")
            return
        taken = []
        for width in self.manifest.widths:
            if not self.time_left():
                return
            loaded = self._load_prior(state, by_width[width])
            if loaded is not None and not images.bare(loaded[1]):
                self.log.block("prior_derivative_not_bare", subject, width=width,
                               containers=_containers(loaded[1].metadata))
                loaded = None
            if loaded is not None:
                taken.append((by_width[width], *loaded))
        if len(taken) != len(self.manifest.widths):
            self.log.block("master_missing", subject, reason="prior_derivatives_not_verified")
            return
        self.log.warn("master_missing", subject, reason="prior_derivatives_verified")
        for prior, data, info in taken:
            self._add_variant(state, prior.width, data, info)       # the bytes as supplied, unchanged
            state.priors.append({"width": prior.width, "sha256": prior.sha256, "bytes": prior.bytes, "use": "copied"})
        state.origin = project.COPIED
        state.art_opaque = taken[-1][2].fully_opaque

    def note_fixed_effects(self) -> None:
        """Step 7, and the glow points the fixed preset leaves out."""
        if any(state.art_opaque for state in self.states):
            self.log.info("opaque_background_nebula_hidden", "presets")
        for state in self.states:
            if state.artwork.glow_points:
                self.log.warn("glow_points_not_applied", f"artworks/{state.artwork.id}",
                              points=len(state.artwork.glow_points))

    def check_studio_limits(self) -> None:
        """Step 8: the Studio's limits, per master and per image a Studio preset would embed."""
        detected = studio.detect_limits(self.inputs.studio_source)
        if detected is None:
            self.log.warn("studio_limits_not_confirmed_from_source", "studio")
        else:
            self.studio_limits = detected
        limits = self.studio_limits
        embeds_webp = False
        for state in self.states:
            artwork, subject = state.artwork, f"artworks/{state.artwork.id}"
            size, basis = (state.member.size, "measured") if state.member is not None else (artwork.master_bytes, "declared")
            if size is not None:
                state.studio_upload_fits = studio.fits_upload(limits, size)
                if not state.studio_upload_fits:
                    self.log.warn("master_exceeds_studio_upload", subject, bytes=size, limit=limits.upload_bytes,
                                  basis=basis)
            if state.variants:
                primary = state.images[state.variants[-1].width]
                embeds_webp = True
                self._check_embed(primary, images.WEBP, subject, "art")
                if not studio.fits_pixels(limits, state.variants[-1].width, state.variants[-1].height):
                    self.log.block("studio_image_exceeds_pixel_limit", subject, image="art", limit=limits.max_pixels)
            if manifest_units(artwork.card_text()) > limits.text_maxlength:
                self.log.warn("card_text_exceeds_studio_field", subject, field="character",
                              limit=limits.text_maxlength)
        for field, text in (("collection", self.manifest.name), ("artist", self.manifest.artist_name)):
            if manifest_units(text) > limits.text_maxlength:
                self.log.warn("card_text_exceeds_studio_field", "collection", field=field,
                              limit=limits.text_maxlength)
        selected = self.signatures.get(self.manifest.selected_signature.id, (None, None, None))
        if selected[0] is not None:
            subject = f"signatures/{selected[0].id}"
            if selected[0].media_type not in limits.signature_types:
                self.log.block("signature_type_not_accepted_by_studio", subject)
            else:
                self._check_embed(selected[1], selected[0].media_type, subject, "signature")
                embeds_webp = embeds_webp or selected[0].media_type == images.WEBP
                if not studio.fits_pixels(limits, selected[0].width, selected[0].height):
                    self.log.block("studio_image_exceeds_pixel_limit", subject, image="signature",
                                   limit=limits.max_pixels)
        # A Studio preset is one JSON file holding both pictures as base64 text.
        if selected[0] is not None:
            for state in self.states:
                if state.variants:
                    embedded = sum(4 * -(-len(blob) // 3) for blob in (state.images[state.variants[-1].width], selected[1]))
                    if embedded + 4096 > limits.preset_bytes:
                        self.log.block("studio_preset_exceeds_file_limit", f"artworks/{state.artwork.id}",
                                       limit=limits.preset_bytes)
        if embeds_webp and not (limits.source == "detected" and limits.webp_confirmed):
            self.log.info("studio_webp_import_unverified", "studio")

    def _check_embed(self, data: bytes, media_type: str, subject: str, what: str) -> None:
        limits = self.studio_limits
        if not studio.fits_upload(limits, len(data)):
            self.log.block("studio_embed_exceeds_limit", subject, image=what, limit="upload_bytes")
        elif not studio.fits_embedded(limits, images.data_uri(data, media_type)):
            self.log.block("studio_embed_exceeds_limit", subject, image=what, limit="embedded_chars")

    def check_kit(self) -> None:
        """Step 9: the renderer files are hashed and recorded. They are not copied into the output."""
        root = DEFAULT_KIT if self.inputs.kit is None else self.inputs.kit
        cap = self.limits.max_member_bytes
        for name in KIT_SCRIPTS:
            data, reason = _read_file(os.path.join(root, name), cap)
            if data is None:
                self.log.block("kit_incomplete", f"kit/{name}", reason=reason)
            else:
                self.kit.append({"file": name, "bytes": len(data), "sha256": sha256_hex(data)})
        assets = os.path.join(root, "assets")
        try:
            names = sorted(os.listdir(assets))
        except OSError:
            names = []              # a kit without assets is recorded as it is
        for name in names:
            shown = _printable(name) or "item_" + digest(name)
            data, reason = _read_file(os.path.join(assets, name), cap)
            if data is None:
                self.log.block("kit_asset_unreadable", f"kit/assets/{shown}", reason=reason)
                continue
            self.kit.append({"file": f"assets/{shown}", "bytes": len(data), "sha256": sha256_hex(data)})
            if images.sniff_media_type(data) in (images.PNG, images.WEBP, images.JPEG):
                carried = _containers(images.scan_metadata(data))
                if carried:
                    self.log.info("kit_asset_carries_metadata", f"kit/assets/{shown}", containers=carried)

    # -- outputs -------------------------------------------------------------------------------------

    def issue_files(self) -> dict:
        """The two issue lists as they stand now: review/issues.json and review/ISSUES.md."""
        collection_id = None if self.manifest is None else self.manifest.collection_id
        return {
            "review/issues.json": json_bytes({"schema": ISSUES_SCHEMA, "issues": self.log.to_list()}),
            "review/ISSUES.md": project.render_issues_md(self.log.issues, collection_id).encode("utf-8"),
        }

    def scan_built_files(self) -> None:
        """Step 10, the privacy scan, made BEFORE anything is written: on every built file and on
        the issue lists as they stand (the run record and the hash list do not exist yet). Each
        finding is a blocking issue, so it is in the issue lists and the status is FAILED, and
        none of the built files is written: the same as for any other blocking issue."""
        findings = privacy.scan_files({**self.files, **self.issue_files()}, canaries=self.canaries(),
                                      approved_profiles=self.approved_profiles)
        self.scan_findings = len(findings)
        for finding in findings:
            # A finding names its file by a path that is safe to print, or by a digest of the path.
            self.log.block("privacy_scan_finding", finding["path"], kind=finding["kind"], pattern=finding["pattern"])
        if findings:
            self.files = {}

    def build_files(self) -> None:
        """Step 10, first half: every file but the issue lists and the records, built in memory."""
        manifest = self.manifest
        selected, selected_bytes, _ = self.signatures[manifest.selected_signature.id]
        variants = {state.artwork.id: state.variants for state in self.states}
        files = self.files

        files["public/catalog.json"] = json_bytes(project.build_catalog(manifest, variants, selected))
        for state in self.states:
            for variant in state.variants:
                src = project.gallery_src(manifest.collection_id, state.artwork.id, variant.width)
                files[project.public_file(src)] = state.images[variant.width]
        for signature in manifest.signatures:
            src = project.signature_src(manifest.artist_id, signature.file)
            files[project.public_file(src)] = self.signatures[signature.id][1]      # copied unchanged

        signature_uri = images.data_uri(selected_bytes, selected.media_type)
        preset_hashes = {}
        for state in self.states:
            artwork = state.artwork
            website = json_bytes(project.build_website_preset(manifest, artwork))
            # The Studio preset embeds exactly the bytes written under public/: a review image.
            art_uri = images.data_uri(state.images[manifest.widths[-1]], images.WEBP)
            studio_preset = json_bytes(project.build_studio_preset(manifest, artwork, art_uri, signature_uri))
            files[f"public/presets/{artwork.id}.json"] = website
            preset_hashes[artwork.id] = (sha256_hex(website), sha256_hex(studio_preset), studio_preset)
        for state in self.states:
            files[f"studio/presets/{state.artwork.id}.json"] = preset_hashes[state.artwork.id][2]

        additions = project.build_gallery_additions(manifest, variants)
        files[f"gallery-additions/{manifest.collection_id}.ts"] = project.render_gallery_ts(
            additions, manifest.collection_id).encode("utf-8")
        files[f"gallery-additions/{manifest.collection_id}.json"] = json_bytes(additions)

        files["review/source-hashes.json"] = json_bytes(self.source_hashes())
        for state in self.states:
            artwork = state.artwork
            verified = None
            if artwork.symbolism is not None and self.guide["sha256"] is not None:
                verified = artwork.symbolism.document_sha256 == self.guide["sha256"]
            files[f"review/provenance/{artwork.id}.json"] = json_bytes(project.build_provenance(
                manifest, artwork,
                master=self._master_facts(state),
                derivatives=[{"width": v.width, "height": v.height, "bytes": v.bytes, "sha256": v.sha256,
                              "origin": state.origin} for v in state.variants],
                prior_checks=[prior for prior in state.priors if prior["use"] == "compared"],
                signature=selected, kit=self.kit,
                website_preset_sha256=preset_hashes[artwork.id][0],
                studio_preset_sha256=preset_hashes[artwork.id][1],
                symbolism_verified=verified))
        files["review/status.json"] = json_bytes(project.build_status(manifest))

    def _master_facts(self, state: _ArtworkState) -> dict:
        info = state.info
        return {
            "verified": state.verified,
            "bytes": None if state.member is None else state.member.size,
            "width": None if info is None else info.width,
            "height": None if info is None else info.height,
            "mode": None if info is None else info.mode,
            "fullyOpaque": None if info is None else info.fully_opaque,
        }

    def source_hashes(self) -> dict:
        """review/source-hashes.json: what the inputs were, by hash and measurement."""
        artworks = []
        for state in self.states:
            artwork, info = state.artwork, state.info
            entry = {"id": artwork.id}
            if artwork.sign is not None:
                entry["sign"] = artwork.sign
            entry["declaredMasterSha256"] = artwork.master_sha256
            entry["declaredBytes"] = artwork.master_bytes
            entry.update(self._master_facts(state))
            entry["mediaType"] = None if info is None else info.media_type
            entry["metadata"] = None if info is None else _containers(info.metadata)
            entry["studioUploadFits"] = state.studio_upload_fits
            entry["derivativeOrigin"] = state.origin
            entry["priorDerivatives"] = state.priors
            artworks.append(entry)
        return {
            "schema": SOURCE_HASHES_SCHEMA,
            "manifestSha256": self.manifest.sha256,
            "source": self.public_source(),
            "artworks": artworks,
            "references": self.references,
            "signatures": [self.signatures[signature.id][2] for signature in self.manifest.signatures],
            "kit": self.kit,
            "approvalChecksums": self.approval,
            "symbolismGuide": self.guide,
            "studioLimits": self.public_studio_limits(),
        }

    def public_source(self):
        """The inventory's summary, rebuilt key by key and without any member name."""
        if self.source is None:
            return None
        summary = self.source.to_public()
        return {
            "kind": summary["kind"], "verdict": summary["verdict"], "sha256": summary["sha256"],
            "bytes": summary["bytes"], "memberCount": summary["memberCount"], "totalBytes": summary["totalBytes"],
            "members": [{"index": member["index"], "nameDigest": member["nameDigest"], "size": member["size"],
                         "sha256": member["sha256"], "kind": member["kind"]} for member in summary["members"]],
        }

    def public_studio_limits(self) -> dict:
        limits = self.studio_limits
        return {"uploadBytes": limits.upload_bytes, "embeddedChars": limits.embedded_chars,
                "maxPixels": limits.max_pixels, "presetBytes": limits.preset_bytes,
                "textMaxlength": limits.text_maxlength, "source": limits.source,
                "sourceSha256": limits.source_sha256, "webpConfirmed": limits.webp_confirmed,
                "note": limits.note}

    # -- summary -------------------------------------------------------------------------------------

    def status(self) -> str:
        if self.log.blocking():
            return FAILED
        if any(state.origin == project.COPIED for state in self.states):
            return INCOMPLETE
        return PREPARED

    def counts(self) -> dict:
        return {
            "artworks": len(self.states),
            "mastersVerified": sum(state.verified for state in self.states),
            "mastersMissing": sum(state.member is None for state in self.states),
            "derivativesGenerated": sum(len(s.variants) for s in self.states if s.origin == project.GENERATED),
            "derivativesReused": sum(len(s.variants) for s in self.states if s.origin == project.COPIED),
        }

    def canaries(self) -> list[str]:
        """Member names the output scan searches for, to make sure none got through. Only the names
        that are not plain text: a plain one (``README.md``) could equal ordinary output text."""
        if not self.source_usable:
            return []
        return [member.name for member in self.source.members
                if len(member.name) >= _MIN_CANARY and _printable(member.name) is None]


# ---------------------------------------------------------------------------------------------------
# Records

def _base_record(inputs: Inputs, status: str, started: str | None) -> dict:
    record = {
        "schema": RECORD_SCHEMA,
        "tool": {"name": TOOL_NAME, "version": __version__},
        "python": platform.python_version(),
        "pillow": PIL.__version__,
        "libwebp": features.version("webp"),
        "runLabel": inputs.run_label,
        "status": status,
    }
    if started is not None:
        record["startedAtUtc"] = started
    return record


def _full_record(run: _Run, status: str, started: str | None, finished: str | None, *,
                 scan_findings: list | None, output_hashes_sha256: str | None) -> dict:
    inputs = run.inputs
    record = _base_record(inputs, status, started)
    if finished is not None:
        record["finishedAtUtc"] = finished
    record["inputs"] = {
        "manifestSha256": None if run.manifest is None else run.manifest.sha256,
        "source": run.public_source(),
        "signaturesSupplied": inputs.signatures is not None,
        "priorDerivativesSupplied": inputs.prior_derivatives is not None,
        "approvalChecksumsSupplied": run.approval["supplied"],
        "symbolismGuideSupplied": inputs.symbolism_guide is not None,
        "allowMissingMasters": inputs.allow_missing_masters,
        "studioLimits": run.public_studio_limits(),
    }
    record["counts"] = run.counts()
    issues = run.log.issues
    findings = scan_findings or []
    record["issues"] = {
        # Each finding of the output scan is one more blocking issue (privacy_scan_finding).
        "block": sum(issue.severity == "block" for issue in issues) + len(findings),
        "warn": sum(issue.severity == "warn" for issue in issues),
        "info": sum(issue.severity == "info" for issue in issues),
    }
    blockers = project.release_blockers(run.manifest, issues)
    if findings:
        blockers.append({"kind": "issue", "severity": "block", "code": "privacy_scan_finding", "count": len(findings)})
    record["releaseBlockers"] = blockers
    if scan_findings is not None:
        record["privacyScan"] = {"findings": len(findings), "items": findings}
    if output_hashes_sha256 is not None:
        record["outputHashesSha256"] = output_hashes_sha256
    notes = list(project.NOTES)
    if status == INCOMPLETE:
        notes.append(project.NOTE_INCOMPLETE)
    if record["counts"]["derivativesReused"]:
        notes.append(project.NOTE_COPIED_NOT_EXAMINED)
    if status == FAILED:
        notes.append(project.NOTE_FAILED)
    record["notes"] = notes
    return record


# ---------------------------------------------------------------------------------------------------
# The two runs

def _check_inputs(inputs: Inputs) -> archive.Limits:
    """Refusals that come before any work: PrepError ``options_conflict``, ``run_label_unsafe`` or
    ``limits_invalid``. Returns the limits to use."""
    if inputs.approval_checksums is not None and inputs.approval_checksums_in_source is not None:
        raise PrepError("options_conflict")
    label = inputs.run_label
    if label is not None and (len(label) > MAX_RUN_LABEL or _printable(label) is None
                              or _RUN_LABEL_CLAIMS.search(label)):
        # The label is written into the record, so it has to be plain text with nothing private-looking
        # and no word that reads as a status this tool never gives.
        raise PrepError("run_label_unsafe")
    return archive.Limits() if inputs.limits is None else archive.Limits.from_json(inputs.limits)


def _refuse_output_inside_inputs(inputs: Inputs, root: str) -> None:
    """The output folder may not be made inside a folder the run reads: that would change the folder's
    own listing, and nothing may be written among the originals."""
    folders = [inputs.signatures, inputs.prior_derivatives, inputs.studio_source,
               DEFAULT_KIT if inputs.kit is None else inputs.kit]
    if inputs.source is not None and os.path.isdir(inputs.source):
        folders.append(inputs.source)
    for folder in folders:
        if folder is None:
            continue
        real = os.path.realpath(folder)
        if root == real or root.startswith(real.rstrip(os.sep) + os.sep):
            raise PrepError("output_inside_input")


def _debug() -> bool:
    return bool(os.environ.get("COZMC_PREP_DEBUG"))


def run_inspect(inputs: Inputs) -> Result:
    """Every check ``run_prepare`` would make, with nothing written anywhere: the privacy scan of the
    built files included, since that is made in memory. The one check it cannot make is the second
    scan, of the written output folder (which also covers the run record and the hash list)."""
    run = _Run(inputs, _check_inputs(inputs))
    try:
        run.evaluate()
    except Exception:
        if _debug():
            raise
        record = _base_record(inputs, FAILED, None)
        record["internalError"] = {"code": "internal_error"}
        return Result("inspect", FAILED, 1, run.log.issues, record, internal_error=True)
    status = run.status()
    record = _full_record(run, status, None, None, scan_findings=None, output_hashes_sha256=None)
    if run.scan_findings is not None:
        record["checksRun"] = ["privacy_scan_before_writing"]
    record["checksNotRun"] = ["privacy_scan_of_output"]
    return Result("inspect", status, 1 if status == FAILED else 0, run.log.issues, record,
                  scan_before_writing=run.scan_findings)


def run_prepare(inputs: Inputs, out, *, clock=_utc_now) -> Result:
    """Prepare one new output folder. Raises PrepError before anything is written when the inputs or
    the output path are refused (``output_exists``, ``output_parent_missing``, ``output_unsafe_path``,
    ``output_unwritable``, ``output_inside_input``, ``options_conflict``, ``run_label_unsafe``,
    ``limits_invalid``)."""
    limits = _check_inputs(inputs)
    _refuse_output_inside_inputs(inputs, resolve_new_output(out))
    folder = OutputFolder.create_exclusive(out)
    started = clock()
    folder.write_started(_base_record(inputs, STARTED, started))
    run = _Run(inputs, limits)
    try:
        run.evaluate()
        status = run.status()
        # Files exist only when nothing blocked, a finding of the scan before writing included: a
        # failed run keeps its issue lists and nothing else.
        for rel, data in run.files.items():
            folder.write(rel, data)
        issues = run.log.issues
        for rel, data in run.issue_files().items():
            folder.write(rel, data)
        # The second check: the folder as it now is on disk, the STARTED record included.
        findings = privacy.scan_output(folder.root, canaries=run.canaries(), approved_profiles=run.approved_profiles)
        if findings:
            status = FAILED
        # Its outcome goes into a file of its own BEFORE the hash list is made, so the list covers it
        # and the final record can be held against it. After this only the list and the record are
        # written: they hold the paths, codes, counts and hashes already scanned or made here.
        record = _full_record(run, status, started, clock(), scan_findings=findings, output_hashes_sha256=None)
        folder.write(RUN_RESULT_FILE, json_bytes(
            run_result(status, record["issues"], record["releaseBlockers"], findings)))
        record["outputHashesSha256"] = folder.write_hash_record()
        folder.finish(record)
    except Exception:
        # Whatever went wrong, the folder must not be left looking usable. No message or traceback
        # goes into the record: either could quote an input.
        record = _base_record(inputs, FAILED, started)
        record["finishedAtUtc"] = clock()
        record["internalError"] = {"code": "internal_error"}
        record["notes"] = [project.NOTES[0], project.NOTE_FAILED]
        folder.abandon(record)
        if _debug():
            raise
        return Result("prepare", FAILED, EXIT_CODES[FAILED], run.log.issues, record, internal_error=True)
    return Result("prepare", status, EXIT_CODES[status], issues, record, scan_before_writing=run.scan_findings)
