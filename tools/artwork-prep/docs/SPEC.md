# cozmc-artwork-prep 0.4.0: build specification

Local, review-first tool that takes approved artwork masters and a collection manifest and prepares
public web images, gallery additions, a source-hash record, review issues and `cozmc-galaxy-v1` Holo
presets into a NEW output folder. First used for one artist's twelve-sign zodiac collection.

Hard limits, everywhere: no network code, no minting, uploading, publishing, wallets, deploying, signing,
transferring or key access. Originals are never written, moved or re-encoded. Unknown stays unknown: never
invent asset IDs, mint status, edition sizes, royalties, prices, titles, symbolism or permissions.
Reports never print raw input values (see `cozmc_prep/codes.py`: `IssueLog`, `safe_label`, `digest`).

Runtime: Python 3.11+ standard library plus Pillow (WebP support) for the tool; plain ES modules for
the web side; Node 22 `node --test` for JS unit tests; Playwright + Chromium for browser tests.
No other dependencies.

## 1. Layout

```
prep.py                      launcher: sets sys.dont_write_bytecode, inserts its own folder on sys.path, calls cli.main
cozmc_prep/codes.py          (exists) Issue, IssueLog, PrepError, safe_label, digest
cozmc_prep/archive.py        source inventory (ZIP or folder), never extracts to disk
cozmc_prep/images.py         sniff, header dimensions, probe, derivative, consistency, data URI
cozmc_prep/studio.py         Holo Studio limits (documented or detected)
cozmc_prep/manifest.py       strict manifest loader
cozmc_prep/privacy.py        private-key names, public-text screens, output scan
cozmc_prep/project.py        catalog, gallery additions, presets, provenance (pure functions)
cozmc_prep/output.py         exclusive new output folder, hashing, completion record, verify
cozmc_prep/pipeline.py       run_inspect, run_prepare
cozmc_prep/cli.py            argparse front end
web/holo-adapter.mjs (+ .d.mts)   strict catalog -> preset, static-first mount, Studio conversions
web/preview/                 local review page (no inline script)
web/react/HoloPreview.tsx    example wrapper
tools/serve.py               127.0.0.1 static server that composes /, /kit/, /web/
kit/                         renderer scripts and assets (do not edit; NOT in the website repository). cozmc-card.js is the supplied renderer plus one local
                             repair (four .catch handlers; SHA-256 987e85b6bf07b7e04992ec3966579e29ed266be3fe48c1964515acd9f10df8a1,
                             from the reviewed original f8e3e8b883f623ca11795370c24a94d79bb58789a6a5293167e46bbea870f91a;
                             kit/RETRY-PATCH.patch reverses it). galaxy.js and nebula.js are byte-identical to the supplied ones.
collections/                 canonical manifests (not in the website repository)
tests/py, tests/js, tests/browser
```

## 2. Manifest: `cozmc-collection-manifest/1`

Strict: an unknown key at any level is a blocking issue `manifest_unknown_key` (or `manifest_private_field`
when `privacy.private_key_name(key)` is true). All strings are NFC, no control characters, no
leading/trailing whitespace. Ids match `^[a-z0-9]+(?:-[a-z0-9]+)*$`, at most 64 characters.

```jsonc
{
  "schema": "cozmc-collection-manifest/1",
  "collection": {
    "id": "sample-zodiac-prints", "name": "Sample Zodiac Prints", "series": "Sample Sentinels", "version": "V1",
    "kind": "zodiac-12",                      // "zodiac-12" (12 artworks, one per sign) or "open"
    "artist": {"id": "sam", "name": "SAM"},
    "description": "…",                        // gallery text; optional; flagged copy_needs_approval when present
    "coverArtworkId": null,                    // optional; null/absent => issue gallery_cover_not_chosen (warn)
    "galleryOrder": 3                          // optional number
  },
  "masters": {"mediaType": "image/png", "width": 4096, "height": 4096, "alpha": "opaque"},  // expectations; alpha: opaque|transparent|any
  "derivatives": {"widths": [480, 720, 960, 1600], "quality": 82},   // ascending; last is the primary; format is always WebP
  "signatures": [
    {"id": "sam-mark-gold", "file": "sam-mark-gold.webp", "sha256": "…", "tone": "gold", "useOn": "dark",
     "vectorFile": "sam-mark-gold.svg", "vectorSha256": "…"}        // vector* optional
  ],
  "selectedSignature": "sam-mark-gold",
  "holo": {"effects": {"foil": 72, "stars": 68, "tilt": 12}},        // optional; integers, foil/stars 0..100, tilt 0..18
  "status": {                                                         // six SEPARATE fields; never inferred from each other
    "artworkApproval":         {"state": "reported_approved", "evidence": "…"},
    "signatureSelection":      {"state": "reported_approved", "evidence": "…"},
    "signaturePlacement":      {"state": "pending", "evidence": null},
    "holoDerivativePermission":{"state": "pending", "evidence": null},
    "mintStatus":              {"state": "unknown", "evidence": null},
    "releasePermission":       {"state": "pending", "evidence": null}
  },
  "artworks": [
    {"id": "sam-v1-aries", "sign": "aries", "title": "The Lamplighter", "cardLabel": null,
     "approvedVersion": "Test 01", "alt": "…", "faces": 1,
     "master": {"sha256": "…", "bytes": 21484331},                   // bytes optional
     "priorDerivatives": [{"width": 480, "file": "sam-v1-aries-480.webp", "sha256": "…", "bytes": 92120}],  // optional
     "glow": {"points": [], "review": null},                         // optional
     "symbolism": null,                                              // optional string; null/absent => symbolism_not_supplied (info)
     "status": {"mintStatus": {"state": "unknown", "evidence": null}}  // optional per-artwork overrides of any of the six
    }
  ]
}
```

Status rules
- States for the five approval/permission fields: `unknown`, `pending`, `reported_approved`, `approved`, `declined`.
  `approved` and `reported_approved` need a non-empty `evidence` reference (a pointer to a record held
  elsewhere), else block `status_without_evidence`. The tool records the reference; it cannot verify it and
  says so (`approval_reference_not_verified`, info, once per run).
- `mintStatus` states: `unknown`, `not_minted`, `minted`. Anything but `unknown` needs `evidence`. An
  `assetId` key is allowed only inside a `mintStatus` object whose state is `minted` (positive safe integer).
- Missing status fields default to `unknown`. All six are always written out, separately.
- A missing manifest field is reported (`manifest_missing_field`), never filled with a guess.

Artwork rules
- `zodiac-12`: exactly 12 artworks, `sign` in the 12 lowercase sign ids, each once (`sign_invalid`,
  `sign_duplicate`, `sign_missing`). No date or birthday fallback exists anywhere. `open`: `sign` must be absent.
- Ids unique (`artwork_id_duplicate`); master hashes unique (`master_hash_duplicate`); 64 lowercase hex.
- `title`: required. If it is longer than 48 UTF-16 units the renderer would cut it silently, so a
  `cardLabel` (1..48 units) is required: else block `title_exceeds_renderer_limit`. The full title is always
  kept in the catalog and shown by the page. A `cardLabel` when present raises `card_label_needs_approval` (warn).
- `alt` required, non-blank. `faces` integer 1..4, default 1.
- `glow.points` must be `[]` unless `glow.review` is `{"state": "approved", "evidence": "…", "facesReviewed": N}`
  with `N == faces`; else block `glow_points_without_review`. Points: at most 32 of
  `{x, y, color, radius}` with x,y in [0,1], radius in [0.005,0.25], color `#rrggbb`.
  `faces > 1` always raises `multi_face_review_required` (warn) until such a review exists.
- All public strings (collection name/series/version/description, artist name, title, cardLabel, alt,
  approvedVersion, symbolism) go through `privacy.screen_public_text`; a hit is block `public_text_private_pattern`
  naming the field path and pattern id only.

## 3. Source inventory (`archive.py`)

`inspect_source(path, limits, log) -> SourceReport`. Accepts a `.zip` file or a folder. It never writes
and never extracts to disk. Any blocking issue gives verdict `REJECTED` and no content is handed on.
Nothing is repaired, renamed or skipped silently.

```python
@dataclass
class Limits:            # tool defaults for review, not production policy; overridable from JSON
    max_members: int = 512
    max_member_bytes: int = 128 * 2**20
    max_total_bytes: int = 2 * 2**30
    max_ratio: float = 100.0          # uncompressed/compressed, per member and for the whole archive
    max_pixels: int = 64_000_000
    max_seconds: float = 600.0
    @classmethod
    def from_json(cls, path) -> "Limits"   # strict keys: maxMembers, maxMemberBytes, maxTotalBytes, maxRatio, maxPixels, maxSeconds

@dataclass
class Member:
    index: int; name: str            # raw name: NEVER printed or written to a report
    safe_name: str | None; name_digest: str
    size: int; sha256: str; kind: str    # 'image' | 'vector' | 'document'

@dataclass
class SourceReport:
    kind: str                         # 'zip' | 'directory'
    verdict: str                      # 'ACCEPTED' | 'REJECTED'
    sha256: str | None; bytes: int | None    # of the ZIP file itself; None for a folder
    members: list[Member]
    def to_public(self) -> dict       # safe summary: no raw names

def read_member(path, report, member) -> bytes   # only when ACCEPTED; re-checks size and sha256, else PrepError('source_changed')
```

Checks, each a blocking issue with the member's index and digest (and `safe_name` only when safe):
- `source_unreadable` (not a ZIP, truncated, central directory damaged), `source_changed` (file changed while reading).
- Walk EVERY central-directory entry (`ZipFile.infolist()`), never a name->entry map.
- Names: `member_empty_name`, `member_absolute` (leading `/`), `member_backslash` (any `\`), `member_drive`
  (`^[A-Za-z]:`), `member_traversal` (a `..` or `.` component), `member_control_char` (C0/C1/DEL or NUL),
  `member_not_portable` (component ending in space or dot, Windows reserved names such as CON/NUL/COM1, any of
  `<>:"|?*`, component over 255 bytes, path over 1024 bytes), `member_name_not_utf8`.
- `member_duplicate` (same raw name twice), `member_collision` (same after NFC + casefold, or NFKC + casefold),
  `member_file_dir_conflict` (a file used as a folder by another entry).
- Type: `member_symlink`, `member_special_file` (from the Unix mode in `external_attr`), `member_encrypted`,
  `member_compression_unsupported` (only stored and deflate), `member_nested_archive`
  (.zip .7z .rar .tar .gz .tgz .bz2 .xz), `member_unsupported` (extension not in the allowlist below; includes
  `__MACOSX/`, `.DS_Store`, `Thumbs.db`: report them, the owner removes them).
  Allowlist: images `.png .webp .jpg .jpeg`; vector `.svg`; documents `.txt .md .json .sha256`. Folder entries are fine.
- Limits on DECLARED sizes before any read: `limit_members`, `limit_member_bytes`, `limit_total_bytes`,
  `limit_ratio` (member, when its size is at least 4096 bytes; and whole archive).
- Then stream every member in chunks, counting ACTUAL bytes and stopping as soon as a limit or the declared
  size is passed (`member_size_mismatch`, `limit_member_bytes`, `limit_total_bytes`), checking the CRC
  (`member_crc_mismatch`), hashing with SHA-256, and checking elapsed time (`limit_seconds`).
  A local header that disagrees with the central directory is `member_header_mismatch`.
- `content_duplicate` (two members with the same SHA-256): blocking, no silent de-duplication.
- A folder source applies the same name, type, limit and duplicate rules using `os.lstat` (symlinks and
  special files rejected, never followed); names are paths relative to the folder with `/`.
- The ZIP's own SHA-256 and size are taken before and after the walk; a difference is `source_changed`.

## 4. Images (`images.py`)

```python
@dataclass
class ImageInfo:
    media_type: str; width: int; height: int; mode: str
    has_alpha: bool; fully_opaque: bool | None     # None when not decoded
    frames: int
    metadata: dict[str, int]      # container name -> total bytes, e.g. {"icc": 456, "exif": 0…}; names only, never contents

def sniff_media_type(data) -> str | None            # by signature: image/png, image/webp, image/jpeg, image/svg+xml (text sniff), else None
def header_dimensions(data) -> tuple[int, int] | None   # PNG IHDR, WebP VP8/VP8L/VP8X, JPEG SOFn, WITHOUT decoding
def probe(data, *, max_pixels, decode=True) -> ImageInfo
def scan_metadata(data) -> dict[str, int]           # PNG chunks, WebP RIFF chunks, JPEG segments
def make_derivative(data, width, *, quality=82, max_pixels) -> bytes
def consistency(master, derivative, *, max_pixels) -> dict   # {"sizeMatch": bool, "psnr": float, "edgePsnr": float}
def data_uri(data, media_type) -> str
def bare(info) -> bool                              # True when no metadata container carries bytes
```

- `probe` raises `PrepError`: `image_unrecognized`, `image_header_invalid`, `image_too_many_pixels` (checked
  from the header BEFORE decoding, and Pillow's own bomb guard is set to the same cap), `image_decode_failed`
  (a real full decode is required: the extension proves nothing), `image_animated_unsupported`.
  `fully_opaque` is True when there is no alpha channel/transparency, or every alpha value is 255.
- Metadata keys reported: `exif`, `icc`, `xmp`, `text` (PNG tEXt/zTXt/iTXt), `c2pa` (PNG `caBX`, JPEG APP11
  JUMBF), `iptc`, `comment`, `time`, `other`. Sizes only.
- `make_derivative`: full frame, never cropped: target `(width, round(h * width / w))`, LANCZOS; refuses to
  upscale (`derivative_upscale_refused`); converts to sRGB when an ICC profile is present; keeps RGBA only
  when the source is not fully opaque; lossy WebP at `quality`, `method=6`, no EXIF/ICC/XMP. The result must
  satisfy `bare(probe(result))`, else `PrepError('derivative_not_bare')`.
- `consistency`: decode both, resize the master to the derivative's size (LANCZOS), compare RGB:
  PSNR over the whole image and over the outer 4% border (corners and edges must survive).
  Thresholds are applied by the pipeline: `psnr >= 28` and `edgePsnr >= 26`, and `sizeMatch`
  (same aspect ratio within 1 pixel); a failure is block `derivative_inconsistent_with_master`.

## 5. Studio limits (`studio.py`)

```python
@dataclass(frozen=True)
class StudioLimits:
    upload_bytes: int; embedded_chars: int
    art_types: tuple[str, ...]; signature_types: tuple[str, ...]
    source: str                 # 'documented' | 'detected'
    note: str
DOCUMENTED = StudioLimits(17_825_792, 24_000_000, ('image/webp','image/png','image/jpeg'), ('image/webp','image/png'), 'documented', …)
def detect_limits(studio_dir) -> StudioLimits | None    # best effort over studio/studio.js; None when not confirmed
def fits_upload(limits, size) -> bool
def fits_embedded(limits, uri) -> bool
```

The Studio source is NOT in this package. The numbers come from the Website Adapter v0.2 review
(`studio/studio.js` rejects uploads over 17,825,792 bytes and embedded image strings over 24,000,000
characters; raster data URIs only; no SVG signature). `detect_limits` looks in a supplied `studio/studio.js`
for those literals or their obvious spellings (`17825792`, `17 * 1024 * 1024`, `17*2**20`, `24000000`, `24e6`,
`24_000_000`) and returns limits with `source='detected'` only when BOTH are found; otherwise `None` and the
pipeline raises `studio_limits_not_confirmed_from_source` (warn) and uses `DOCUMENTED`.
A master over the cap raises `master_exceeds_studio_upload` (warn): the Studio preset then carries the
primary web derivative, labelled a review image, never a stand-in for final mint media.
Whether the real Studio accepts WebP data URIs is unverified (`studio_webp_import_unverified`, info).

## 6. Privacy (`privacy.py`)

```python
def private_key_name(key: str) -> bool
    # case-insensitive match on: birth, dob, born, wallet, address, customer, owner, holder, email, phone,
    # parent, chart, starprint (as a key), companion, mnemonic, secret, privatekey, seed phrase, latitude, longitude, timezone
def screen_public_text(text: str) -> list[str]
    # pattern ids: 'algorand_address' ([A-Z2-7]{58}), 'email', 'url', 'iso_date', 'slash_date', 'clock_time',
    # 'coordinates', 'long_number' (9+ digits), 'private_word' (birth date, birthday, born on, date of birth, dob,
    # wallet, mnemonic, seed phrase, private key, recovery phrase), 'hex_key' (64 hex)
def scan_output(root, *, canaries=(), public_dir='public') -> list[dict]
    # walks the finished output; for every file: the relative path, and for text files the content, are checked
    # against the patterns and canaries (sha256 values recorded in the hash files are expected and exempt by
    # field name: keys ending in 'sha256'/'Sha256'); every image under public/ except signature files must be `bare`;
    # findings are {"path": safe, "kind": …, "pattern": id}: never the matched text
```

## 7. Pipeline, output and CLI

Commands (`python3 -B prep.py …`; with no subcommand the action is `inspect`):

```
inspect  --manifest M [--source ZIP|DIR] [--signatures DIR] [--prior-derivatives DIR]
         [--approval-checksums FILE] [--studio-source DIR] [--kit DIR] [--limits FILE] [--json]
prepare  (same inputs) --out NEW_DIR [--allow-missing-masters] [--run-label TEXT]
verify-output DIR
```

- `inspect` is read-only: it writes no file, cache or bytecode anywhere and opens no socket. It prints a
  report (text, or JSON with `--json`) of every check `prepare` would make. Exit 0 when nothing blocks,
  1 when something blocks, 2 on a usage error or refusal.
- `prepare` is the only command that writes, and only inside `--out`. `--out` must not exist; its parent
  must; no component may be a symlink and none may be `..` (`output_exists`, `output_parent_missing`,
  `output_unsafe_path`: exit 2, nothing written). The folder is made with an exclusive `os.mkdir`; every
  file is opened with `xb` (never overwritten).
- First file written: `PREPARATION.json` with `{"status": "STARTED", …}`. Last step: replace it atomically
  with the final record. A run that dies leaves `STARTED`; a run with blocking issues ends `FAILED` and keeps
  what it wrote under `review/` (issues only, no public files). Nothing is ever cleaned up or retried in place:
  recovery is a new `--out`.
- Final statuses: `PREPARED_FOR_REVIEW` (every master verified by SHA-256; exit 0),
  `INCOMPLETE_MASTERS_NOT_VERIFIED` (only with `--allow-missing-masters`, when some or all masters were
  absent but their prior derivatives matched the manifest hashes; exit 3), `FAILED` (exit 1).
  No status ever says ready, approved, released, live or minted. The record also lists `releaseBlockers`:
  every one of the six status fields that is not `approved`, plus open warn issues.

Mapping and checks in order
1. Manifest loads strictly (section 2). 2. Source inventory (section 3) when `--source` is given.
3. Every image member is probed (section 4) and mapped to an artwork BY SHA-256 of its bytes, never by file
   name. Image members matching no artwork: block `source_image_not_in_manifest`. Artworks with no matching
   member: `master_missing` (block; warn when `--allow-missing-masters` and its prior derivatives verify).
   A member whose hash matches but whose probe disagrees with `masters` (media type, width, height, alpha):
   block `master_expectation_mismatch`. Non-image members are listed, hashed and otherwise ignored.
4. `--approval-checksums FILE` (lines `sha256  name`, read as data): every manifest master hash must appear
   (`approval_checksum_missing`, block). Without the option: `approval_checksums_not_supplied` (warn).
   A self-consistent hash list is not proof of approval; the report says so.
5. Signatures: every manifest signature file must exist in `--signatures`, match its SHA-256, decode, be
   raster with transparency (`signature_missing`, `signature_hash_mismatch`, `signature_not_raster`,
   `signature_opaque`). Signature bytes are copied unchanged; metadata containers are reported
   (`signature_carries_metadata`, info) and not stripped. The signature is never drawn into an artwork.
6. Derivatives: with a verified master, generate each width from the master. If `priorDerivatives` are also
   supplied, they are NOT used; instead each is hash-checked and compared with the master (`consistency`) and
   the result recorded. With a missing master and `--allow-missing-masters`, each prior derivative must match
   its manifest SHA-256 and declared width, decode, and be bare; it is copied unchanged.
   Advice: a primary derivative over 500,000 bytes raises `derivative_over_size_advice` (info).
7. Opaque masters: `opaque_background_nebula_hidden` (info, once): nebula, twinkle, energy, flow and pulse are 0
   and `points` is `[]`. New masks or background replacement are out of scope without explicit approval.
8. Studio limits (section 5), per master and per embedded string.
9. Renderer kit (`--kit`, default `./kit`): SHA-256 of `cozmc-card.js`, `galaxy.js`, `nebula.js` and every
   file in `assets/` is recorded; a missing script is block `kit_incomplete`. Kit asset metadata is reported
   (`kit_asset_carries_metadata`, info).
10. Outputs are built (below), hashed, privacy-scanned (`privacy.scan_output`; any finding is block
    `privacy_scan_finding` and the status is `FAILED`), then the final record is written.

Output folder
```
PREPARATION.json                         run record (schema cozmc-preparation/1)
public/catalog.json                      schema cozmc-public-catalog/1 (section 8)
public/gallery/<collection-id>/<artwork-id>-<width>.webp
public/artists/<artist-id>/<signature file>            (the selected signature and the others listed)
public/presets/<artwork-id>.json         website preset: same-origin URLs
studio/presets/<artwork-id>.json         Studio preset: embedded raster data URIs (local editing only, not public)
gallery-additions/<collection-id>.ts     for src/gallery/additions/ in the website repo
gallery-additions/<collection-id>.json   the same data as JSON
review/issues.json, review/ISSUES.md
review/source-hashes.json                source archive hash; per artwork: declared master hash, verified true/false,
                                         bytes, dimensions, mode, opacity, Studio fit; signatures; kit files
review/provenance/<artwork-id>.json      binds master hash, derivative hashes, signature hash, kit hashes, both preset
                                         hashes, the six statuses, tool version
review/status.json                       the six status fields with their evidence references (private)
review/output-hashes.json                {"files": [{"path","bytes","sha256"}]} for every other file
```
`PREPARATION.json`: `{schema, tool:{name,version}, python, pillow, libwebp, runLabel, status, startedAtUtc,
finishedAtUtc, inputs:{manifestSha256, source:{…to_public()}, signaturesSupplied, priorDerivativesSupplied,
approvalChecksumsSupplied, studioLimits:{…}}, counts:{artworks, mastersVerified, mastersMissing,
derivativesGenerated, derivativesReused}, issues:{block,warn,info}, releaseBlockers:[…], privacyScan:{findings:0},
outputHashesSha256, notes:[fixed sentences]}`. Fixed notes include: "Prepared for review. Not approved for
release.", "Mint status, asset IDs, edition sizes, royalties and prices are unknown unless the manifest carries
evidence.", "Studio presets carry review images, not final mint media."

Preset (both modes), built field by field, never by spreading an input object:
```json
{"format": "cozmc-galaxy-v1",
 "card": {"character": "<cardLabel or title>", "collection": "<collection.name>", "artist": "<artist.name>",
          "art": "<URL or data URI of the primary derivative>", "signature": "<URL or data URI of the selected signature>",
          "foil": 72, "stars": 68, "tilt": 12, "nebula": 0, "twinkle": 0, "energy": 0, "flow": 0, "pulse": 0,
          "seed": <int(masterSha256[:8], 16)>, "paused": false, "points": []}}
```
Website mode: `art` = `/gallery/<collection-id>/<artwork-id>-<primary>.webp`, `signature` =
`/artists/<artist-id>/<file>`. Studio mode: `data:<type>;base64,…` of exactly the bytes written under `public/`.
JSON files are written with `json.dumps(obj, indent=2, ensure_ascii=False, sort_keys=False) + "\n"`.
`seed` is a visual seed only: not rarity, ownership or eligibility.

Gallery additions (`.ts`), matching the website's `src/gallery/types.ts`:
```ts
import type { GalleryArtwork, GalleryCollection } from '../types'
export const SAMPLE_ZODIAC_PRINTS_COLLECTION: GalleryCollection = { id, name, description, cover: {src, alt, width, smaller}, visible: true, order }
export const SAMPLE_ZODIAC_PRINTS_ARTWORK: GalleryArtwork[] = [ { id, collection, title, image: {src, width, alt, smaller: [{src,width}]}, description: 'Art by SAM.', visible: true, order: 1 }, … ]
```
Constant names are the collection id upper-snake-cased. No `asaId` or `explorerUrl` unless `mintStatus` is
`minted` with evidence and an `assetId`. `description` for an artwork is exactly `Art by <artist.name>.`.
Cover: the `coverArtworkId` artwork's image, or the first artwork's when not chosen (with the warn issue).
Strings are emitted with `JSON.stringify`-equivalent escaping.

## 8. Public catalog: `cozmc-public-catalog/1` and the web adapter

```jsonc
{"schema": "cozmc-public-catalog/1", "schemaVersion": 1,
 "collection": {"id", "name", "series", "version", "kind", "artist": "SAM", "artistId": "sam"},
 "signature": {"id", "src": "/artists/sam/sam-mark-gold.webp", "mediaType", "width", "height", "bytes", "sha256"},
 "holo": {"format": "cozmc-galaxy-v1", "effects": {"foil": 72, "stars": 68, "tilt": 12}},
 "artworks": [{"id", "sign"?, "title", "cardLabel"?, "artist": "SAM", "masterSha256", "approvedVersion",
               "mintStatus": "unknown", "faces": 1,
               "image": {"src", "width", "alt", "smaller": [{"src", "width"}]},
               "variants": [{"src", "width", "height", "bytes", "sha256"}]}]}
```
No approval states, evidence, customer data or file-system paths. Keys are an explicit allowlist.

`web/holo-adapter.mjs` exports (errors are `Error` with a short code as `message`):
- `validateCatalog(catalog)`: exact key allowlists at every level (unknown key: `catalog_unknown_key`), id
  patterns, unique ids and signs, `image.src` exactly `/gallery/<collection.id>/<id>-<width>.webp` and equal to
  the widest variant, every variant `src` of that form, `signature.src` exactly
  `/artists/<artistId>/<name>.(webp|png)`, hashes 64 hex, title 1+ chars, `cardLabel` or title at most 48
  UTF-16 units, no control characters. Returns the catalog.
- `createPreviewPreset(catalog, artworkId, effects = {})`: the website preset above; `effects` only
  `foil`, `stars` (0..100) and `tilt` (0..18) integers (`unsupported_effect`, `invalid_effect_value`).
- `mountHoloPreview(host, catalog, artworkId, effects = {}, options = {})` returns
  `{element, image, ready, status(), retry(), destroy()}`. Static first: it puts a `<figure>` in the host with an
  `<img>` (primary `src`, `srcset` from `smaller`, the catalog `alt`, `width`/`height`) and a `<figcaption>` holding
  the FULL title and `Art by <artist>` as text, before the renderer is touched. If `customElements.get('cozmc-card')`
  exists and `options.holo !== false`, it adds the card; when the card is ready the static image is hidden
  (`hidden`), not removed; when the card fails, the card is removed and the image stays, `status()` is `'failed'`,
  and `retry()` tries again with a new element. `status()` is `'static' | 'loading' | 'holo' | 'failed'`.
  `ready` never rejects: it resolves to the FIRST outcome; `status()` is the current one (see A8). It accepts no preset and no URL from the caller.
- `createStudioPreset(catalog, artworkId, effects = {}, fetcher = fetch)`: fetches the primary derivative and
  the signature from the fixed catalog paths (`credentials: 'omit'`, `redirect: 'error'`), checks each against
  the catalog `bytes` and `sha256` (`crypto.subtle`), checks the Studio limits, and embeds data URIs.
  Errors: `image_fetch_failed`, `image_hash_mismatch`, `image_exceeds_studio_limit`, `invalid_image_type`.
- `studioPresetToWebsitePreset(studioPreset, catalog)`: the way back. Exact key set (`preset_unknown_key`),
  `format` check, decodes both data URIs, matches their SHA-256 to a catalog variant and the catalog signature
  (`embedded_art_not_in_catalog`, `embedded_signature_not_in_catalog`), checks the text fields equal that
  artwork's, bounds the effects, and returns the website preset. Async.
- `STUDIO_LIMITS = {uploadBytes: 17825792, embeddedChars: 24000000}`.
The adapter never reads `location`, storage, cookies or wallet state and makes no request except the two
fixed image fetches in `createStudioPreset`.

`web/preview/index.html` + `preview.mjs` + `preview.css`: local review page. No inline script or inline event
handler. Loads `/kit/galaxy.js`, `/kit/nebula.js`, `/kit/cozmc-card.js` in order as plain scripts, then
`/web/preview/preview.mjs`. Fetches `/catalog.json`. Artwork select (label "<Sign> — <Title>" or the title),
foil/shimmer/tilt sliders, pause, "Save Studio preset" (download built from a Blob), "Retry" (visible only
after a failure: `[hidden]{display:none !important}`), a status line (`role="status"`), and the fixed notice
"Preview only. Not approved for release. Mint status unknown." Query `?holo=off` shows the static path.
Must not overflow horizontally from 320 CSS pixels up.

`tools/serve.py --public OUT/public [--port 8765] [--csp]`: binds 127.0.0.1 only; serves `/` from the public
folder, `/kit/` from `./kit`, `/web/` from `./web`; GET/HEAD only; resolves and refuses any path leaving its
root; correct types for `.html .js .mjs .css .json .webp .png .svg`; `Cache-Control: no-store`;
with `--csp` sends the website's policy as an ENFORCED `Content-Security-Policy`:
`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`.

## 9. Tests

- `tests/py/test_*.py` (`python3 -B -m unittest discover -s tests/py -t .`): build their own inputs in a
  temp folder. Synthetic art only (generated patterns), never real artwork.
- `tests/js/*.test.mjs` (`node --test "tests/js/*.test.mjs"`; Node 22 does not take a folder here).
- `tests/browser/*.browser.mjs`: real Chromium through Playwright (`createRequire(import.meta.url)('playwright')`,
  `chromium.launch()`), each starts `tools/serve.py` on a free port and stops it.
State exactly what each test is: a unit test with stand-ins, or a real-browser test.

## 10. Amendments

Changes made after sections 1 to 9 were written, when real inputs and an independent review showed what they
missed. Where this section disagrees with sections 2 to 9, this section is what the code does. Parts that only
recorded one collection's inputs, approvals and run history are left out of this copy; they are in the package
the collection was prepared in, which is not in the website repository.

A1. Reference images. Manifest gains optional top-level
`"sourceReferences": [{"sha256": "<64 hex>", "role": "overview"}]` (`role` is one of `overview`, `reference`).
An image member of the source whose SHA-256 is listed there is accepted as a reference image: it is probed and
listed in `review/source-hashes.json`, and is never published, derived from or embedded. An image member that is
neither a master nor a listed reference still blocks with `source_image_not_in_manifest`. A listed reference
that is absent from the source is `source_reference_missing` (warn). Its expectations are not checked against `masters`.

A2. Symbolism is a reference, not copied text. Per artwork, `"symbolism"` is `null` or
`{"documentSha256": "<64 hex>", "page": <positive integer>}`. New option `--symbolism-guide FILE` (inspect and
prepare): the file is hashed (never parsed) and must equal every referenced `documentSha256`
(`symbolism_document_hash_mismatch`, block); when references exist and the option is absent:
`symbolism_document_not_supplied` (info). `null` keeps `symbolism_not_supplied` (info). The reference is recorded
in `review/provenance/<id>.json` only; nothing from the guide goes into public files.

A3. Approval checksum lists come in more than one layout. The parser reads the file as data (at most 1 MiB,
UTF-8, else `approval_checksums_unreadable`, block) and takes every 64-hex token, lowercased, on any line; it
does not interpret names. Every manifest master hash must be present (`approval_checksum_missing`, block). Hashes
in the list that are not masters or listed references in the manifest: `approval_checksum_not_in_manifest` (warn,
count only). New option `--approval-checksums-in-source NAME`: read the list from the accepted source instead,
where NAME must equal exactly one member's raw name (else `approval_checksums_member_not_found`, block; the name
given is never echoed unless it passes `safe_label`); this also raises `approval_checksums_from_same_archive`
(info): a list that travelled with the masters shows the files are unchanged since packaging, not who approved
them. The two options are mutually exclusive.

A7. Holo Studio rules, read from the built Studio's own script.
Import rules read from the Studio's own script (identical in both builds):
- image file upload: `file.size > 17825792` is refused;
- embedded image (upload or preset): must match `^data:image/(png|webp|jpeg);base64,` for art and
  `^data:image/(png|webp);base64,` for a signature (case-insensitive), `src.length > 24000000` is refused, the image must
  decode, and `width*height > 48000000` is refused;
- preset file: `file.size > 50000000` is refused; `format` must be `cozmc-galaxy-v1`; `character`, `collection`, `artist`,
  `art`, `signature` must be strings; `nebula, twinkle, energy, flow, foil, stars, pulse, tilt, seed` must be finite numbers
  (the first four default to 0 when absent, but `pulse` is REQUIRED); `points` must be an array; then
  `card.configure({...card, paused:false})`.
- the Studio's three text boxes have `maxlength="28"`: a longer title loads from a preset but cannot be retyped there.
Changes:
- `StudioLimits` gains `max_pixels: int` (48,000,000), `preset_bytes: int` (50,000,000) and `text_maxlength: int` (28).
- `--studio-source` accepts a folder holding `studio/studio.js` OR a built Studio `.html` file. `detect_limits` reads at
  most 64 MiB as text and returns `source='detected'` only when the upload cap, the embedded cap and the pixel cap are all
  found; the record keeps the SHA-256 of the file it read. `studio_webp_import_unverified` is dropped when limits are
  detected and the file's image pattern includes `webp`.
- pipeline: a Studio preset file over `preset_bytes` is block `studio_preset_exceeds_file_limit`; a primary derivative or
  signature over `max_pixels` is block `studio_image_exceeds_pixel_limit`; a card text over `text_maxlength` is
  `card_text_exceeds_studio_field` (warn). Studio presets must carry every key the importer requires (they do: `pulse` is 0).
- a real-browser test opens the built Studio, loads each prepared Studio preset through its "Open preset" file input,
  and checks the notice, the card's settings, Save preset (download equals the input card), and Export Interactive HTML.

A8. Changes after the first review of 28 Dec 2026, made by other Claude sessions in the same build, not an independent
one (the reports are kept with the first collection's package). Where this section
disagrees with sections 2 to 9, this section is what the code does.

Rules that changed
- **Prior derivatives are judged against this tool's own derivative** (section 4 said `psnr >= 28`, `edgePsnr >= 26`).
  Detailed 4096 px artwork at 480 px scores 27.4 to 28.6 dB at quality 82 whoever encodes it, so the fixed floor
  refused a correct picture on the first real collection (27.84 at 480 px). A prior derivative now passes when it meets the fixed
  floors OR is within 3 dB (`pipeline.PRIOR_TOLERANCE_DB`) of the derivative the tool makes from the same master at
  the same width. Passing only by that second route raises info `prior_derivative_passed_relative_floor` with both
  sets of numbers. A different picture scored 9 to 16 dB in the tests and still fails. The measurements behind this are kept
  with that collection's package.
- **The privacy scan runs before anything is written** (`privacy.scan_files` on the files in memory). A finding is
  block `privacy_scan_finding`, listed in `review/issues.json`, and no public file is written. The scan of the
  finished folder remains as a second check.
- **Ids and file names are public text.** The manifest loader screens the collection id, artist id, artwork ids,
  signature ids and every file name, and the file names they combine into, with `screen_public_text`.
- **More shapes are screened:** `month_date`, `phone`, `file_path`, `street_address`, wider `clock_time` and
  `coordinates`, and `algorand_address` in any letter case. The screen catches common shapes only. It does not
  catch, for example, a bare year, a spelled-out e-mail address, a person's name, or a sentence claiming approval:
  a person must read the public text.
- **A declined approval stops the run:** any of `artworkApproval`, `signatureSelection`, `signaturePlacement`,
  `holoDerivativePermission`, `releasePermission` in state `declined` is block `status_declined`.
- **An artwork that omits `faces`** still counts as 1, with warn `faces_not_declared`.
- **Output scan, public folder:** a private-looking key name is a finding; integers of 9 or more digits are findings
  except under `seed`, `bytes`, `width`, `height`, `asaId`; any file type other than `.json`, `.webp`, `.png` is a
  finding. Hash exemptions apply only to exactly 64 (or 16, for digests) lowercase hex characters.
- **Archives must account for every byte.** Entries must tile the file from offset 0 to the central directory, and
  the end record must end the file with no comment, else block `source_unreferenced_bytes` (`where`: front,
  between, before_directory, after_directory, after_end, comment). A ZIP with a comment, a self-extracting stub or
  a second archive in front is refused.
- **An image that is not a master or a listed reference is refused by its hash, without decoding it.** The run's
  time limit is checked before each decode and each derivative (`limit_seconds`); one decode in progress can
  overrun it.
- **Signature files:** metadata other than an ICC profile is warn `signature_carries_private_metadata`; bytes after
  the end of the image are block `signature_trailing_bytes`.
- **Copied web images** (`--allow-missing-masters`): warn `copied_derivative_picture_not_compared` (up to 0.3.0
  `copied_derivative_pixel_data_not_examined`) and a fixed note.
  Whether they show the approved artwork is not examined; such a run is never to be published.
- **`copy_needs_approval`** now names what it covers: `{"description": true|false, "altTexts": count}`.
- **`verify-output`** prints only the four statuses this tool writes, cross-checks the record against the hashed
  review files (`record_contradicts_issues`, `record_contradicts_source_hashes`), and says "files intact", not
  "verified". `PREPARATION.json` itself is not covered by a hash.
- **`--run-label`** refuses the words minted, released, published, live, verified, ready and "approved for".
- **No tracebacks:** an output folder that cannot be made is refusal `output_unwritable` (exit 2); Ctrl-C prints one
  line and exits 130 with the record left at `STARTED`; `--limits` on a pipe, device or symlink is refused.

Web adapter (section 8)
- Success is counted only on the card's `cardready` event. A host that is not in a document is refused
  (`host_not_connected`). A `carderror` after success switches back to the plain image, `status()` becomes
  `failed` and `retry()` is available; `options.onStatus` reports each change.
- `validateCatalog` bounds: title 200 UTF-16 units, alt 600, series, version and approvedVersion 64 each, collection
  name and artist 48, ids 64 (`catalog_text_too_long`); named properties on the arrays are refused.
- The review page's failure text is true in both cases (plain artwork shown, or not loaded either).

Tests
- Browser harness: any WebSocket is recorded as an outside request; the page sources are scanned for WebSocket,
  EventSource, sendBeacon, RTCPeerConnection, importScripts, `ws:` and `wss:`. WebRTC and preconnect are still not
  observed.
- "The card is shown" is checked on the composited page (a screenshot of the card compared with its own canvas),
  not only on the element's box.

Known and left as it is
- An end record that says 1 entry while the directory holds 2 is accepted: every byte is accounted for and every
  entry is read.
- Member names with invisible or direction-changing characters are accepted; they are never printed or written.
- Nested archives are judged by file extension only.
- `tools/serve.py` serves a symlink inside the public folder that points at a dot-file in the same folder.

A9. Version 0.4.0: repairs after an independent AI review (ChatGPT, 28 Dec 2026) and Mark's repair handoff of the
same day. Its reports and the log of the repairs are kept with the first collection's package. That review is not
a qualified security audit. Where this section disagrees with anything above, this section is what the code does.

Signature files (R1; replaces "reported and not stripped" in sections 6 and 7, and the signature line of A8)
- Nothing but picture may ride along in a signature. Any metadata container is block
  `signature_carries_private_metadata`; bytes after the image are block `signature_trailing_bytes`; bytes after the
  compressed picture inside a PNG's IDAT are block `signature_bytes_after_picture_data`.
- Beyond metadata, `images.extra_parts` asks what every part of the file is for; anything the picture does not need is
  block `signature_not_only_picture`, with fixed words naming the parts. PNG: only IHDR, sRGB, gAMA, a colour profile,
  IDAT and IEND, each at its exact size, in order and with a right checksum, no empty chunk, and the compressed picture
  must unpack to exactly the size the header calls for. So a palette PNG, or one with a resolution (`pHYs`) chunk, is refused too: export it as plain RGBA.
  WebP: only the chunks a still picture needs, in order, reserved bytes zero, and the picture data must stop decoding
  to the same picture when its last 6 bytes are left off. Two places decoders never show are looked at as well: the
  unused channels of compressed transparency must be empty, and the margin that fills a lossy picture up to whole
  16-pixel blocks must be like the edge it repeats (within 30 levels, root mean square; pure noise reached 21). Real encoders
  left at most 3 bytes to spare there (2 real signature files and 360 files made to measure it). The whole check refuses none of
  the first collection's 96 web images, its signature files, or 2,640 files made for it.
- An approved profile's own text (often a maker's copyright line) is not searched; canaries search every byte.
- The one exception is a colour profile the manifest approves by hash: optional `colorProfileSha256` on a signature,
  the SHA-256 of the profile container's payload (for a PNG that includes the profile's free-text name). A profile
  that is not named, or is another one, is block `signature_color_profile_not_approved` with the hash found.
- The tool never cleans an approved mark. A cleaned copy is another file: its own name, hash and approval.
- The output scan no longer excuses `public/artists/`, and it looks at the pictures embedded in presets in the same
  way. Findings: `not_bare`, `not_only_picture`, `color_profile_not_approved`, the id of any text pattern found in a
  readable run of 20 or more characters anywhere in a picture file, and `readable_text` for a varied run of 32 or more. Runs of fewer than 5 different characters are left out: flat
  pictures compress to such runs.
- This finds what programs and people leave in files, and the plainer ways of hiding something on purpose. It cannot
  promise that a deliberately crafted picture carries no message. Known ways that remain: up to 5 surplus bytes in each
  of three places of a WebP, surplus in the further data partitions some lossy WebP files have, data hidden in how a
  picture is compressed (its codes, helper pictures, empty blocks) or in the lengths of a PNG's IDAT chunks, and anything
  that is part of the picture, such as faint drawing or colour under fully transparent pixels. Against that, only
  knowing where a file comes from helps: a signature is approved by its exact hash.

Completion (R2)
- The outcome of a run is written to `review/run-result.json` (`cozmc-run-result/1`: status, issue counts, release
  blockers, and the findings of the scan of the written folder) before the hash list is made, so the list covers it.
- `verify-output` accepts a complete status only when the record itself shows no privacy finding, no blocking issue
  and no internal error (`record_contradicts_itself`), and agrees with `run-result.json`
  (`record_contradicts_run_result`) and with the hashed issue list, counts included (`record_contradicts_issues`).
- A folder made by 0.3.0 has no `run-result.json` and does not verify with 0.4.0 (`review_file_unreadable`). Use the
  version that made it, or prepare again.
- A run that goes wrong inside leaves `review/run-failed.json`, which the hash list does not know, so the folder does
  not verify whatever is typed into its record. One window is left: a run killed in the instant after its hash list
  and before its final record says STARTED and does not verify, but writing that one record by hand would make it
  verify. Its contents had passed every check by then.
- Everything else in `PREPARATION.json` (`runLabel`, `counts`, `notes`, times, `inputs`, the versions, any key added
  to it) is covered by no hash and is not checked.
- This finds a folder whose parts disagree. It does not prove who made it: whoever can rewrite every file and hash in
  a folder can make a consistent one. Only a hash kept somewhere else, such as the delivered archive's, answers that.

Comparing earlier web images with the masters (R3; replaces the first rule in A8)
- The averages pass when BOTH fixed floors are met (28 dB, 26 dB at the edge), or when BOTH measures are at least as
  good as this tool's own derivative of the same master at the same width. No slack. Mixing one of each is not a
  pass. A pass by the second route is warn `prior_derivative_passed_relative_floor`: a person looks.
- A height one pixel off is accepted, because programs round a scaled height differently; each picture is then measured
  at its own size. A comparison that cannot be made is block `prior_derivative_not_comparable`.
- An EXIF orientation in an earlier image is ignored; the image is compared as stored, and never published.
- Averages miss small changes, so `images.local_difference` also compares square by square (at most 48 squares a
  side): in no square may the mean squared error plus 4 be more than 3 times that of the tool's own derivative plus 4
  (`pipeline.MAX_LOCAL_DIFFERENCE`); above it is block `prior_derivative_differs_locally`. Transparency counts too.
- Why 3: measured on the first collection's twelve masters. The 48
  genuine images score 1.0 to 1.48. With one eye or forehead mark painted out (39 points on 13 faces, both faces of the one picture with two, 4 widths: 156 trials) the lowest is 5.87. Honest but weaker encodings score up to 4.4, so some are refused:
  the numbers cannot tell a weaker copy from a small edit, and leaving the image out costs nothing. This limit fits
  one collection's detailed paintings; it is not a universal figure, and a change smaller than those tried, or one
  in an area this tool itself encodes badly, can still pass.
- Earlier images are only ever compared. No byte of them is used when a master is present. The masters' SHA-256
  remains the only check of identity.

Supported runtimes
- Python 3.11 to 3.14 with Pillow 10.3 or later (tested with 12.3.0 and 13.0.0); Node 22 for the JavaScript tests. Version 0.3.0 claimed 3.11 but refused every
  ZIP there as unreadable: 3.11's zipfile reads the end of a file without giving a size, which the capped reader did
  not accept. Fixed, with the same cap (found while testing this repair, not by the independent review). Two tests accept two exact answers because
  Python's own modules differ between releases: which code refuses one ZIP64 oddity, and which body answers a
  request with an impossible HTTP version. Both still require the refusal.
