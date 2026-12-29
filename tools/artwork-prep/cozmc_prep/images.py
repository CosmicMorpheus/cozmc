"""Image checks and web derivatives.

Every input here is treated as hostile bytes. The type comes from the file's
signature, never from a name. Dimensions are read from the header and capped
before Pillow may decode. Metadata containers are found by walking the file's
own structure, and only their sizes are reported, never their contents.
"""
from __future__ import annotations

import base64
import contextlib
import hashlib
import io
import math
import re
import struct
import threading
import warnings
import zlib
from dataclasses import dataclass

from PIL import Image, ImageChops, ImageCms, ImageFile, ImageMath, ImageStat

from .codes import PrepError

if not hasattr(ImageMath, "lambda_eval"):
    # Said at once: found out later, it would look like a fault of the pictures being compared.
    raise ImportError("cozmc-artwork-prep needs Pillow 10.3 or later")

PNG = "image/png"
WEBP = "image/webp"
JPEG = "image/jpeg"
SVG = "image/svg+xml"

METADATA_KEYS = ("exif", "icc", "xmp", "text", "c2pa", "iptc", "comment", "time", "other")

_PILLOW_FORMAT = {PNG: "PNG", WEBP: "WEBP", JPEG: "JPEG"}

# SVG is text: an optional UTF-8 BOM, white space, XML declaration, comments
# and DOCTYPE, then the root element. Only the start of the file is looked at.
# The repeats are possessive (no backtracking): a run of comments must not cost exponential time.
_SVG_START = re.compile(
    rb"\A(?:\xef\xbb\xbf)?\s*+(?:<\?xml[^>]*+>\s*+)?+(?:<!--.*?-->\s*+|<!DOCTYPE[^>]*+>\s*+)*+<svg[\s>/]", re.S)
_SVG_WINDOW = 4096

# Markers used by the structure walks for what is not a chunk or segment.
_TAIL = "tail"        # bytes after the end of the image, or bytes the walk could not read
_BROKEN = "broken"    # the structure stopped before its proper end

# A real image has a few thousand chunks at most. The cap bounds the time a
# hostile file made of millions of tiny chunks can cost.
_MAX_PARTS = 1_000_000

# PNG chunks that are image structure or fixed-layout rendering hints, with the most bytes each can
# hold. Each belongs in a file once; a repeat or an oversized one is carrying something else.
# IDAT (pixel data) repeats and has no set size.
_PNG_PLAIN = {b"IHDR": 13, b"PLTE": 768, b"IEND": 0, b"pHYs": 9, b"gAMA": 4, b"cHRM": 32, b"sRGB": 1,
              b"sBIT": 4, b"bKGD": 6, b"tRNS": 256, b"hIST": 512, b"cICP": 4, b"mDCV": 24, b"cLLI": 8}
_PNG_METADATA = {b"tEXt": "text", b"zTXt": "text", b"iTXt": "text", b"eXIf": "exif", b"iCCP": "icc",
                 b"caBX": "c2pa", b"tIME": "time"}
_PNG_ANIMATION = frozenset({b"acTL", b"fcTL", b"fdAT"})

_WEBP_PLAIN = frozenset({b"VP8 ", b"VP8L", b"VP8X", b"ALPH"})      # image structure, each once
_WEBP_METADATA = {b"EXIF": "exif", b"XMP ": "xmp", b"ICCP": "icc"}
_WEBP_ANIMATION = frozenset({b"ANIM", b"ANMF"})

_JPEG_NO_LENGTH = frozenset({0x01, 0xD8, *range(0xD0, 0xD8)})       # TEM, SOI, RST0-RST7
_JPEG_SOF = frozenset(range(0xC0, 0xD0)) - {0xC4, 0xC8, 0xCC}      # not DHT, JPG, DAC
_JPEG_FILL = re.compile(rb"\xff+")
# Inside scan data 0xFF is followed by 0x00 (a stuffed byte) or a restart marker; anything else ends the scan.
_JPEG_SCAN_END = re.compile(rb"\xff[^\x00\xd0-\xd7\xff]")
_JPEG_XMP_IDS = (b"http://ns.adobe.com/xap/1.0/\x00", b"http://ns.adobe.com/xmp/extension/\x00")
# Every extra scan of a progressive JPEG costs a pass over the whole picture, however few bytes it
# takes. Real encoders write about ten; a file with more than this is refused before decoding.
_MAX_JPEG_SCANS = 64
_JFIF_FIXED = 14      # "JFIF\0", version, units, densities, thumbnail size: more than this is a thumbnail
_ADOBE_FIXED = 12     # "Adobe", version, two flag words, colour transform

# Pillow's limits are process-wide settings, so decoding is done by one caller at a time.
_PILLOW_LOCK = threading.RLock()

# One master is measured against several smaller pictures in a row, and decoding it is most of the work,
# so the last large picture decoded is kept: (the bytes object itself, its ImageInfo, its Pillow image).
# It is recognised by being the very same object, never by a hash or a name, and nothing here changes it.
_LARGE_PIXELS = 4_000_000
_last_large = None


@dataclass
class ImageInfo:
    media_type: str
    width: int
    height: int
    mode: str
    has_alpha: bool
    fully_opaque: bool | None     # None when the pixels were not decoded
    frames: int
    metadata: dict[str, int]      # container name -> total bytes; names only, never contents


def sniff_media_type(data) -> str | None:
    """Media type by signature: PNG, WebP, JPEG, SVG (text sniff), else None."""
    head = bytes(data[:16])
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return PNG
    if head.startswith(b"\xff\xd8\xff"):
        return JPEG
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return WEBP
    if _SVG_START.match(bytes(data[:_SVG_WINDOW])):
        return SVG
    return None


def _png_parts(data):
    """Yield (type, payload offset, payload size) for each PNG chunk up to IEND."""
    total = len(data)
    pos = 8
    while pos + 12 <= total:                     # length, type and CRC always take 12 bytes
        size = int.from_bytes(data[pos:pos + 4], "big")
        end = pos + 12 + size
        if end > total:
            break
        tag = bytes(data[pos + 4:pos + 8])
        yield tag, pos + 8, size
        pos = end
        if tag == b"IEND":
            if pos < total:
                yield _TAIL, pos, total - pos
            return
    if pos < total:
        yield _TAIL, pos, total - pos
    yield _BROKEN, total, 0


def _jpeg_parts(data):
    """Yield (marker code, payload offset, payload size) for each JPEG segment up to EOI."""
    total = len(data)
    pos = 2
    while pos < total and data[pos] == 0xFF:
        start = pos
        pos = _JPEG_FILL.match(data, pos).end()  # a marker may be padded with extra 0xFF bytes
        if pos >= total:
            pos = start
            break
        code = data[pos]
        pos += 1
        if code == 0xD9:                         # EOI
            if pos < total:
                yield _TAIL, pos, total - pos
            return
        if code in _JPEG_NO_LENGTH:
            continue
        size = int.from_bytes(data[pos:pos + 2], "big")
        if code == 0x00 or pos + 2 > total or size < 2 or pos + size > total:
            pos = start
            break
        yield code, pos + 2, size - 2
        pos += size
        if code == 0xDA:                         # SOS: compressed scan data runs to the next real marker
            found = _JPEG_SCAN_END.search(data, pos)
            pos = found.start() if found else total
    if pos < total:
        yield _TAIL, pos, total - pos
    yield _BROKEN, total, 0


def _webp_parts(data):
    """Yield (FourCC, payload offset, payload size) for each chunk inside the RIFF container."""
    total = len(data)
    end = 8 + int.from_bytes(data[4:8], "little")
    broken = end > total or end < 12
    end = max(12, min(end, total))
    pos = 12
    while pos < end:
        size = int.from_bytes(data[pos + 4:pos + 8], "little")
        if pos + 8 + size > end:
            broken = True
            break
        yield bytes(data[pos:pos + 4]), pos + 8, size
        pos = min(end, pos + 8 + size + (size & 1))      # chunks are padded to an even length
    if pos < total:
        yield _TAIL, pos, total - pos
    if broken:
        yield _BROKEN, total, 0


_WALKERS = {PNG: _png_parts, JPEG: _jpeg_parts, WEBP: _webp_parts}


def _parts(data, media_type):
    """Walk the container, giving up (as broken) on a file with an absurd number of parts."""
    for count, part in enumerate(_WALKERS[media_type](data)):
        if count >= _MAX_PARTS:
            yield _TAIL, part[1], len(data) - part[1]
            yield _BROKEN, len(data), 0
            return
        yield part


def _jpeg_bucket(data, code, offset, size) -> tuple[str | None, int]:
    """Which metadata key a JPEG segment counts towards, and how many of its bytes."""
    start = bytes(data[offset:offset + 40])
    if code == 0xE0:                             # APP0: the plain JFIF header is image structure
        if start.startswith(b"JFIF\x00"):
            return "other", max(0, size - _JFIF_FIXED)
        return "other", size                     # JFXX thumbnails and anything else
    if code == 0xE1:
        if start.startswith(b"Exif\x00\x00"):
            return "exif", size
        return ("xmp" if start.startswith(_JPEG_XMP_IDS) else "other"), size
    if code == 0xE2:
        return ("icc" if start.startswith(b"ICC_PROFILE\x00") else "other"), size
    if code == 0xEB:
        return "c2pa", size
    if code == 0xED:
        return "iptc", size
    if code == 0xEE:                             # APP14: Adobe's colour transform flag is image structure
        if start.startswith(b"Adobe"):
            return "other", max(0, size - _ADOBE_FIXED)
        return "other", size
    if 0xE0 <= code <= 0xEF:
        return "other", size
    if code == 0xFE:
        return "comment", size
    return None, 0                               # tables, frame and scan headers


def _survey(data, media_type) -> tuple[dict[str, int], bool, bool]:
    """One pass over the container: metadata sizes, animation seen, structure broken or refused."""
    sizes = dict.fromkeys(METADATA_KEYS, 0)
    animated = broken = False
    scans = 0
    seen = set()
    for tag, offset, size in _parts(data, media_type):
        if tag == _BROKEN:
            broken = True
        elif tag == _TAIL:
            sizes["other"] += size
        elif media_type == PNG:
            if tag in _PNG_ANIMATION:
                animated = True
            if tag in _PNG_METADATA:
                sizes[_PNG_METADATA[tag]] += size
            elif tag != b"IDAT" and (tag in seen or size > _PNG_PLAIN.get(tag, -1)):
                sizes["other"] += size
            seen.add(tag)
        elif media_type == WEBP:
            if tag in _WEBP_ANIMATION or (tag == b"VP8X" and size >= 1 and data[offset] & 0x02):
                animated = True
            if tag in _WEBP_METADATA:
                sizes[_WEBP_METADATA[tag]] += size
            elif tag not in _WEBP_PLAIN or tag in seen:
                sizes["other"] += size
            seen.add(tag)
        else:
            scans += tag == 0xDA
            key, counted = _jpeg_bucket(data, tag, offset, size)
            if key is not None:
                sizes[key] += counted
    return sizes, animated, broken or scans > _MAX_JPEG_SCANS


def _raster_type(data) -> str:
    """The sniffed raster type, or the coded error for anything else."""
    if not isinstance(data, (bytes, bytearray)):
        raise TypeError("image data must be bytes")
    media_type = sniff_media_type(data)
    if media_type is None:
        raise PrepError("image_unrecognized")
    if media_type == SVG:
        raise PrepError("image_not_raster")
    return media_type


def scan_metadata(data) -> dict[str, int]:
    """Bytes held by each metadata container (every key of METADATA_KEYS, 0 when absent).

    Bytes after the end of the image, and bytes of a damaged structure that
    could not be walked, count as ``other``: such a file is never ``bare``.
    The inside of the pixel-data chunks themselves is not examined here (see ``extra_parts``).
    """
    return _survey(data, _raster_type(data))[0]


def _webp_dimensions(data) -> tuple[int, int] | None:
    tag = bytes(data[12:16])
    body = bytes(data[20:30])
    if len(body) < (5 if tag == b"VP8L" else 10):
        return None
    if tag == b"VP8 ":                           # lossy: 3-byte frame tag, start code, 14-bit sizes
        if body[0] & 1 or body[3:6] != b"\x9d\x01\x2a":
            return None
        width, height = (v & 0x3FFF for v in struct.unpack_from("<HH", body, 6))
    elif tag == b"VP8L":                         # lossless: signature byte, then 14+14 bits of size minus one
        bits = int.from_bytes(body[1:5], "little")
        if body[0] != 0x2F or bits >> 29:
            return None
        width, height = (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    elif tag == b"VP8X":                         # extended: flags, reserved, 24-bit canvas size minus one
        width = int.from_bytes(body[4:7], "little") + 1
        height = int.from_bytes(body[7:10], "little") + 1
    else:
        return None
    return (width, height) if width and height else None


def header_dimensions(data) -> tuple[int, int] | None:
    """(width, height) from the PNG IHDR, WebP VP8/VP8L/VP8X or JPEG SOFn header, without decoding."""
    media_type = sniff_media_type(data)
    if media_type == PNG:
        if len(data) < 24 or bytes(data[8:16]) != b"\x00\x00\x00\x0dIHDR":
            return None
        width, height = struct.unpack_from(">II", data, 16)
        return (width, height) if 0 < width < 2**31 and 0 < height < 2**31 else None
    if media_type == WEBP:
        return _webp_dimensions(data)
    if media_type == JPEG:
        for code, offset, size in _parts(data, JPEG):
            if code in _JPEG_SOF and size >= 5:  # precision, height, width
                height, width = struct.unpack_from(">HH", data, offset + 1)
                return (width, height) if width and height else None
            if code in (0xDA, _TAIL, _BROKEN):   # no frame header before the scan data
                return None
    return None


@contextlib.contextmanager
def _pillow_limits(max_pixels):
    """Hold Pillow to ``max_pixels`` and strict decoding for the length of the block."""
    with _PILLOW_LOCK:
        saved = Image.MAX_IMAGE_PIXELS, ImageFile.LOAD_TRUNCATED_IMAGES
        Image.MAX_IMAGE_PIXELS = max_pixels
        ImageFile.LOAD_TRUNCATED_IMAGES = False
        try:
            with warnings.catch_warnings():
                # Pillow's other warnings can quote what it read from the file, so they are not shown.
                warnings.simplefilter("ignore")
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                yield
        finally:
            Image.MAX_IMAGE_PIXELS, ImageFile.LOAD_TRUNCATED_IMAGES = saved


def _settle_png_colour_key(img, data):
    """Put right, or refuse, a PNG colour key (tRNS on grey or RGB) that Pillow would misapply."""
    key = img.info.get("transparency")
    depth, colour_type = data[24], data[25]
    if colour_type == 0 and depth in (2, 4) and isinstance(key, int):
        # Pillow scales 2- and 4-bit grey samples to 8 bits but leaves the key unscaled.
        top = (1 << depth) - 1
        img.info["transparency"] = (key & top) * 255 // top
    elif colour_type == 2 and depth == 16 and key is not None:
        # Pillow keeps 8 of the 16 bits, so the key can no longer be matched exactly.
        raise PrepError("image_decode_failed", reason="png_16bit_colour_key")


def _alpha_channel(img):
    """The image's transparency as an 'L' image, or None when it carries none."""
    if img.mode.startswith("I;16"):
        # Pillow ignores a 16-bit grey colour key when it converts, so the key is applied here.
        key = img.info.get("transparency")
        if not isinstance(key, int):
            return None
        return img.convert("I").point([0 if value == key else 255 for value in range(65536)], "L")
    if "A" in img.getbands():
        return img.getchannel("A")
    if "transparency" in img.info:               # a palette's alpha entries, or a colour key
        return img.convert("RGBA").getchannel("A")
    return None


def _decode(data, max_pixels, decode):
    """Check a raster image and open it with Pillow. Returns (ImageInfo, Pillow image)."""
    global _last_large
    if not isinstance(max_pixels, int) or isinstance(max_pixels, bool) or max_pixels < 1:
        raise ValueError("max_pixels must be a positive integer")
    last = _last_large
    if decode and last is not None and last[0] is data and last[1].width * last[1].height <= max_pixels:
        return last[1], last[2]
    media_type = _raster_type(data)
    size = header_dimensions(data)
    if size is None:
        raise PrepError("image_header_invalid")
    if size[0] * size[1] > max_pixels:
        raise PrepError("image_too_many_pixels")
    metadata, animated, broken = _survey(data, media_type)
    if animated:
        raise PrepError("image_animated_unsupported")
    if broken:
        raise PrepError("image_decode_failed")
    keep = decode and isinstance(data, bytes) and size[0] * size[1] >= _LARGE_PIXELS
    if keep:
        _last_large = last = None                # before decoding, so that two are never held at once
    with _pillow_limits(max_pixels):
        try:
            # Only the decoder for the sniffed type is allowed to look at the bytes.
            img = Image.open(io.BytesIO(data), formats=[_PILLOW_FORMAT[media_type]])
            frames = getattr(img, "n_frames", 1)
            if frames != 1:
                raise PrepError("image_animated_unsupported")
            if img.size != size:
                raise PrepError("image_header_invalid")
            fully_opaque = None
            if decode:
                img.load()
                if media_type == PNG:
                    _settle_png_colour_key(img, data)
                alpha = _alpha_channel(img)
                fully_opaque = alpha is None or alpha.getextrema()[0] == 255
            has_alpha = "A" in img.getbands() or "transparency" in img.info
            info = ImageInfo(media_type, size[0], size[1], img.mode, has_alpha, fully_opaque, frames, metadata)
        except PrepError:
            raise
        except (Image.DecompressionBombError, Image.DecompressionBombWarning):
            raise PrepError("image_too_many_pixels") from None
        except Exception:
            # Pillow raises many types on damaged input; none of their messages is passed on.
            raise PrepError("image_decode_failed") from None
    if keep:
        _last_large = (data, info, img)
    return info, img


def forget_large() -> None:
    """Let go of the kept picture (up to some 70 MB for a 4096-pixel master)."""
    global _last_large
    _last_large = None


def probe(data, *, max_pixels, decode=True) -> ImageInfo:
    """Identify and check an image. Raises PrepError with one of:

    image_unrecognized, image_not_raster (SVG), image_header_invalid,
    image_too_many_pixels, image_animated_unsupported, image_decode_failed.
    With ``decode=False`` the pixels are not decoded and ``fully_opaque`` is None.
    """
    return _decode(data, max_pixels, decode)[0]


def without_color_profile(data) -> bytes:
    """The file with its colour profile's bytes blanked, for searching the rest."""
    media_type = _raster_type(data)
    blanked = bytearray(data)
    for tag, offset, size in _parts(data, media_type):
        if media_type == PNG and tag == b"iCCP" or media_type == WEBP and tag == b"ICCP":
            blanked[offset:offset + size] = bytes(size)
    return bytes(blanked)


def color_profile_sha256(data) -> str | None:
    """SHA-256 over the payload of every colour-profile container of an image, or None without one.

    The whole payload is hashed as it sits in the file (for a PNG that includes the profile's free-text
    name), so approving this hash approves every byte a colour profile brings along.
    """
    media_type = _raster_type(data)
    found = hashlib.sha256()
    any_profile = False
    for tag, offset, size in _parts(data, media_type):
        if tag in (_BROKEN, _TAIL):
            continue
        if media_type == PNG:
            is_profile = _PNG_METADATA.get(tag) == "icc"
        elif media_type == WEBP:
            is_profile = _WEBP_METADATA.get(tag) == "icc"
        else:
            is_profile = _jpeg_bucket(data, tag, offset, size)[0] == "icc"
        if is_profile:
            any_profile = True
            found.update(bytes(data[offset:offset + size]))
    return found.hexdigest() if any_profile else None


# What a published picture may be made of (``extra_parts``). Everything else is refused, whatever its size: an
# empty chunk still has a four-letter name, and a legal chunk that the picture does not use can hold anything.
_PNG_NEEDED = {b"IHDR": 13, b"sRGB": 1, b"gAMA": 4}
_PNG_KNOWN = frozenset({*_PNG_PLAIN, *_PNG_METADATA, *_PNG_ANIMATION, b"IDAT", b"sPLT", b"iDOT"})
_WEBP_ORDER = (b"VP8X", b"ICCP", b"ALPH", b"VP8 ", b"VP8L")
_PNG_CHANNELS = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
_PNG_ADAM7 = ((0, 0, 8, 8), (4, 0, 8, 8), (0, 4, 4, 8), (2, 0, 4, 4), (0, 2, 2, 4), (1, 0, 2, 2), (0, 1, 1, 2))
# How many bytes are taken off the end of WebP picture data to see whether they were needed. Real encoders
# leave up to 3 bytes that are not (docs/SPEC.md, A9), so up to 5 surplus bytes go unnoticed.
_WEBP_CUT = 6
# How far, in root-mean-square levels, the unseen margin of a lossy WebP may be from the edge it repeats. Pure
# noise saved at the lowest qualities reaches 21, two real signature files 0; readable writing there is far above 30.
_OUTSIDE_LIMIT = 30


def _png_inflated_size(data) -> int | None:
    """How many bytes the picture data of a PNG must inflate to, from its IHDR; None for an impossible one."""
    width, height, depth, colour, compression, filtering, interlace = struct.unpack_from(">IIBBBBB", data, 16)
    if colour not in _PNG_CHANNELS or interlace not in (0, 1) or compression or filtering:
        return None
    bits = depth * _PNG_CHANNELS[colour]
    passes = _PNG_ADAM7 if interlace else ((0, 0, 1, 1),)
    total = 0
    for x, y, across, down in passes:
        columns, rows = (width - x + across - 1) // across, (height - y + down - 1) // down
        if columns > 0 and rows > 0:
            total += rows * (1 + (columns * bits + 7) // 8)
    return total


def _png_extra_parts(data) -> set:
    found, seen, stage = set(), set(), 0
    stream, inflated = zlib.decompressobj(), 0
    expected = _png_inflated_size(data)
    for tag, offset, size in _parts(data, PNG):
        if tag in (_TAIL, _BROKEN):
            found.add("bytes_after_the_image" if tag == _TAIL else "broken_structure")
            continue
        # Every chunk ends in a checksum that decoders largely ignore: four free bytes unless it is right.
        if zlib.crc32(data[offset - 4:offset + size]) != int.from_bytes(data[offset + size:offset + size + 4], "big"):
            return found | {"chunk_checksum"}
        if tag == b"IDAT":
            if stage > 1:
                found.add("chunk_order")
            if not size:
                return found | {"chunk_empty"}
            stage = 1
            chunk = bytes(data[offset:offset + size])
            while chunk and not stream.eof:
                try:
                    inflated += len(stream.decompress(chunk, 1 << 20))
                except zlib.error:
                    return found | {"picture_data_unreadable"}
                if expected is None or inflated > expected:
                    return found | {"picture_data_too_long"}
                chunk = stream.unused_data if stream.eof else stream.unconsumed_tail
            if chunk:
                return found | {"bytes_after_the_picture_data"}
        elif tag == b"IEND":
            if size:
                found.add("chunk_IEND")
        else:
            if stage:
                found.add("chunk_order")
            value = int.from_bytes(data[offset:offset + size], "big") if size <= 4 else 0
            if (_PNG_NEEDED.get(tag, -1) != size and tag != b"iCCP" or tag in seen
                    or tag == b"sRGB" and value > 3 or tag == b"gAMA" and not 0 < value <= 1_000_000):
                # At the first one: a file made of a million odd chunks must not take long.
                return found | {"chunk_" + (tag.decode("ascii") if tag in _PNG_KNOWN else "unknown")}
        if tag != b"IDAT":
            if stage == 1:
                stage = 2
            seen.add(tag)
    if not stream.eof or inflated != expected:
        found.add("picture_data_unfinished")
    return found


def _webp_pixels(data, max_pixels):
    """The decoded RGBA bytes of a WebP, or None when it does not decode."""
    with _pillow_limits(max_pixels):
        try:
            img = Image.open(io.BytesIO(data), formats=["WEBP"])
            img.load()
            return img.size, img.convert("RGBA").tobytes()
        except Exception:
            return None


def _webp_file(chunks) -> bytes:
    body = b"".join(tag + len(payload).to_bytes(4, "little") + payload + b"\x00" * (len(payload) & 1)
                    for tag, payload in chunks)
    return b"RIFF" + (len(body) + 4).to_bytes(4, "little") + b"WEBP" + body


def _hidden_channels(payload, size, max_pixels) -> bool:
    """Compressed transparency is a lossless picture of which decoders use green only. Real encoders leave
    red and blue at 0 and its own alpha at 255; anything else is a second picture nobody is shown."""
    header = b"\x2f" + (size[0] - 1 | size[1] - 1 << 14).to_bytes(4, "little")
    picture = _webp_pixels(_webp_file([(b"VP8L", header + payload[1:])]), max_pixels)
    if picture is None:
        return True
    pixels = picture[1]
    return any(pixels[0::4]) or any(pixels[2::4]) or min(pixels[3::4]) != 255


def _outside_the_frame(payload, max_pixels) -> bool:
    """A lossy picture is stored in whole blocks of 16 pixels, and what lies beyond its edge is never shown.
    Real encoders repeat the edge there; True when something quite different is there."""
    width, height = struct.unpack_from("<HH", payload, 6)
    full = -(-width // 16) * 16, -(-height // 16) * 16
    if full == (width, height):
        return False
    grown = _webp_pixels(_webp_file([(b"VP8 ", payload[:6] + struct.pack("<HH", *full) + payload[10:])]), max_pixels)
    if grown is None:
        return True
    shown = Image.frombytes("RGBA", full, grown[1]).convert("RGB")
    expected, beyond = shown.copy(), Image.new("L", full, 255)
    beyond.paste(0, (0, 0, width, height))
    if full[0] > width:
        expected.paste(expected.crop((width - 1, 0, width, full[1])).resize((full[0] - width, full[1])), (width, 0))
    if full[1] > height:
        expected.paste(expected.crop((0, height - 1, full[0], height)).resize((full[0], full[1] - height)), (0, height))
    squares = ImageStat.Stat(ImageChops.difference(shown, expected), beyond)
    return max(total / count for total, count in zip(squares.sum2, squares.count)) > _OUTSIDE_LIMIT ** 2


def _webp_extra_parts(data, max_pixels) -> set:
    found, chunks = set(), []
    for tag, offset, size in _parts(data, WEBP):
        if tag in (_TAIL, _BROKEN):
            found.add("bytes_after_the_image" if tag == _TAIL else "broken_structure")
            continue
        if size & 1 and data[offset + size:offset + size + 1] != b"\x00":
            found.add("padding")
        if tag not in _WEBP_ORDER:
            found.add("chunk_" + (tag.decode("ascii").strip() if tag in _WEBP_METADATA or tag in _WEBP_ANIMATION else "unknown"))
        chunks.append((tag, bytes(data[offset:offset + size])))
    tags = [tag for tag, _ in chunks]
    allowed = ([b"VP8 "], [b"VP8L"], [b"VP8X", b"VP8 "], [b"VP8X", b"VP8L"], [b"VP8X", b"ALPH", b"VP8 "])
    if [tag for tag in tags if tag != b"ICCP"] not in allowed or tags.count(b"ICCP") > 1:
        found.add("chunk_order")
    if found:
        return found
    parts = dict(chunks)
    if b"VP8X" in parts:
        head = parts[b"VP8X"]
        flags = (0x20 if b"ICCP" in parts else 0) | (0x10 if b"ALPH" in parts else 0)
        # A lossless picture may or may not set the transparency flag; every other bit is spoken for.
        if len(head) != 10 or head[1:4] != b"\x00\x00\x00" or head[0] & ~(0x10 if b"VP8L" in parts else 0) != flags & ~(
                0x10 if b"VP8L" in parts else 0) or tags[0] != b"VP8X" or b"ICCP" in parts and tags[1] != b"ICCP":
            found.add("chunk_VP8X")
    elif b"ICCP" in parts:
        found.add("chunk_order")
    # The picture data has no end mark, so ask the decoder: if the last bytes can be left off and the very
    # same picture comes out, they were not part of it. The same for the first of a lossy picture's two parts.
    whole = _webp_pixels(data, max_pixels)
    if whole is None:
        return found | {"picture_data_unreadable"}
    trials = []
    for index, (tag, payload) in enumerate(chunks):
        if tag == b"ALPH" and payload[:1] and payload[0] & 0xC0:
            found.add("chunk_ALPH")
        if tag == b"ALPH" and payload[:1] and payload[0] & 3 == 0:          # stored as it is: the size is known
            if len(payload) != 1 + whole[0][0] * whole[0][1]:
                found.add("bytes_after_the_picture_data")
        elif tag == b"ALPH" and _hidden_channels(payload, whole[0], max_pixels):
            found.add("hidden_channels")
        elif tag in (b"ALPH", b"VP8 ", b"VP8L") and len(payload) > _WEBP_CUT:
            trials.append((index, tag, payload[:-_WEBP_CUT]))
        if tag == b"VP8 " and len(payload) > 10:
            if payload[7] & 0xC0 or payload[9] & 0xC0:                       # a scaling hint nobody uses
                found.add("chunk_VP8")
            elif _outside_the_frame(payload, max_pixels):
                found.add("picture_outside_the_frame")
            head = int.from_bytes(payload[:3], "little")
            first = head >> 5
            if _WEBP_CUT < first <= len(payload) - 10:
                shorter = (head & 31 | (first - _WEBP_CUT) << 5).to_bytes(3, "little")
                trials.append((index, tag, shorter + payload[3:10 + first - _WEBP_CUT] + payload[10 + first:]))
    for index, tag, payload in trials:
        if _webp_pixels(_webp_file(chunks[:index] + [(tag, payload)] + chunks[index + 1:]), max_pixels) == whole:
            found.add("bytes_after_the_picture_data")
    return found


def extra_parts(data, *, max_pixels) -> list[str]:
    """What a PNG or WebP holds besides the parts its picture needs, as fixed words; empty when nothing.

    Stricter than ``bare``: it asks what each byte is for, not how much metadata there is. A colour profile
    is left out, because it is judged by its hash (``color_profile_sha256``). A JPEG is never clear here.
    It finds what programs and people leave in files, and the plainer ways of hiding something on purpose. It
    cannot see anything drawn into the picture itself, colour under transparent pixels included, nor data hidden
    in how the picture is compressed or cut into chunks.
    """
    media_type = _raster_type(data)
    if media_type == PNG:
        return sorted(_png_extra_parts(data))
    if media_type == WEBP:
        return sorted(_webp_extra_parts(data, max_pixels))
    return ["format"]


def bytes_after_pixels(data) -> int:
    """How many bytes a PNG's IDAT chunks hold after its compressed picture ends. Decoders skip them,
    so they are a place to carry something that is not picture. 0 for other formats, whose picture
    data has no such end mark this module can read."""
    if _raster_type(data) != PNG:
        return 0
    stream = zlib.decompressobj()
    extra = 0
    try:
        for tag, offset, size in _parts(data, PNG):
            if tag != b"IDAT":
                continue
            chunk = bytes(data[offset:offset + size])
            while chunk and not stream.eof:
                stream.decompress(chunk, 1 << 20)           # in steps of 1 MiB; the output is not kept
                chunk = stream.unused_data if stream.eof else stream.unconsumed_tail
            extra += len(chunk)
    except zlib.error:
        raise PrepError("image_decode_failed") from None
    return extra


def bare(info) -> bool:
    """True when no metadata container carries bytes."""
    return all(size == 0 for size in info.metadata.values())


def _srgb(img):
    """The picture as 8-bit 'RGB' in sRGB, without its alpha.

    An embedded ICC profile is applied. A profile that cannot be used (damaged,
    or for another colour model than the pixels) is dropped and the values are
    taken as they are.
    """
    if img.mode.startswith("I;16"):
        # Pillow would clip 16-bit grey to 255 instead of scaling it.
        base = img.convert("I").point([(value * 255 + 32767) // 65535 for value in range(65536)], "L")
    elif img.mode in ("RGB", "L", "CMYK"):
        base = img
    else:
        base = img.convert("RGBA").convert("RGB")    # palette, 1-bit and alpha modes
    profile = img.info.get("icc_profile")
    if profile:
        # A grey image may carry a grey profile or, against the PNG rules, an RGB one.
        for candidate in ((base, base.convert("RGB")) if base.mode == "L" else (base,)):
            try:
                return ImageCms.profileToProfile(candidate, ImageCms.ImageCmsProfile(io.BytesIO(profile)),
                                                 ImageCms.createProfile("sRGB"), outputMode="RGB")
            except (ImageCms.PyCMSError, OSError, ValueError, TypeError):
                continue
    return base.convert("RGB")


def _exif_orientation(img) -> int:
    """The EXIF orientation Pillow can read, 1 (upright) when there is none."""
    try:
        value = img.getexif().get(0x0112, 1)
    except Exception:
        return 1
    return value if value in range(1, 9) else 1


def make_derivative(data, width, *, quality=82, max_pixels) -> bytes:
    """A bare lossy WebP of the full frame at ``width`` pixels wide. Never crops, never upscales."""
    if not isinstance(width, int) or isinstance(width, bool) or width < 1:
        raise ValueError("width must be a positive integer")
    if not isinstance(quality, int) or isinstance(quality, bool) or not 0 <= quality <= 100:
        raise ValueError("quality must be an integer from 0 to 100")
    info, img = _decode(data, max_pixels, True)
    if width > info.width:
        raise PrepError("derivative_upscale_refused")
    size = (width, max(1, round(info.height * width / info.width)))
    with _pillow_limits(max_pixels):
        if _exif_orientation(img) != 1:
            # Viewers turn such an image; a derivative without the tag would show it another way up.
            raise PrepError("derivative_orientation_unsupported")
        try:
            out = _srgb(img)
            if not info.fully_opaque:
                out.putalpha(_alpha_channel(img))
            # Pillow resamples RGBA on premultiplied colour, so hidden pixels do not bleed into edges.
            out = out.resize(size, Image.Resampling.LANCZOS)
            out.info = {}
            buffer = io.BytesIO()
            out.save(buffer, "WEBP", lossless=False, quality=quality, method=6, exif=b"", icc_profile=b"", xmp=b"")
        except Exception:
            raise PrepError("derivative_encode_failed") from None
    result = buffer.getvalue()
    check = probe(result, max_pixels=max_pixels)
    if check.media_type != WEBP or (check.width, check.height) != size:
        raise PrepError("derivative_encode_failed")
    if not bare(check):
        raise PrepError("derivative_not_bare")
    return result


def _comparable(img):
    """sRGB pixels for comparison; transparency is flattened onto black so hidden colour does not count."""
    rgb = _srgb(img)
    alpha = _alpha_channel(img)
    if alpha is None:
        return rgb
    return Image.composite(rgb, Image.new("RGB", rgb.size), alpha)


def _psnr(squares, samples) -> float:
    """Peak signal-to-noise ratio in dB for 8-bit samples, capped at 99.0 (identical images)."""
    if squares == 0:
        return 99.0
    return min(99.0, 10 * math.log10(255 * 255 * samples / squares))


def consistency(master, derivative, *, max_pixels) -> dict:
    """Compare a derivative with its master: {"sizeMatch", "psnr", "edgePsnr"}.

    The master is resized to the derivative's size (LANCZOS) and RGB is compared
    over the whole image and over the outer 4% border, where a crop would show.
    ``sizeMatch`` is True when the derivative's height is within one pixel of the
    master's height scaled to the derivative's width.
    """
    master_info, master_img = _decode(master, max_pixels, True)
    derived_info, derived_img = _decode(derivative, max_pixels, True)
    width, height = derived_info.width, derived_info.height
    with _pillow_limits(max_pixels):
        try:
            reference = _comparable(master_img)
            if reference.size != (width, height):
                reference = reference.resize((width, height), Image.Resampling.LANCZOS)
            difference = ImageChops.difference(reference, _comparable(derived_img))
            border_x, border_y = max(1, round(width * 0.04)), max(1, round(height * 0.04))
            border = Image.new("L", (width, height), 255)
            if width > 2 * border_x and height > 2 * border_y:
                border.paste(0, (border_x, border_y, width - border_x, height - border_y))
            whole = ImageStat.Stat(difference)
            edge = ImageStat.Stat(difference, border)
            psnr = _psnr(sum(whole.sum2), sum(whole.count))
            edge_psnr = _psnr(sum(edge.sum2), sum(edge.count))
        except Exception:
            raise PrepError("image_decode_failed") from None
    size_match = abs(height * master_info.width - master_info.height * width) <= master_info.width
    return {"sizeMatch": size_match, "psnr": psnr, "edgePsnr": edge_psnr}


# The local comparison: the picture is cut into at most this many squares a side, none under 8 pixels.
LOCAL_GRID = 48
_LOCAL_CELL = 8
# Added to both errors before dividing, in squared 8-bit levels: a flat area that both encoders got
# almost exactly right must not count as a large relative difference.
_LOCAL_FLOOR = 4.0


def _local_errors(reference, candidate, grid) -> list[float]:
    """Mean squared error of each square of a grid, taking the worse of colour and transparency."""
    difference = ImageChops.difference(reference, candidate)
    r, g, b, a = (band.convert("F") for band in difference.split())
    colour = ImageMath.lambda_eval(lambda v: (v["r"] * v["r"] + v["g"] * v["g"] + v["b"] * v["b"]) / 3, r=r, g=g, b=b)
    clear = ImageMath.lambda_eval(lambda v: v["a"] * v["a"], a=a)
    cells = [image.resize(grid, Image.Resampling.BOX).tobytes() for image in (colour, clear)]
    count = grid[0] * grid[1]
    return [max(pair) for pair in zip(*(struct.unpack(f"={count}f", cell) for cell in cells))]


def local_difference(master, candidate, own, *, max_pixels) -> float:
    """How much worse than ``own`` a candidate is in its worst small area, both measured against the
    master: 1.0 means no worse anywhere, 6.0 means six times the squared error somewhere.

    Averages over a whole picture hide a small change (a missing eye barely moves them). This looks
    square by square, so a change confined to one of them stands out. ``own`` is this tool's own
    derivative of the same master, which shows how hard each area is to encode. Transparency counts
    like colour. Heights may differ by one pixel, because programs round a scaled height differently: each
    is then measured at its own size. Raises PrepError("local_comparison_impossible") for other sizes.
    """
    pictures = [_decode(data, max_pixels, True)[1] for data in (master, candidate, own)]
    with _pillow_limits(max_pixels):
        try:
            flat = []
            for picture in pictures:
                alpha = _alpha_channel(picture)
                rgba = _comparable(picture).convert("RGBA")
                rgba.putalpha(alpha if alpha is not None else Image.new("L", picture.size, 255))
                flat.append(rgba)
            reference, first, second = flat
            if first.width != second.width or abs(first.height - second.height) > 1:
                raise PrepError("local_comparison_impossible")
            grid = tuple(max(1, min(LOCAL_GRID, side // _LOCAL_CELL)) for side in second.size)
            scaled = {size: reference if reference.size == size else reference.resize(size, Image.Resampling.LANCZOS)
                      for size in {first.size, second.size}}
            pairs = zip(_local_errors(scaled[first.size], first, grid), _local_errors(scaled[second.size], second, grid))
            return max((theirs + _LOCAL_FLOOR) / (ours + _LOCAL_FLOOR) for theirs, ours in pairs)
        except PrepError:
            raise
        except Exception:
            raise PrepError("image_decode_failed") from None


def data_uri(data, media_type) -> str:
    """``data:<type>;base64,…`` for a raster image. The type is a fixed choice, never free text."""
    if media_type not in _PILLOW_FORMAT:
        raise ValueError("data URIs are made for PNG, WebP and JPEG only")
    return f"data:{media_type};base64,{base64.b64encode(data).decode('ascii')}"
