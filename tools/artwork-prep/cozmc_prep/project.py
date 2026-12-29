"""What the tool writes about a collection, as plain data: the public catalog, the presets, the gallery
additions, the status and provenance records and the issue list.

Every function here is pure: it reads a validated manifest and facts the pipeline has measured, and
returns a dict or a string. Each output is built key by key from named values; no input object is
ever copied or spread into an output, so a field the schema does not name cannot travel through.
"""
from __future__ import annotations

import json
from dataclasses import dataclass

from . import TOOL_NAME, __version__
from .manifest import STATUS_FIELDS

CATALOG_SCHEMA = "cozmc-public-catalog/1"
PRESET_FORMAT = "cozmc-galaxy-v1"
PROVENANCE_SCHEMA = "cozmc-provenance/1"
STATUS_SCHEMA = "cozmc-status/1"

GENERATED = "generated_from_master"
COPIED = "prior_derivative_copied"

NOTES = (
    "Prepared for review. Not approved for release.",
    "Mint status, asset IDs, edition sizes, royalties and prices are unknown unless the manifest carries evidence.",
    "Studio presets carry review images, not final mint media.",
    "Evidence references are recorded as given. The tool cannot verify them.",
    "A checksum list shows that files are unchanged since the list was written. It is not proof of approval.",
    "The preset seed is a visual seed only: not rarity, ownership or eligibility.",
)
NOTE_INCOMPLETE = ("Some or all masters were not supplied. Their web images are prior derivatives that match the "
                   "manifest hashes; they were not compared with the masters.")
NOTE_COPIED_NOT_EXAMINED = ("Copied web images were checked by hash, size and what their files are made of; whether "
                            "they show the approved artwork was not examined. Do not publish a run whose masters "
                            "were not verified.")
NOTE_FAILED = "This run failed. Nothing in this folder is to be used."


@dataclass(frozen=True)
class Variant:
    """One public web image of an artwork, as written under public/gallery/."""
    width: int
    height: int
    bytes: int
    sha256: str


@dataclass(frozen=True)
class SignatureFile:
    """One signature file as supplied and checked."""
    id: str
    file: str
    media_type: str
    width: int
    height: int
    bytes: int
    sha256: str


# ---------------------------------------------------------------------------------------------------
# Paths. Ids and file names were checked by the manifest loader; nothing else goes into a path.

def gallery_src(collection_id: str, artwork_id: str, width: int) -> str:
    return f"/gallery/{collection_id}/{artwork_id}-{width}.webp"


def signature_src(artist_id: str, file: str) -> str:
    return f"/artists/{artist_id}/{file}"


def public_file(src: str) -> str:
    """Where a same-origin address lives in the output folder."""
    return "public" + src


def _image(manifest, artwork, variants) -> dict:
    """The gallery image of an artwork: the widest variant, with the narrower ones as smaller copies."""
    primary = variants[-1]
    return {
        "src": gallery_src(manifest.collection_id, artwork.id, primary.width),
        "width": primary.width,
        "alt": artwork.alt,
        "smaller": [{"src": gallery_src(manifest.collection_id, artwork.id, variant.width), "width": variant.width}
                    for variant in variants[:-1]],
    }


# ---------------------------------------------------------------------------------------------------
# Public catalog (spec section 8)

def build_catalog(manifest, variants: dict, signature: SignatureFile) -> dict:
    """``variants`` maps each artwork id to its Variants in ascending width order."""
    artworks = []
    for artwork in manifest.artworks:
        entry = {"id": artwork.id}
        if artwork.sign is not None:
            entry["sign"] = artwork.sign
        entry["title"] = artwork.title
        if artwork.card_label is not None:
            entry["cardLabel"] = artwork.card_label
        entry["artist"] = manifest.artist_name
        entry["masterSha256"] = artwork.master_sha256
        entry["approvedVersion"] = artwork.approved_version
        entry["mintStatus"] = artwork.status["mintStatus"].state
        entry["faces"] = artwork.faces
        entry["image"] = _image(manifest, artwork, variants[artwork.id])
        entry["variants"] = [
            {"src": gallery_src(manifest.collection_id, artwork.id, variant.width), "width": variant.width,
             "height": variant.height, "bytes": variant.bytes, "sha256": variant.sha256}
            for variant in variants[artwork.id]]
        artworks.append(entry)
    return {
        "schema": CATALOG_SCHEMA,
        "schemaVersion": 1,
        "collection": {
            "id": manifest.collection_id, "name": manifest.name, "series": manifest.series,
            "version": manifest.version, "kind": manifest.kind,
            "artist": manifest.artist_name, "artistId": manifest.artist_id,
        },
        "signature": {
            "id": signature.id, "src": signature_src(manifest.artist_id, signature.file),
            "mediaType": signature.media_type, "width": signature.width, "height": signature.height,
            "bytes": signature.bytes, "sha256": signature.sha256,
        },
        "holo": {"format": PRESET_FORMAT, "effects": {
            "foil": manifest.effects["foil"], "stars": manifest.effects["stars"], "tilt": manifest.effects["tilt"]}},
        "artworks": artworks,
    }


# ---------------------------------------------------------------------------------------------------
# Presets (spec section 7)

def visual_seed(master_sha256: str) -> int:
    """A number that varies the card's look. It is not rarity, ownership or eligibility."""
    return int(master_sha256[:8], 16)


def _preset(manifest, artwork, art: str, signature: str) -> dict:
    return {
        "format": PRESET_FORMAT,
        "card": {
            "character": artwork.card_text(),
            "collection": manifest.name,
            "artist": manifest.artist_name,
            "art": art,
            "signature": signature,
            "foil": manifest.effects["foil"],
            "stars": manifest.effects["stars"],
            "tilt": manifest.effects["tilt"],
            # Fixed: the artwork backgrounds are opaque, and no glow placement is applied.
            "nebula": 0,
            "twinkle": 0,
            "energy": 0,
            "flow": 0,
            "pulse": 0,
            "seed": visual_seed(artwork.master_sha256),
            "paused": False,
            "points": [],
        },
    }


def build_website_preset(manifest, artwork) -> dict:
    """Same-origin addresses of the primary web image and the selected signature."""
    return _preset(manifest, artwork,
                   gallery_src(manifest.collection_id, artwork.id, manifest.widths[-1]),
                   signature_src(manifest.artist_id, manifest.selected_signature.file))


def build_studio_preset(manifest, artwork, art_uri: str, signature_uri: str) -> dict:
    """The same preset with both images embedded as data URIs, for local editing in the Studio."""
    return _preset(manifest, artwork, art_uri, signature_uri)


# ---------------------------------------------------------------------------------------------------
# Gallery additions (spec section 7)

def gallery_description(manifest) -> tuple[str, bool]:
    """The collection's gallery text and whether it had to be made up from the names."""
    if manifest.description is not None:
        return manifest.description, False
    return f"{manifest.name} by {manifest.artist_name}.", True


def copy_needing_approval(manifest) -> dict | None:
    """What the outputs carry as public wording that nobody has signed off: the collection's gallery
    description when the manifest gives one, and every artwork's alt text. Draft copy, both. Returns
    the detail of the one ``copy_needs_approval`` warning of a run, or None when there is no such text."""
    described = manifest.description is not None
    alt_texts = sum(1 for artwork in manifest.artworks if artwork.alt)
    if not described and not alt_texts:
        return None
    return {"description": described, "altTexts": alt_texts}


def _verified_asset_id(artwork):
    """The asset id of a minted artwork whose manifest entry carries evidence and the id; else None."""
    mint = artwork.status["mintStatus"]
    if mint.state == "minted" and mint.evidence and mint.asset_id is not None:
        return mint.asset_id
    return None


def build_gallery_additions(manifest, variants: dict) -> dict:
    """{"collection": GalleryCollection, "artwork": [GalleryArtwork]} for the website's gallery.

    The cover is the chosen artwork's image, or the first artwork's when none is chosen. The order is
    the manifest's ``galleryOrder`` (1 when not given) and, for artworks, their place in the manifest.
    """
    cover_artwork = next((artwork for artwork in manifest.artworks if artwork.id == manifest.cover_artwork_id),
                         manifest.artworks[0])
    cover = _image(manifest, cover_artwork, variants[cover_artwork.id])
    collection = {
        "id": manifest.collection_id,
        "name": manifest.name,
        "description": gallery_description(manifest)[0],
        "cover": {"src": cover["src"], "alt": cover["alt"], "width": cover["width"], "smaller": cover["smaller"]},
        "visible": True,
        "order": 1 if manifest.gallery_order is None else manifest.gallery_order,
    }
    artwork_entries = []
    for position, artwork in enumerate(manifest.artworks, start=1):
        entry = {
            "id": artwork.id,
            "collection": manifest.collection_id,
            "title": artwork.title,
            "image": _image(manifest, artwork, variants[artwork.id]),
            "description": f"Art by {manifest.artist_name}.",
        }
        asset_id = _verified_asset_id(artwork)
        if asset_id is not None:
            entry["asaId"] = asset_id
        entry["visible"] = True
        entry["order"] = position
        artwork_entries.append(entry)
    return {"collection": collection, "artwork": artwork_entries}


def constant_prefix(collection_id: str) -> str:
    """The collection id upper-snake-cased; ``GALLERY_`` goes first when the id starts with a digit,
    because a TypeScript name cannot."""
    name = collection_id.replace("-", "_").upper()
    return "GALLERY_" + name if name[0].isdigit() else name


def render_gallery_ts(additions: dict, collection_id: str) -> str:
    """The additions as a TypeScript module for src/gallery/additions/ in the website repository.

    Each value is written as JSON text, which is also valid TypeScript, so every string has exactly
    the escaping JSON.stringify gives it and the file holds the same data as the .json beside it.
    """
    prefix = constant_prefix(collection_id)
    collection = json.dumps(additions["collection"], indent=2, ensure_ascii=False, allow_nan=False)
    artwork = json.dumps(additions["artwork"], indent=2, ensure_ascii=False, allow_nan=False)
    return (
        f"// Written by {TOOL_NAME} {__version__}. Prepared for review. Not approved for release.\n"
        "import type { GalleryArtwork, GalleryCollection } from '../types'\n"
        "\n"
        f"export const {prefix}_COLLECTION: GalleryCollection = {collection}\n"
        "\n"
        f"export const {prefix}_ARTWORK: GalleryArtwork[] = {artwork}\n"
    )


# ---------------------------------------------------------------------------------------------------
# Status, release blockers, provenance

def _status_entry(status, *, with_evidence: bool) -> dict:
    entry = {"state": status.state}
    if with_evidence:
        entry["evidence"] = status.evidence
    else:
        entry["evidenceRecorded"] = status.evidence is not None
    if status.asset_id is not None:
        entry["assetId"] = status.asset_id
    return entry


def _six(status: dict, *, with_evidence: bool) -> dict:
    """All six status fields, each on its own. None is worked out from another."""
    return {name: _status_entry(status[name], with_evidence=with_evidence) for name in STATUS_FIELDS}


def build_status(manifest) -> dict:
    """review/status.json: the six fields for the collection and for every artwork, with the evidence
    references as given. Private: it stays in the review folder."""
    return {
        "schema": STATUS_SCHEMA,
        "note": "Evidence references point at records held elsewhere. They are recorded as given and not verified.",
        "collection": _six(manifest.status, with_evidence=True),
        "artworks": [{"id": artwork.id, "status": _six(artwork.status, with_evidence=True)}
                     for artwork in manifest.artworks],
    }


def release_blockers(manifest, issues: list) -> list[dict]:
    """Everything that stands between this output and a release: each of the six status fields that is
    not ``approved`` (for the collection, and for an artwork whose own entry differs), and every
    blocking or warning issue code with its count. ``manifest`` may be None when it did not load."""
    blockers = []
    if manifest is not None:
        for name in STATUS_FIELDS:
            state = manifest.status[name].state
            if state != "approved":
                blockers.append({"kind": "status", "scope": "collection", "field": name, "state": state})
        for artwork in manifest.artworks:
            for name in STATUS_FIELDS:
                state = artwork.status[name].state
                if state != "approved" and state != manifest.status[name].state:
                    blockers.append({"kind": "status", "scope": "artwork", "artworkId": artwork.id,
                                     "field": name, "state": state})
    for severity in ("block", "warn"):
        counts = {}
        for issue in issues:
            if issue.severity == severity:
                counts[issue.code] = counts.get(issue.code, 0) + 1
        blockers.extend({"kind": "issue", "severity": severity, "code": code, "count": count}
                        for code, count in sorted(counts.items()))
    return blockers


def build_provenance(manifest, artwork, *, master: dict, derivatives: list, prior_checks: list,
                     signature: SignatureFile, kit: list, website_preset_sha256: str,
                     studio_preset_sha256: str, symbolism_verified) -> dict:
    """review/provenance/<artwork-id>.json: what this artwork's outputs were made from.

    ``master`` is {"verified", "bytes", "width", "height", "mode", "fullyOpaque"} as measured (None
    where the master was not supplied); ``derivatives`` are {"width", "height", "bytes", "sha256",
    "origin"}; ``prior_checks`` are the comparisons of supplied prior derivatives with the master;
    ``kit`` is [{"file", "bytes", "sha256"}]; ``symbolism_verified`` is True, False or None (the
    document was not supplied).
    """
    record = {
        "schema": PROVENANCE_SCHEMA,
        "tool": {"name": TOOL_NAME, "version": __version__},
        "collectionId": manifest.collection_id,
        "artworkId": artwork.id,
    }
    if artwork.sign is not None:
        record["sign"] = artwork.sign
    record["approvedVersion"] = artwork.approved_version
    record["master"] = {
        "declaredSha256": artwork.master_sha256,
        "verified": master["verified"],
        "bytes": master["bytes"],
        "width": master["width"],
        "height": master["height"],
        "mode": master["mode"],
        "fullyOpaque": master["fullyOpaque"],
    }
    record["derivatives"] = [
        {"path": public_file(gallery_src(manifest.collection_id, artwork.id, item["width"])),
         "width": item["width"], "height": item["height"], "bytes": item["bytes"], "sha256": item["sha256"],
         "origin": item["origin"]}
        for item in derivatives]
    record["priorDerivativeChecks"] = [
        {"width": item["width"], "sha256": item["sha256"], "sizeMatch": item["sizeMatch"],
         "psnr": item["psnr"], "edgePsnr": item["edgePsnr"]}
        for item in prior_checks]
    record["signature"] = {
        "id": signature.id,
        "path": public_file(signature_src(manifest.artist_id, signature.file)),
        "bytes": signature.bytes,
        "sha256": signature.sha256,
        "drawnIntoArtwork": False,
    }
    record["kit"] = [{"file": item["file"], "bytes": item["bytes"], "sha256": item["sha256"]} for item in kit]
    record["presets"] = {
        "website": {"path": f"public/presets/{artwork.id}.json", "sha256": website_preset_sha256},
        "studio": {"path": f"studio/presets/{artwork.id}.json", "sha256": studio_preset_sha256},
    }
    record["symbolism"] = None if artwork.symbolism is None else {
        "documentSha256": artwork.symbolism.document_sha256,
        "page": artwork.symbolism.page,
        "documentVerified": symbolism_verified,
    }
    record["status"] = _six(artwork.status, with_evidence=False)
    return record


# ---------------------------------------------------------------------------------------------------
# Issue list for people

_SECTIONS = (("block", "Blocking"), ("warn", "Warnings"), ("info", "Information"))


def render_issues_md(issues: list, collection_id: str | None) -> str:
    """review/ISSUES.md: each issue's code and place. Details stay in review/issues.json, so this text
    holds no number or name taken from an input."""
    lines = [
        "# Review issues" + (f" for {collection_id}" if collection_id else ""),
        "",
        NOTES[0],
        "The final status of the run is in PREPARATION.json. Details of each issue are in review/issues.json.",
        "",
    ]
    for severity, heading in _SECTIONS:
        counted = {}
        for issue in issues:
            if issue.severity == severity:
                # A subject that had to be replaced by a digest is not repeated here.
                place = "a withheld name" if issue.subject.startswith("item_") else issue.subject
                counted[(issue.code, place)] = counted.get((issue.code, place), 0) + 1
        lines.append(f"## {heading} ({sum(counted.values())})")
        lines.append("")
        for (code, place), count in counted.items():
            lines.append(f"- `{code}` at {place}" + (f" ({count} times)" if count > 1 else ""))
        if not counted:
            lines.append("None.")
        lines.append("")
    return "\n".join(lines)
