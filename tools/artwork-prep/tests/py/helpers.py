"""Shared builders for the pipeline tests: a complete SYNTHETIC collection in a temp folder.

Everything here is generated: pattern images, a transparent mark as the signature, a manifest, a
masters ZIP, an approval checksum list, prior derivatives and a stand-in renderer kit. No supplied
artwork is ever read. Tests change the pieces (``collection.manifest`` is a plain dict) and call the
``write_*`` methods again.
"""
import hashlib
import io
import json
import os
import subprocess
import sys
import zipfile

from PIL import Image, ImageDraw, ImageFilter

from cozmc_prep import images
from cozmc_prep.manifest import SIGNS
from cozmc_prep.pipeline import Inputs

TOOL_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PREP = os.path.join(TOOL_ROOT, "prep.py")
WIDTHS = (48, 96)
MAX_PIXELS = 64_000_000


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_sha256(path: str) -> str:
    with open(path, "rb") as handle:
        return sha256(handle.read())


def append_bytes(path: str, data: bytes) -> None:
    with open(path, "ab") as handle:
        handle.write(data)


def pattern_image(index: int, size: int = 256) -> Image.Image:
    """An opaque RGB test picture that is visibly different for every index: smooth colour ramps whose
    directions depend on the index, grey bands in the middle, and a different grey block in each
    corner (so a crop, a flip or a swapped picture shows up at the edges). It is kept soft, so that an
    honest small lossy copy stays well above the consistency thresholds."""
    first, second, third = index % 3, (index // 3) % 3, (index // 9) % 2

    def ramp(kind, x, y):
        return 40 + 11 * (x, y, 15 - x)[kind]

    small = Image.new("RGB", (16, 16))
    small.putdata([(ramp(first, x, y), ramp(second, x, y), ramp((first + second + third) % 3, y, x))
                   for y in range(16) for x in range(16)])
    image = small.resize((size, size), Image.Resampling.BICUBIC)
    draw = ImageDraw.Draw(image)
    band = size // 8
    for stripe in range(index % 4 + 1):
        top = size // 4 + stripe * band
        level = (index * 53 + stripe * 60) % 160 + 60
        draw.rectangle([size * 3 // 8, top, size * 5 // 8, top + band // 2], fill=(level, level, level))
    block = size // 4
    corners = [(0, 0), (size - block, 0), (0, size - block), (size - block, size - block)]
    for number, (left, top) in enumerate(corners):
        level = (index * 21 + number * 55) % 160 + 60
        draw.rectangle([left, top, left + block - 1, top + block - 1], fill=(level, level, level))
    return image.filter(ImageFilter.GaussianBlur(size / 128))


def png_bytes(image: Image.Image, **options) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "PNG", **options)
    return buffer.getvalue()


def signature_png() -> bytes:
    """A transparent RGBA mark: a few opaque strokes on a fully transparent ground."""
    image = Image.new("RGBA", (96, 48), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.line([(8, 40), (40, 8), (56, 36), (88, 10)], fill=(212, 175, 55, 255), width=4)
    return png_bytes(image)


def write_zip(path: str, members, *, compression=zipfile.ZIP_DEFLATED) -> None:
    """A ZIP holding (name, bytes) members with a fixed date, so the same members give the same file."""
    with zipfile.ZipFile(path, "w", compression) as archive:
        for name, data in members:
            info = zipfile.ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
            info.compress_type = compression
            info.external_attr = 0o644 << 16
            archive.writestr(info, data)


def tree_snapshot(root: str) -> dict:
    """{relative path: (kind, size, mtime_ns, sha256)} for everything under ``root``; links not followed."""
    found = {}
    for folder, dirnames, filenames in os.walk(root):
        for name in dirnames + filenames:
            full = os.path.join(folder, name)
            rel = os.path.relpath(full, root)
            status = os.lstat(full)
            if os.path.isfile(full) and not os.path.islink(full):
                with open(full, "rb") as handle:
                    found[rel] = ("file", status.st_size, status.st_mtime_ns, sha256(handle.read()))
            else:
                found[rel] = ("other", 0, status.st_mtime_ns, "")
    return found


def output_files(root: str) -> dict:
    """{relative path with '/': bytes} for every file in an output folder."""
    found = {}
    for folder, _, filenames in os.walk(root):
        for name in filenames:
            full = os.path.join(folder, name)
            with open(full, "rb") as handle:
                found[os.path.relpath(full, root).replace(os.sep, "/")] = handle.read()
    return found


def read_json(root: str, rel: str):
    with open(os.path.join(root, *rel.split("/")), "rb") as handle:
        return json.loads(handle.read().decode("utf-8"))


def run_cli(args, *, cwd=None, env=None):
    """Run the launcher as a user would: ``python3 -B prep.py ...``. Returns CompletedProcess (text)."""
    full_env = {key: value for key, value in os.environ.items() if key != "COZMC_PREP_DEBUG"}
    full_env.update(env or {})
    return subprocess.run([sys.executable, "-B", PREP, *args], cwd=cwd or TOOL_ROOT, env=full_env,
                          capture_output=True, text=True, timeout=600)


class Collection:
    """A synthetic collection on disk. ``kind`` 'zodiac-12' gives twelve artworks, one per sign;
    'open' gives ``count`` artworks without signs."""

    def __init__(self, root: str, *, kind: str = "zodiac-12", count: int = 12, size: int = 256,
                 widths=WIDTHS, with_priors: bool = False, master_images=None):
        self.root = root
        self.kind = kind
        self.size = size
        self.widths = tuple(widths)
        self.manifest_path = os.path.join(root, "manifest.json")
        self.zip_path = os.path.join(root, "masters.zip")
        self.signatures_dir = os.path.join(root, "signatures")
        self.prior_dir = os.path.join(root, "prior")
        self.checksums_path = os.path.join(root, "approved.sha256")
        self.kit_dir = os.path.join(root, "kit")
        self.signature = signature_png()

        ids = [f"sample-{sign}" for sign in SIGNS] if kind == "zodiac-12" else [f"sample-{n:02d}" for n in range(1, count + 1)]
        self.ids = ids
        # ``master_images`` lets a test supply its own (still generated) master bytes for some ids.
        self.masters = {}
        for index, artwork_id in enumerate(ids):
            supplied = (master_images or {}).get(artwork_id)
            self.masters[artwork_id] = supplied if supplied is not None else png_bytes(pattern_image(index, size))
        self.member_names = {artwork_id: f"masters/{artwork_id}-master.png" for artwork_id in ids}
        self.priors = {}        # (artwork id, width) -> bytes
        if with_priors:
            for artwork_id in ids:
                for width in self.widths:
                    self.priors[(artwork_id, width)] = images.make_derivative(
                        self.masters[artwork_id], width, quality=82, max_pixels=MAX_PIXELS)
        self.manifest = self._manifest()
        self.write_all()

    def _manifest(self) -> dict:
        artworks = []
        for index, artwork_id in enumerate(self.ids):
            entry = {"id": artwork_id}
            if self.kind == "zodiac-12":
                entry["sign"] = SIGNS[index]
            entry.update({
                "title": f"Sample Guardian {index + 1}",
                "approvedVersion": f"Test {index + 1:02d}",
                "alt": f"A generated test pattern of coloured bands and corner blocks, number {index + 1}.",
                "faces": 1,
                "master": {"sha256": sha256(self.masters[artwork_id]), "bytes": len(self.masters[artwork_id])},
            })
            if self.priors:
                entry["priorDerivatives"] = [
                    {"width": width, "file": f"{artwork_id}-{width}.webp",
                     "sha256": sha256(self.priors[(artwork_id, width)]), "bytes": len(self.priors[(artwork_id, width)])}
                    for width in self.widths]
            artworks.append(entry)
        return {
            "schema": "cozmc-collection-manifest/1",
            "collection": {"id": "sample-prints", "name": "Sample Prints", "series": "Sample Series", "version": "V1",
                           "kind": self.kind, "artist": {"id": "tester", "name": "TESTER"}},
            "masters": {"mediaType": "image/png", "width": self.size, "height": self.size, "alpha": "opaque"},
            "derivatives": {"widths": list(self.widths), "quality": 82},
            "signatures": [{"id": "mark-gold", "file": "mark-gold.png", "sha256": sha256(self.signature),
                            "tone": "gold", "useOn": "dark"}],
            "selectedSignature": "mark-gold",
            "status": {
                "artworkApproval": {"state": "reported_approved", "evidence": "record A-1"},
                "signatureSelection": {"state": "pending", "evidence": None},
            },
            "artworks": artworks,
        }

    # -- writing the pieces ----------------------------------------------------------------------------

    def write_all(self) -> None:
        self.write_manifest()
        self.write_zip()
        self.write_signatures()
        self.write_checksums()
        self.write_kit()
        self.write_priors()

    def write_manifest(self) -> None:
        with open(self.manifest_path, "w", encoding="utf-8") as handle:
            json.dump(self.manifest, handle, indent=2, ensure_ascii=False)

    def zip_members(self) -> list:
        """The ordinary source: the masters plus a note that is not an image."""
        return [("README.md", b"Synthetic masters for a test.\n")] + [
            (self.member_names[artwork_id], self.masters[artwork_id]) for artwork_id in self.ids]

    def write_zip(self, members=None, *, compression=zipfile.ZIP_DEFLATED) -> None:
        if os.path.exists(self.zip_path):
            os.remove(self.zip_path)
        write_zip(self.zip_path, self.zip_members() if members is None else members, compression=compression)

    def write_signatures(self) -> None:
        os.makedirs(self.signatures_dir, exist_ok=True)
        with open(os.path.join(self.signatures_dir, "mark-gold.png"), "wb") as handle:
            handle.write(self.signature)

    def write_checksums(self, hashes=None) -> None:
        if hashes is None:
            hashes = [(sha256(self.masters[artwork_id]), self.member_names[artwork_id]) for artwork_id in self.ids]
        with open(self.checksums_path, "w", encoding="utf-8") as handle:
            handle.writelines(f"{value}  {name}\n" for value, name in hashes)

    def write_kit(self) -> None:
        os.makedirs(os.path.join(self.kit_dir, "assets"), exist_ok=True)
        for name in ("cozmc-card.js", "galaxy.js", "nebula.js"):
            with open(os.path.join(self.kit_dir, name), "w", encoding="utf-8") as handle:
                handle.write(f"// stand-in for {name}\n")
        with open(os.path.join(self.kit_dir, "assets", "logo.png"), "wb") as handle:
            handle.write(png_bytes(pattern_image(40, 32)))

    def write_priors(self) -> None:
        if not self.priors:
            return
        os.makedirs(self.prior_dir, exist_ok=True)
        for (artwork_id, width), data in self.priors.items():
            with open(os.path.join(self.prior_dir, f"{artwork_id}-{width}.webp"), "wb") as handle:
                handle.write(data)

    def set_prior(self, artwork_id: str, width: int, data: bytes) -> None:
        """Replace one prior derivative, in the folder and in the manifest (hash and size)."""
        self.priors[(artwork_id, width)] = data
        artwork = self.manifest["artworks"][self.ids.index(artwork_id)]
        for entry in artwork["priorDerivatives"]:
            if entry["width"] == width:
                entry.update(sha256=sha256(data), bytes=len(data))
        self.write_priors()
        self.write_manifest()

    def set_master(self, artwork_id: str, data: bytes) -> None:
        """Replace one master everywhere: manifest hash and size, the ZIP and the checksum list."""
        self.masters[artwork_id] = data
        artwork = self.manifest["artworks"][self.ids.index(artwork_id)]
        artwork["master"] = {"sha256": sha256(data), "bytes": len(data)}
        self.write_manifest()
        self.write_zip()
        self.write_checksums()

    # -- pointing a run at it --------------------------------------------------------------------------

    def inputs(self, **changes) -> Inputs:
        values = {"manifest": self.manifest_path, "source": self.zip_path, "signatures": self.signatures_dir,
                  "approval_checksums": self.checksums_path, "kit": self.kit_dir}
        if self.priors:
            values["prior_derivatives"] = self.prior_dir
        values.update(changes)
        return Inputs(**values)

    def cli_args(self, *, source=True) -> list:
        args = ["--manifest", self.manifest_path, "--signatures", self.signatures_dir,
                "--approval-checksums", self.checksums_path, "--kit", self.kit_dir]
        if source:
            args += ["--source", self.zip_path]
        if self.priors:
            args += ["--prior-derivatives", self.prior_dir]
        return args
