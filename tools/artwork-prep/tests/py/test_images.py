"""Unit tests for cozmc_prep.images.

Every input is synthetic: generated patterns encoded in memory, and PNG, JPEG
and WebP structures built or altered by hand. No artwork and no file is read.
"""
import base64
import dataclasses
import hashlib
import io
import json
import random
import struct
import time
import unittest
import zlib
from unittest import mock

from PIL import Image, ImageChops, ImageCms, ImageDraw, ImageFile, PngImagePlugin

from cozmc_prep import images
from cozmc_prep.codes import PrepError

CAP = 4_000_000
CANARY = "CANARY-7f3a-private-note"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
CORNERS = {"tl": (230, 30, 30), "tr": (30, 200, 30), "bl": (30, 30, 230), "br": (240, 220, 30)}


def encode(img, fmt, **options) -> bytes:
    buffer = io.BytesIO()
    img.save(buffer, fmt, **options)
    return buffer.getvalue()


def pixels(data):
    return Image.open(io.BytesIO(data)).convert("RGBA")


def pattern(width, height):
    """Smooth gradients with a distinct coloured block in each corner."""
    down = Image.linear_gradient("L").resize((width, height))
    across = Image.linear_gradient("L").rotate(90).resize((width, height))
    rings = Image.radial_gradient("L").resize((width, height))
    img = Image.merge("RGB", (across, down, rings))
    draw = ImageDraw.Draw(img)
    bw, bh = max(1, width // 6), max(1, height // 6)
    draw.rectangle((0, 0, bw - 1, bh - 1), fill=CORNERS["tl"])
    draw.rectangle((width - bw, 0, width - 1, bh - 1), fill=CORNERS["tr"])
    draw.rectangle((0, height - bh, bw - 1, height - 1), fill=CORNERS["bl"])
    draw.rectangle((width - bw, height - bh, width - 1, height - 1), fill=CORNERS["br"])
    return img


def png_chunk(tag, payload=b"") -> bytes:
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload))


def raw_png(width, height, depth, colour_type, rows, extra=b"") -> bytes:
    """A PNG from raw filtered scanlines, for bit depths Pillow does not write."""
    header = struct.pack(">IIBBBBB", width, height, depth, colour_type, 0, 0, 0)
    return (PNG_SIGNATURE + png_chunk(b"IHDR", header) + extra + png_chunk(b"IDAT", zlib.compress(rows))
            + png_chunk(b"IEND"))


def short_stream_png() -> bytes:
    """A PNG whose chunks are all whole but whose compressed pixel stream stops half way."""
    rows = b"".join(b"\x00" + bytes((x * 7 + y * 13) % 256 for x in range(96 * 3)) for y in range(96))
    stream = zlib.compress(rows)
    header = struct.pack(">IIBBBBB", 96, 96, 8, 2, 0, 0, 0)
    return (PNG_SIGNATURE + png_chunk(b"IHDR", header) + png_chunk(b"IDAT", stream[:len(stream) // 2])
            + png_chunk(b"IEND"))


def png_with(data, chunk) -> bytes:
    """Insert a chunk straight after IHDR (which always ends at byte 33)."""
    return data[:33] + chunk + data[33:]


def jpeg_segment(code, payload) -> bytes:
    return b"\xff" + bytes([code]) + struct.pack(">H", len(payload) + 2) + payload


def jpeg_with(data, segment) -> bytes:
    """Insert a segment straight after SOI."""
    return data[:2] + segment + data[2:]


def webp_with(data, tag, payload) -> bytes:
    """Append a RIFF chunk and correct the RIFF size."""
    body = data[12:] + tag + struct.pack("<I", len(payload)) + payload + bytes(len(payload) & 1)
    return b"RIFF" + struct.pack("<I", len(body) + 4) + b"WEBP" + body


def exif_bytes(description=CANARY, orientation=None) -> bytes:
    exif = Image.Exif()
    exif[0x010E] = description
    if orientation is not None:
        exif[0x0112] = orientation
    return exif.tobytes()


def srgb_profile() -> bytes:
    return ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()


def linear_profile() -> bytes:
    """A minimal ICC v2 RGB profile: sRGB primaries with a linear tone curve."""
    def fixed(value):
        return struct.pack(">i", round(value * 65536))

    def xyz(x, y, z):
        return b"XYZ " + bytes(4) + fixed(x) + fixed(y) + fixed(z)

    curve = b"curv" + bytes(8)                   # zero entries: identity (linear)
    tags = [(b"rXYZ", xyz(0.4360, 0.2225, 0.0139)), (b"gXYZ", xyz(0.3851, 0.7169, 0.0971)),
            (b"bXYZ", xyz(0.1431, 0.0606, 0.7141)), (b"wtpt", xyz(0.9642, 1.0, 0.8249)),
            (b"rTRC", curve), (b"gTRC", curve), (b"bTRC", curve)]
    table, body = struct.pack(">I", len(tags)), b""
    first = 128 + 4 + 12 * len(tags)
    for name, payload in tags:
        table += name + struct.pack(">II", first + len(body), len(payload))
        body += payload + bytes(-len(payload) % 4)
    header = (struct.pack(">I", 128 + len(table) + len(body)) + bytes(4) + bytes.fromhex("02100000")
              + b"mntrRGB XYZ " + bytes(12) + b"acsp" + bytes(28) + fixed(0.9642) + fixed(1.0) + fixed(0.8249)
              + bytes(48))
    return header + table + body


def double_sof_jpeg() -> bytes:
    """A 64x64 JPEG with an extra frame header in front that claims 8x8."""
    data = encode(pattern(64, 64), "JPEG")
    at = data.index(b"\xff\xc0")
    fake = jpeg_segment(0xC0, b"\x08" + struct.pack(">HH", 8, 8) + b"\x03\x01\x22\x00\x02\x11\x01\x03\x11\x01")
    return data[:at] + fake + data[at:]


class CodeAssertions(unittest.TestCase):
    def assertCode(self, code, function, *args, **kwargs):
        with self.assertRaises(PrepError) as caught:
            function(*args, **kwargs)
        self.assertEqual(caught.exception.code, code)
        return caught.exception


class SniffTests(unittest.TestCase):
    def test_raster_signatures(self):
        img = pattern(40, 30)
        self.assertEqual(images.sniff_media_type(encode(img, "PNG")), "image/png")
        self.assertEqual(images.sniff_media_type(encode(img, "JPEG")), "image/jpeg")
        self.assertEqual(images.sniff_media_type(encode(img, "WEBP")), "image/webp")

    def test_svg_text_sniff(self):
        for text in (b"<svg xmlns='http://www.w3.org/2000/svg'/>",
                     b"\xef\xbb\xbf  \n<?xml version='1.0'?>\n<svg>",
                     b"<?xml version='1.0'?><!-- made by hand --><!DOCTYPE svg PUBLIC 'x' 'y'>\n<svg\twidth='1'>",
                     b"\n\n<svg/>"):
            self.assertEqual(images.sniff_media_type(text), "image/svg+xml", text)

    def test_svg_sniff_does_not_backtrack(self):
        comments = b"<!---->" * 580
        started = time.monotonic()
        self.assertIsNone(images.sniff_media_type(comments + b"x"))
        self.assertIsNone(images.sniff_media_type(b"<?xml" + b" a='?'" * 600 + b"x"))
        self.assertIsNone(images.sniff_media_type(b" \n" * 2000 + b"<!DOCTYPE" + b" svg" * 500))
        self.assertEqual(images.sniff_media_type(comments[:3500] + b"<svg>"), "image/svg+xml")
        self.assertLess(time.monotonic() - started, 1.0)

    def test_unknown_content(self):
        for data in (b"", b"plain text, not an image", b"<html><svg></svg></html>", b"<svgx>", b"GIF89a" + bytes(20),
                     b"RIFF\x00\x00\x00\x00WAVEfmt ", b"\x89PNG\r\n", b"\xff\xd8", bytes(64)):
            self.assertIsNone(images.sniff_media_type(data), data)

    def test_extension_is_never_consulted(self):
        # There is no name parameter at all: a text file "named .png" is just these bytes.
        self.assertIsNone(images.sniff_media_type(b"I am cover.png, honest"))


class HeaderDimensionTests(unittest.TestCase):
    def test_png(self):
        self.assertEqual(images.header_dimensions(encode(Image.new("RGB", (301, 207)), "PNG")), (301, 207))

    def test_png_needs_ihdr_first_and_real_sizes(self):
        good = encode(Image.new("RGB", (5, 4)), "PNG")
        self.assertIsNone(images.header_dimensions(PNG_SIGNATURE + png_chunk(b"IDAT", bytes(13)) + good[33:]))
        self.assertIsNone(images.header_dimensions(good[:20]))
        zero = PNG_SIGNATURE + png_chunk(b"IHDR", struct.pack(">IIBBBBB", 0, 4, 8, 2, 0, 0, 0))
        self.assertIsNone(images.header_dimensions(zero))
        huge = PNG_SIGNATURE + png_chunk(b"IHDR", struct.pack(">IIBBBBB", 2**31, 4, 8, 2, 0, 0, 0))
        self.assertIsNone(images.header_dimensions(huge))

    def test_jpeg_baseline_and_progressive(self):
        img = pattern(123, 77)
        baseline = encode(img, "JPEG")
        progressive = encode(img, "JPEG", progressive=True)
        self.assertIn(b"\xff\xc0", baseline)
        self.assertIn(b"\xff\xc2", progressive)
        self.assertEqual(images.header_dimensions(baseline), (123, 77))
        self.assertEqual(images.header_dimensions(progressive), (123, 77))

    def test_jpeg_every_frame_marker(self):
        frame = b"\x08" + struct.pack(">HH", 33, 77) + b"\x01\x01\x11\x00"
        for code in range(0xC0, 0xD0):
            data = b"\xff\xd8" + jpeg_segment(code, frame) + b"\xff\xd9"
            expected = None if code in (0xC4, 0xC8, 0xCC) else (77, 33)
            self.assertEqual(images.header_dimensions(data), expected, hex(code))

    def test_jpeg_skips_tables_that_look_like_frames(self):
        decoy = b"\x08" + struct.pack(">HH", 9999, 9999) + b"\x01\x01\x11\x00"
        frame = b"\x08" + struct.pack(">HH", 20, 10) + b"\x01\x01\x11\x00"
        data = (b"\xff\xd8" + jpeg_segment(0xE1, b"Exif\x00\x00" + b"\xff\xc0" + decoy * 40)
                + jpeg_segment(0xC4, decoy) + jpeg_segment(0xC8, decoy) + jpeg_segment(0xCC, decoy)
                + b"\xff\xff\xff" + jpeg_segment(0xC1, frame)[1:] + b"\xff\xd9")
        self.assertEqual(images.header_dimensions(data), (10, 20))

    def test_jpeg_without_frame_header(self):
        scan = jpeg_segment(0xDA, b"\x01\x01\x00\x00\x3f\x00")
        frame = jpeg_segment(0xC0, b"\x08" + struct.pack(">HH", 20, 10) + b"\x01\x01\x11\x00")
        self.assertIsNone(images.header_dimensions(b"\xff\xd8" + scan + b"\x12\x34" + frame + b"\xff\xd9"))
        self.assertIsNone(images.header_dimensions(b"\xff\xd8\xff\xd9"))
        self.assertIsNone(images.header_dimensions(b"\xff\xd8\xff\xc0\x00"))
        zero = jpeg_segment(0xC0, b"\x08" + struct.pack(">HH", 0, 10) + b"\x01\x01\x11\x00")
        self.assertIsNone(images.header_dimensions(b"\xff\xd8" + zero + b"\xff\xd9"))

    def test_webp_lossy_lossless_extended(self):
        lossy = encode(pattern(300, 157), "WEBP", quality=80)
        lossless = encode(pattern(300, 157), "WEBP", lossless=True)
        extended = encode(pattern(301, 203), "WEBP", quality=80, icc_profile=srgb_profile())
        self.assertEqual((lossy[12:16], lossless[12:16], extended[12:16]), (b"VP8 ", b"VP8L", b"VP8X"))
        self.assertEqual(images.header_dimensions(lossy), (300, 157))
        self.assertEqual(images.header_dimensions(lossless), (300, 157))
        self.assertEqual(images.header_dimensions(extended), (301, 203))

    def test_webp_largest_sizes(self):
        def riff(tag, body):
            chunk = tag + struct.pack("<I", len(body)) + body
            return b"RIFF" + struct.pack("<I", len(chunk) + 4) + b"WEBP" + chunk
        vp8l = riff(b"VP8L", b"\x2f" + struct.pack("<I", 16382 | (16383 << 14)) + bytes(5))
        vp8x = riff(b"VP8X", bytes(4) + (2**24 - 1).to_bytes(3, "little") + (99).to_bytes(3, "little"))
        vp8 = riff(b"VP8 ", bytes(3) + b"\x9d\x01\x2a" + struct.pack("<HH", 0xC000 | 640, 0x4000 | 480))
        self.assertEqual(images.header_dimensions(vp8l), (16383, 16384))
        self.assertEqual(images.header_dimensions(vp8x), (2**24, 100))
        self.assertEqual(images.header_dimensions(vp8), (640, 480))      # the two scale bits are not size

    def test_webp_bad_headers(self):
        good = encode(pattern(30, 20), "WEBP", quality=80)
        self.assertIsNone(images.header_dimensions(good[:24]))
        self.assertIsNone(images.header_dimensions(good[:23] + b"\x00" + good[24:]))     # start code damaged
        self.assertIsNone(images.header_dimensions(good[:12] + b"JUNK" + good[16:]))
        lossless = encode(pattern(30, 20), "WEBP", lossless=True)
        self.assertIsNone(images.header_dimensions(lossless[:20] + b"\x00" + lossless[21:]))

    def test_other_content(self):
        for data in (b"", b"text", b"<svg width='10' height='10'/>"):
            self.assertIsNone(images.header_dimensions(data))


class ProbeTests(CodeAssertions):
    def test_rgb_in_each_format(self):
        img = pattern(64, 48)
        for fmt, media_type in (("PNG", "image/png"), ("JPEG", "image/jpeg"), ("WEBP", "image/webp")):
            info = images.probe(encode(img, fmt), max_pixels=CAP)
            self.assertEqual((info.media_type, info.width, info.height, info.mode), (media_type, 64, 48, "RGB"), fmt)
            self.assertEqual((info.has_alpha, info.fully_opaque, info.frames), (False, True, 1), fmt)
            self.assertTrue(images.bare(info), fmt)

    def test_rgba_with_partial_alpha(self):
        img = pattern(64, 48).convert("RGBA")
        img.putalpha(Image.linear_gradient("L").resize((64, 48)))
        for fmt in ("PNG", "WEBP"):
            info = images.probe(encode(img, fmt), max_pixels=CAP)
            self.assertEqual((info.mode, info.has_alpha, info.fully_opaque), ("RGBA", True, False), fmt)

    def test_rgba_with_one_clear_pixel(self):
        img = pattern(64, 48).convert("RGBA")
        img.putpixel((63, 47), (1, 2, 3, 254))
        info = images.probe(encode(img, "PNG"), max_pixels=CAP)
        self.assertEqual((info.has_alpha, info.fully_opaque), (True, False))

    def test_rgba_fully_255(self):
        img = pattern(64, 48).convert("RGBA")
        for fmt in ("PNG", "WEBP"):
            options = {"lossless": True, "exact": True} if fmt == "WEBP" else {}
            info = images.probe(encode(img, fmt, **options), max_pixels=CAP)
            self.assertTrue(info.fully_opaque, fmt)
        self.assertTrue(images.probe(encode(img, "PNG"), max_pixels=CAP).has_alpha)

    def test_palette_with_trns(self):
        img = Image.new("P", (16, 16), 1)
        img.putpalette([0, 0, 0, 255, 0, 0, 0, 255, 0])
        clear = images.probe(encode(img, "PNG", transparency=bytes([255, 90, 255])), max_pixels=CAP)
        self.assertEqual((clear.mode, clear.has_alpha, clear.fully_opaque), ("P", True, False))
        # the palette entry with alpha is not used by any pixel
        unused = images.probe(encode(img, "PNG", transparency=bytes([0, 255, 255])), max_pixels=CAP)
        self.assertEqual((unused.has_alpha, unused.fully_opaque), (True, True))
        plain = images.probe(encode(img, "PNG"), max_pixels=CAP)
        self.assertEqual((plain.has_alpha, plain.fully_opaque), (False, True))

    def test_grayscale(self):
        info = images.probe(encode(Image.radial_gradient("L"), "PNG"), max_pixels=CAP)
        self.assertEqual((info.mode, info.has_alpha, info.fully_opaque), ("L", False, True))
        info = images.probe(encode(Image.radial_gradient("L"), "JPEG"), max_pixels=CAP)
        self.assertEqual((info.mode, info.fully_opaque), ("L", True))
        info = images.probe(encode(Image.radial_gradient("L").convert("LA"), "PNG"), max_pixels=CAP)
        self.assertEqual((info.mode, info.has_alpha, info.fully_opaque), ("LA", True, True))

    def test_sixteen_bit(self):
        grey = raw_png(4, 2, 16, 0, (b"\x00" + struct.pack(">H", 40000) * 4) * 2)
        info = images.probe(grey, max_pixels=CAP)
        self.assertEqual((info.mode, info.width, info.height, info.fully_opaque), ("I;16", 4, 2, True))
        rgb = raw_png(4, 2, 16, 2, (b"\x00" + struct.pack(">HHH", 65535, 32768, 0) * 4) * 2)
        info = images.probe(rgb, max_pixels=CAP)
        self.assertEqual((info.mode, info.has_alpha, info.fully_opaque), ("RGB", False, True))
        rgba = raw_png(4, 2, 16, 6, (b"\x00" + struct.pack(">HHHH", 65535, 32768, 0, 300) * 4) * 2)
        info = images.probe(rgba, max_pixels=CAP)
        self.assertEqual((info.mode, info.has_alpha, info.fully_opaque), ("RGBA", True, False))

    def test_colour_keys_pillow_gets_wrong(self):
        # 16-bit grey: Pillow's own conversion ignores the key.
        rows = (b"\x00" + struct.pack(">HH", 40000, 123) * 2) * 2
        used = raw_png(4, 2, 16, 0, rows, png_chunk(b"tRNS", struct.pack(">H", 123)))
        unused = raw_png(4, 2, 16, 0, rows, png_chunk(b"tRNS", struct.pack(">H", 124)))
        self.assertEqual(images.probe(used, max_pixels=CAP).fully_opaque, False)
        self.assertEqual(images.probe(unused, max_pixels=CAP).fully_opaque, True)
        self.assertTrue(images.probe(unused, max_pixels=CAP).has_alpha)
        # 2-bit grey, samples 0 1 2 3: Pillow scales the samples but not the key.
        rows = (b"\x00" + bytes([0b00011011])) * 2
        white = raw_png(4, 2, 2, 0, rows, png_chunk(b"tRNS", struct.pack(">H", 3)))
        self.assertEqual(images.probe(white, max_pixels=CAP).fully_opaque, False)
        # 4-bit grey, samples 15 and 3; key 5 matches neither
        rows = b"\x00" + bytes([0xF3])
        self.assertEqual(images.probe(raw_png(2, 1, 4, 0, rows, png_chunk(b"tRNS", struct.pack(">H", 3))),
                                      max_pixels=CAP).fully_opaque, False)
        self.assertEqual(images.probe(raw_png(2, 1, 4, 0, rows, png_chunk(b"tRNS", struct.pack(">H", 5))),
                                      max_pixels=CAP).fully_opaque, True)
        # 8-bit RGB and grey keys work in Pillow as they are
        rows = (b"\x00" + bytes([255, 0, 0]) * 2 + bytes([1, 2, 3]) * 2) * 2
        keyed = raw_png(4, 2, 8, 2, rows, png_chunk(b"tRNS", struct.pack(">HHH", 255, 0, 0)))
        self.assertEqual(images.probe(keyed, max_pixels=CAP).fully_opaque, False)

    def test_sixteen_bit_rgb_colour_key_is_refused(self):
        rows = (b"\x00" + struct.pack(">HHH", 65535, 32768, 7) * 4) * 2
        keyed = raw_png(4, 2, 16, 2, rows, png_chunk(b"tRNS", struct.pack(">HHH", 65535, 32768, 7)))
        self.assertCode("image_decode_failed", images.probe, keyed, max_pixels=CAP)
        self.assertIsNone(images.probe(keyed, max_pixels=CAP, decode=False).fully_opaque)

    def test_cmyk_jpeg(self):
        info = images.probe(encode(pattern(40, 30).convert("CMYK"), "JPEG"), max_pixels=CAP)
        self.assertEqual((info.mode, info.has_alpha, info.fully_opaque), ("CMYK", False, True))

    def test_without_decoding(self):
        img = pattern(64, 48).convert("RGBA")
        img.putalpha(128)
        for fmt in ("PNG", "WEBP"):
            with mock.patch.object(ImageFile.ImageFile, "load", side_effect=AssertionError("decoded")):
                info = images.probe(encode(img, fmt), max_pixels=CAP, decode=False)
            self.assertEqual((info.width, info.height, info.has_alpha, info.fully_opaque), (64, 48, True, None), fmt)

    def test_pixel_cap_boundary(self):
        data = encode(Image.new("RGB", (100, 100)), "PNG")
        self.assertEqual(images.probe(data, max_pixels=10_000).width, 100)
        self.assertCode("image_too_many_pixels", images.probe, data, max_pixels=9_999)
        self.assertCode("image_too_many_pixels", images.probe, data, max_pixels=9_999, decode=False)

    def test_pixel_bomb_fails_from_the_header(self):
        header = struct.pack(">IIBBBBB", 60000, 60000, 8, 2, 0, 0, 0)
        bomb = (PNG_SIGNATURE + png_chunk(b"IHDR", header) + png_chunk(b"IDAT", zlib.compress(bytes(4096)))
                + png_chunk(b"IEND"))
        started = time.monotonic()
        with mock.patch.object(images.Image, "open", side_effect=AssertionError("Pillow was reached")):
            self.assertCode("image_too_many_pixels", images.probe, bomb, max_pixels=64_000_000)
            self.assertCode("image_too_many_pixels", images.make_derivative, bomb, 480, max_pixels=64_000_000)
            self.assertCode("image_too_many_pixels", images.consistency, bomb, bomb, max_pixels=64_000_000)
        self.assertLess(time.monotonic() - started, 1.0)

    def test_pillow_guard_catches_what_the_header_missed(self):
        # The first frame header says 8x8, the one Pillow uses says 64x64 (4096 pixels).
        data = double_sof_jpeg()
        self.assertEqual(images.header_dimensions(data), (8, 8))
        before = Image.MAX_IMAGE_PIXELS, ImageFile.LOAD_TRUNCATED_IMAGES
        self.assertCode("image_too_many_pixels", images.probe, data, max_pixels=100)       # Pillow's error
        self.assertCode("image_too_many_pixels", images.probe, data, max_pixels=3000)      # Pillow's warning
        self.assertCode("image_header_invalid", images.probe, data, max_pixels=10_000)     # sizes disagree
        self.assertCode("image_header_invalid", images.probe, data, max_pixels=10_000, decode=False)
        self.assertEqual((Image.MAX_IMAGE_PIXELS, ImageFile.LOAD_TRUNCATED_IMAGES), before)

    def test_pillow_settings_are_restored(self):
        before = Image.MAX_IMAGE_PIXELS, ImageFile.LOAD_TRUNCATED_IMAGES
        ImageFile.LOAD_TRUNCATED_IMAGES = True      # a lax setting elsewhere must not leak into a probe
        try:
            images.probe(encode(pattern(64, 64), "PNG"), max_pixels=CAP)
            Image.open(io.BytesIO(short_stream_png())).load()       # the lax setting does accept it
            self.assertCode("image_decode_failed", images.probe, short_stream_png(), max_pixels=CAP)
            self.assertTrue(ImageFile.LOAD_TRUNCATED_IMAGES)
        finally:
            ImageFile.LOAD_TRUNCATED_IMAGES = before[1]
        self.assertEqual(Image.MAX_IMAGE_PIXELS, before[0])

    def test_truncated(self):
        img = pattern(96, 96)
        png, jpeg, webp = encode(img, "PNG"), encode(img, "JPEG"), encode(img, "WEBP")
        cases = {"png half": png[:len(png) // 2], "png without IEND": png[:-12], "png cut in IEND": png[:-5],
                 "png pixel data cut, IEND kept": png[:len(png) // 2] + png[-12:],
                 "png pixel stream short inside whole chunks": short_stream_png(),
                 "jpeg half": jpeg[:len(jpeg) // 2], "jpeg without EOI": jpeg[:-2],
                 "webp half": webp[:len(webp) // 2], "webp one byte short": webp[:-1]}
        for name, data in cases.items():
            self.assertCode("image_decode_failed", images.probe, data, max_pixels=CAP)
            self.assertCode("image_decode_failed", images.make_derivative, data, 48, max_pixels=CAP)
        self.assertCode("image_header_invalid", images.probe, png[:20], max_pixels=CAP)

    def test_damaged_pixel_data(self):
        png = bytearray(encode(pattern(96, 96), "PNG"))
        at = png.index(b"IDAT") + 40
        png[at:at + 8] = bytes(8)
        self.assertCode("image_decode_failed", images.probe, bytes(png), max_pixels=CAP)

    def test_compressed_text_bombs_are_cheap_to_refuse(self):
        base = encode(pattern(40, 30), "PNG")
        bomb = zlib.compress(bytes(200 * 2**20), 9)                # 200 MiB of zeros in about 200 kB
        started = time.monotonic()
        for chunk in (png_chunk(b"zTXt", b"Comment\x00\x00" + bomb), png_chunk(b"iCCP", b"icc\x00\x00" + bomb),
                      png_chunk(b"iTXt", b"Comment\x00\x01\x00\x00\x00" + bomb)):
            self.assertCode("image_decode_failed", images.probe, png_with(base, chunk), max_pixels=CAP)
        self.assertLess(time.monotonic() - started, 2.0)

    def test_webp_canvas_that_disagrees_with_its_frame(self):
        img = pattern(40, 30).convert("RGBA")
        img.putalpha(100)
        data = bytearray(encode(img, "WEBP", quality=80))
        self.assertEqual(bytes(data[12:16]), b"VP8X")
        data[24:27] = (99).to_bytes(3, "little")                   # canvas width 100 over a 40-wide frame
        self.assertEqual(images.header_dimensions(bytes(data)), (100, 30))
        self.assertCode("image_decode_failed", images.probe, bytes(data), max_pixels=CAP)
        data[24:30] = b"\xff" * 6                                  # 16777216 x 16777216
        self.assertCode("image_too_many_pixels", images.probe, bytes(data), max_pixels=CAP)

    def test_unrecognized(self):
        for data in (b"", b"just some text in a file named cover.png\n", b"GIF89a" + bytes(40), bytes(200),
                     b"%PDF-1.7\n"):
            error = self.assertCode("image_unrecognized", images.probe, data, max_pixels=CAP)
            self.assertEqual(error.detail, {})
            self.assertCode("image_unrecognized", images.scan_metadata, data)
            self.assertCode("image_unrecognized", images.make_derivative, data, 10, max_pixels=CAP)

    def test_svg_is_not_raster(self):
        svg = b"<?xml version='1.0'?><svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'/>"
        self.assertCode("image_not_raster", images.probe, svg, max_pixels=CAP)
        self.assertCode("image_not_raster", images.probe, svg, max_pixels=CAP, decode=False)
        self.assertCode("image_not_raster", images.scan_metadata, svg)
        self.assertCode("image_not_raster", images.make_derivative, svg, 4, max_pixels=CAP)

    def test_only_the_sniffed_decoder_runs(self):
        img = pattern(20, 20)
        for fmt in ("PNG", "JPEG", "WEBP"):
            with mock.patch.object(images.Image, "open", wraps=Image.open) as opened:
                images.probe(encode(img, fmt), max_pixels=CAP)
            self.assertEqual(opened.call_args.kwargs["formats"], [fmt])
        # GIF bytes behind a PNG or JPEG signature get no decoder at all
        gif = encode(img.convert("P"), "GIF")
        for data in (PNG_SIGNATURE + gif, b"\xff\xd8\xff" + gif):
            with self.assertRaises(PrepError) as caught:
                images.probe(data, max_pixels=CAP)
            self.assertIn(caught.exception.code, ("image_header_invalid", "image_decode_failed"))

    def test_animated_webp(self):
        frames = [Image.new("RGB", (32, 32), colour) for colour in ("red", "blue", "green")]
        data = encode(frames[0], "WEBP", save_all=True, append_images=frames[1:], duration=80)
        self.assertCode("image_animated_unsupported", images.probe, data, max_pixels=CAP)
        self.assertCode("image_animated_unsupported", images.probe, data, max_pixels=CAP, decode=False)
        self.assertCode("image_animated_unsupported", images.make_derivative, data, 16, max_pixels=CAP)

    def test_pillow_frame_count_is_checked_too(self):
        # as if the container walk had missed the animation chunks
        frames = [Image.new("RGB", (32, 32), colour) for colour in ("red", "blue")]
        real = images._survey
        for fmt in ("WEBP", "PNG"):
            data = encode(frames[0], fmt, save_all=True, append_images=frames[1:], duration=80)
            with mock.patch.object(images, "_survey", lambda *args: (real(*args)[0], False, False)):
                self.assertCode("image_animated_unsupported", images.probe, data, max_pixels=CAP)

    def test_apng(self):
        frames = [Image.new("RGB", (32, 32), colour) for colour in ("red", "blue")]
        data = encode(frames[0], "PNG", save_all=True, append_images=frames[1:], duration=80)
        self.assertIn(b"acTL", data)
        self.assertCode("image_animated_unsupported", images.probe, data, max_pixels=CAP)
        self.assertCode("image_animated_unsupported", images.probe, data, max_pixels=CAP, decode=False)

    def test_animation_chunk_in_a_still_png(self):
        still = encode(Image.new("RGB", (8, 8), "red"), "PNG")
        data = png_with(still, png_chunk(b"acTL", struct.pack(">II", 1, 0)))
        self.assertCode("image_animated_unsupported", images.probe, data, max_pixels=CAP)

    def test_webp_animation_flag_alone(self):
        data = bytearray(encode(pattern(32, 32).convert("RGBA"), "WEBP", quality=80, icc_profile=srgb_profile()))
        self.assertEqual(bytes(data[12:16]), b"VP8X")
        data[20] |= 0x02
        self.assertCode("image_animated_unsupported", images.probe, bytes(data), max_pixels=CAP)

    def test_jpeg_with_a_flood_of_scans_is_refused_before_decoding(self):
        data = encode(pattern(64, 64), "JPEG", progressive=True)
        last_scan = data.rindex(b"\xff\xda")
        scan = data[last_scan:-2]
        self.assertGreater(data.count(b"\xff\xda"), 3)
        self.assertEqual(images.probe(data, max_pixels=CAP).width, 64)
        fits = data[:-2] + scan * (images._MAX_JPEG_SCANS - data.count(b"\xff\xda")) + data[-2:]
        self.assertEqual(images.probe(fits, max_pixels=CAP).width, 64)
        flood = data[:-2] + scan * 5000 + data[-2:]
        with mock.patch.object(images.Image, "open", wraps=Image.open) as opened:
            self.assertCode("image_decode_failed", images.probe, flood, max_pixels=CAP)
            self.assertCode("image_decode_failed", images.probe, fits[:-2] + scan + fits[-2:], max_pixels=CAP)
        self.assertEqual(opened.call_count, 0)

    def test_bad_arguments(self):
        data = encode(Image.new("RGB", (8, 8)), "PNG")
        for cap in (0, -1, 1.5, None, True):
            with self.assertRaises(ValueError):
                images.probe(data, max_pixels=cap)
        with self.assertRaises(TypeError):
            images.probe("not bytes", max_pixels=CAP)

    def test_bytearray_input(self):
        data = bytearray(encode(pattern(32, 32), "JPEG"))
        self.assertEqual(images.probe(data, max_pixels=CAP).width, 32)


class MetadataTests(CodeAssertions):
    def assertOnly(self, sizes, **expected):
        self.assertEqual(set(sizes), set(images.METADATA_KEYS))
        for key in images.METADATA_KEYS:
            wanted = expected.get(key, 0)
            if wanted is True:                       # present, exact size not pinned down
                self.assertGreater(sizes[key], 0, key)
            else:
                self.assertEqual(sizes[key], wanted, key)

    def assertNoValues(self, info):
        text = repr(info) + json.dumps(dataclasses.asdict(info))
        self.assertNotIn(CANARY, text)
        self.assertNotIn("CANARY", text)
        for value in info.metadata.values():
            self.assertIs(type(value), int)

    def test_clean_images_are_bare(self):
        img = pattern(40, 30)
        for fmt in ("PNG", "JPEG", "WEBP"):
            self.assertOnly(images.scan_metadata(encode(img, fmt)))
        # rendering chunks are not metadata
        with_dpi = encode(img, "PNG", dpi=(300, 300))
        self.assertIn(b"pHYs", with_dpi)
        self.assertOnly(images.scan_metadata(png_with(with_dpi, png_chunk(b"gAMA", struct.pack(">I", 45455)))))
        self.assertOnly(images.scan_metadata(encode(img, "JPEG", dpi=(300, 300))))

    def test_png_text(self):
        notes = PngImagePlugin.PngInfo()
        notes.add_text("Comment", CANARY)
        notes.add_text("Description", CANARY * 60, zip=True)
        notes.add_itxt("Title", CANARY, "en", "Title")
        data = encode(pattern(40, 30), "PNG", pnginfo=notes)
        for tag in (b"tEXt", b"zTXt", b"iTXt"):
            self.assertIn(tag, data)
        info = images.probe(data, max_pixels=CAP)
        self.assertOnly(info.metadata, text=True)
        self.assertFalse(images.bare(info))
        self.assertNoValues(info)

    def test_png_exif(self):
        data = encode(pattern(40, 30), "PNG", exif=exif_bytes())
        self.assertIn(b"eXIf", data)
        info = images.probe(data, max_pixels=CAP)
        self.assertOnly(info.metadata, exif=len(exif_bytes()) - 6)       # PNG stores it without the "Exif\0\0" lead
        self.assertNoValues(info)

    def test_png_icc(self):
        data = encode(pattern(40, 30), "PNG", icc_profile=srgb_profile())
        self.assertIn(b"iCCP", data)
        info = images.probe(data, max_pixels=CAP)
        self.assertOnly(info.metadata, icc=True)
        self.assertFalse(images.bare(info))

    def test_png_c2pa_time_and_private_chunks(self):
        base = encode(pattern(40, 30), "PNG")
        manifest = b"jumb" + CANARY.encode() * 3
        data = png_with(base, png_chunk(b"caBX", manifest))
        info = images.probe(data, max_pixels=CAP)
        self.assertOnly(info.metadata, c2pa=len(manifest))
        self.assertNoValues(info)
        data = png_with(base, png_chunk(b"tIME", struct.pack(">HBBBBB", 2026, 12, 28, 1, 2, 3)))
        self.assertOnly(images.scan_metadata(data), time=7)
        data = png_with(base, png_chunk(b"prVt", CANARY.encode()) + png_chunk(b"sPLT", b"name\x00\x08"))
        self.assertOnly(images.scan_metadata(data), other=len(CANARY) + 6)

    def test_png_structure_chunks_cannot_carry_extra_bytes(self):
        img = Image.new("P", (16, 16), 1)
        img.putpalette([0, 0, 0, 255, 0, 0])
        base = encode(img, "PNG", transparency=bytes([255, 90]), dpi=(72, 72))
        for tag in (b"IHDR", b"PLTE", b"tRNS", b"pHYs", b"IDAT", b"IEND"):
            self.assertIn(tag, base)
        self.assertOnly(images.scan_metadata(base))
        hidden = CANARY.encode()
        # a second header, an oversized hint, a repeated hint, a second palette, a payload in the end marker
        self.assertOnly(images.scan_metadata(png_with(base, png_chunk(b"IHDR", base[16:29] + hidden))),
                        other=13 + len(hidden))
        self.assertOnly(images.scan_metadata(png_with(base, png_chunk(b"gAMA", bytes(4) + hidden))),
                        other=4 + len(hidden))
        self.assertOnly(images.scan_metadata(png_with(base, png_chunk(b"gAMA", bytes(4)) * 3)), other=8)
        self.assertOnly(images.scan_metadata(png_with(base, png_chunk(b"PLTE", bytes(768)))), other=6)
        self.assertOnly(images.scan_metadata(base[:-12] + png_chunk(b"IEND", hidden)), other=len(hidden))

    def test_webp_repeated_image_chunk(self):
        base = encode(pattern(40, 30), "WEBP", quality=80)
        self.assertOnly(images.scan_metadata(webp_with(base, b"VP8 ", CANARY.encode())), other=len(CANARY))
        self.assertOnly(images.scan_metadata(webp_with(base, b"ANMF", bytes(16))), other=16)

    def test_png_chunks_after_the_pixels_and_after_the_end(self):
        base = encode(pattern(40, 30), "PNG")
        late = base[:-12] + png_chunk(b"tEXt", b"Comment\x00" + CANARY.encode()) + base[-12:]
        info = images.probe(late, max_pixels=CAP)
        self.assertOnly(info.metadata, text=8 + len(CANARY))
        self.assertNoValues(info)
        appended = images.probe(base + CANARY.encode(), max_pixels=CAP)
        self.assertOnly(appended.metadata, other=len(CANARY))
        self.assertNoValues(appended)

    def test_jpeg_exif_and_comment(self):
        data = encode(pattern(40, 30), "JPEG", exif=exif_bytes(), comment=CANARY.encode())
        info = images.probe(data, max_pixels=CAP)
        self.assertOnly(info.metadata, exif=len(exif_bytes()), comment=len(CANARY))
        self.assertFalse(images.bare(info))
        self.assertNoValues(info)

    def test_jpeg_xmp_icc_iptc_c2pa_and_other(self):
        base = encode(pattern(40, 30), "JPEG")
        data = encode(pattern(40, 30), "JPEG", icc_profile=srgb_profile(), xmp=b"<x:xmpmeta>" + CANARY.encode())
        self.assertOnly(images.scan_metadata(data), icc=True, xmp=True)
        iptc = b"Photoshop 3.0\x008BIM\x04\x04" + CANARY.encode()
        jumbf = b"JP\x00\x01\x00\x00\x00\x01" + CANARY.encode()
        data = jpeg_with(base, jpeg_segment(0xED, iptc) + jpeg_segment(0xEB, jumbf))
        info = images.probe(data, max_pixels=CAP)
        self.assertOnly(info.metadata, iptc=len(iptc), c2pa=len(jumbf))
        self.assertNoValues(info)
        extras = (jpeg_segment(0xE1, b"not exif") + jpeg_segment(0xE2, b"MPF\x00data") + jpeg_segment(0xEC, b"Ducky")
                  + jpeg_segment(0xE0, b"JFXX\x00\x10thumb"))
        self.assertOnly(images.scan_metadata(jpeg_with(base, extras)), other=8 + 8 + 5 + 11)

    def test_jpeg_plain_jfif_and_adobe_markers_are_structure(self):
        base = encode(pattern(40, 30), "JPEG")
        self.assertIn(b"JFIF\x00", base[:20])
        self.assertOnly(images.scan_metadata(base))
        cmyk = encode(pattern(40, 30).convert("CMYK"), "JPEG")
        self.assertIn(b"Adobe", cmyk[:64])
        self.assertOnly(images.scan_metadata(cmyk))
        # a JFIF header that carries a thumbnail is not plain structure
        thumb = jpeg_segment(0xE0, b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x01\x01" + b"\x10\x20\x30")
        self.assertOnly(images.scan_metadata(b"\xff\xd8" + thumb + base[2:]), other=3)

    def test_jpeg_trailing_bytes(self):
        base = encode(pattern(40, 30), "JPEG")
        info = images.probe(base + CANARY.encode(), max_pixels=CAP)
        self.assertOnly(info.metadata, other=len(CANARY))
        self.assertNoValues(info)
        # a marker-like value inside metadata does not end the walk early
        tricky = encode(pattern(40, 30), "JPEG", comment=b"\xff\xd9" + CANARY.encode() + b"\xff\xda\x00")
        self.assertOnly(images.scan_metadata(tricky), comment=len(CANARY) + 5)

    def test_webp_icc_exif_xmp(self):
        xmp = b"<x:xmpmeta>" + CANARY.encode() + b"</x:xmpmeta>"
        data = encode(pattern(40, 30), "WEBP", quality=80, icc_profile=srgb_profile(), exif=exif_bytes(), xmp=xmp)
        info = images.probe(data, max_pixels=CAP)
        self.assertOnly(info.metadata, icc=len(srgb_profile()), exif=True, xmp=len(xmp))
        self.assertFalse(images.bare(info))
        self.assertNoValues(info)

    def test_webp_unknown_chunk_and_trailing_bytes(self):
        base = encode(pattern(40, 30).convert("RGBA"), "WEBP", quality=80, icc_profile=srgb_profile())
        icc = len(srgb_profile())
        self.assertOnly(images.scan_metadata(webp_with(base, b"NOTE", CANARY.encode())), icc=icc,
                        other=len(CANARY))
        self.assertOnly(images.scan_metadata(base + b"12345"), icc=icc, other=5)

    def test_damaged_structure_is_never_bare(self):
        png = encode(pattern(40, 30), "PNG")
        endless = png[:33] + struct.pack(">I", 0xFFFFFFFF) + b"tEXt" + CANARY.encode()
        self.assertOnly(images.scan_metadata(endless), other=8 + len(CANARY))
        jpeg = encode(pattern(40, 30), "JPEG")
        short = jpeg[:2] + b"\xff\xe1\x00\x01" + jpeg[2:]
        self.assertGreater(images.scan_metadata(short)["other"], 0)
        webp = encode(pattern(40, 30), "WEBP", quality=80)
        lying = webp[:4] + struct.pack("<I", 0x7FFFFFFF) + webp[8:]
        self.assertCode("image_decode_failed", images.probe, lying, max_pixels=CAP)
        overrun = webp[:16] + struct.pack("<I", 0xFFFFFFF0) + webp[20:]
        self.assertGreater(images.scan_metadata(overrun)["other"], 0)

    def test_bare_reads_only_sizes(self):
        info = images.probe(encode(pattern(40, 30), "PNG"), max_pixels=CAP)
        self.assertTrue(images.bare(info))
        for key in images.METADATA_KEYS:
            changed = dataclasses.replace(info, metadata={**info.metadata, key: 1})
            self.assertFalse(images.bare(changed), key)

    def test_part_cap_stops_a_file_of_tiny_chunks(self):
        still = encode(Image.new("RGB", (8, 8), "red"), "PNG")
        flood = png_with(still, png_chunk(b"IDAT") * 50)        # empty pixel-data chunks are legal
        self.assertOnly(images.scan_metadata(flood))
        self.assertEqual(images.probe(flood, max_pixels=CAP).width, 8)
        with mock.patch.object(images, "_MAX_PARTS", 20):
            self.assertGreater(images.scan_metadata(flood)["other"], 0)
            self.assertCode("image_decode_failed", images.probe, flood, max_pixels=CAP)


class DerivativeTests(CodeAssertions):
    def test_full_frame_keeps_the_corners(self):
        master = encode(pattern(600, 400), "PNG")
        result = images.make_derivative(master, 300, max_pixels=CAP)
        info = images.probe(result, max_pixels=CAP)
        self.assertEqual((info.media_type, info.width, info.height, info.mode), ("image/webp", 300, 200, "RGB"))
        out = pixels(result)
        spots = {"tl": [(1, 1), (25, 16)], "tr": [(298, 1), (274, 16)], "bl": [(1, 198), (25, 183)],
                 "br": [(298, 198), (274, 183)]}
        for corner, points in spots.items():
            for point in points:
                got = out.getpixel(point)[:3]
                distance = max(abs(a - b) for a, b in zip(got, CORNERS[corner]))
                self.assertLess(distance, 40, (corner, point, got))

    def test_lossy_webp(self):
        result = images.make_derivative(encode(pattern(200, 200), "PNG"), 100, max_pixels=CAP)
        self.assertEqual(result[12:16], b"VP8 ")

    def test_aspect_ratio_is_kept(self):
        for (w, h), width, expected in (((300, 200), 150, (150, 100)), ((301, 200), 100, (100, 66)),
                                        ((200, 301), 100, (100, 150)), ((1000, 3), 100, (100, 1)),
                                        ((400, 100), 400, (400, 100))):
            result = images.make_derivative(encode(pattern(w, h), "PNG"), width, max_pixels=CAP)
            self.assertEqual(images.header_dimensions(result), expected)
            self.assertEqual(expected[1], max(1, round(h * width / w)))

    def test_upscale_is_refused(self):
        master = encode(pattern(120, 80), "PNG")
        self.assertCode("derivative_upscale_refused", images.make_derivative, master, 121, max_pixels=CAP)
        self.assertCode("derivative_upscale_refused", images.make_derivative, master, 4096, max_pixels=CAP)
        self.assertEqual(images.header_dimensions(images.make_derivative(master, 120, max_pixels=CAP)), (120, 80))

    def test_bad_arguments(self):
        master = encode(pattern(120, 80), "PNG")
        for width in (0, -5, 60.0, "60", True, None):
            with self.assertRaises(ValueError):
                images.make_derivative(master, width, max_pixels=CAP)
        for quality in (-1, 101, 82.5, "82", True):
            with self.assertRaises(ValueError):
                images.make_derivative(master, 60, quality=quality, max_pixels=CAP)

    def test_quality_changes_the_result(self):
        master = encode(pattern(300, 300), "PNG")
        low = images.make_derivative(master, 200, quality=20, max_pixels=CAP)
        high = images.make_derivative(master, 200, quality=95, max_pixels=CAP)
        self.assertLess(len(low), len(high))

    def test_output_is_bare_whatever_the_master_carries(self):
        notes = PngImagePlugin.PngInfo()
        notes.add_text("Comment", CANARY)
        img = pattern(240, 160)
        masters = {
            "png": encode(img, "PNG", pnginfo=notes, exif=exif_bytes(), icc_profile=srgb_profile()),
            "jpeg": encode(img, "JPEG", exif=exif_bytes(), icc_profile=srgb_profile(), comment=CANARY.encode(),
                           xmp=CANARY.encode()),
            "webp": encode(img, "WEBP", lossless=True, exif=exif_bytes(), icc_profile=srgb_profile(),
                           xmp=CANARY.encode()),
        }
        masters["png"] = png_with(masters["png"], png_chunk(b"caBX", CANARY.encode()))
        for name, master in masters.items():
            self.assertFalse(images.bare(images.probe(master, max_pixels=CAP)), name)
            self.assertIn(CANARY.encode(), master, name)
            result = images.make_derivative(master, 120, max_pixels=CAP)
            self.assertTrue(images.bare(images.probe(result, max_pixels=CAP)), name)
            self.assertEqual(sum(images.scan_metadata(result).values()), 0, name)
            self.assertNotIn(b"CANARY", result, name)
            self.assertEqual(Image.open(io.BytesIO(result)).info.keys() & {"exif", "icc_profile", "xmp"}, set())

    def test_not_bare_result_is_refused(self):
        master = encode(pattern(120, 80), "PNG")
        dirty = dict.fromkeys(images.METADATA_KEYS, 0) | {"exif": 12}
        with mock.patch.object(images, "_survey", return_value=(dirty, False, False)):
            self.assertCode("derivative_not_bare", images.make_derivative, master, 60, max_pixels=CAP)

    def test_alpha_is_kept_only_when_it_shows(self):
        img = pattern(200, 120).convert("RGBA")
        opaque = images.make_derivative(encode(img, "PNG"), 100, max_pixels=CAP)
        self.assertEqual(images.probe(opaque, max_pixels=CAP).mode, "RGB")
        self.assertFalse(images.probe(opaque, max_pixels=CAP).has_alpha)
        img.putalpha(Image.linear_gradient("L").resize((200, 120)))
        clear = images.probe(images.make_derivative(encode(img, "PNG"), 100, max_pixels=CAP), max_pixels=CAP)
        self.assertEqual((clear.mode, clear.has_alpha, clear.fully_opaque), ("RGBA", True, False))
        self.assertTrue(images.bare(clear))

    def test_alpha_values_and_edges_survive(self):
        # opaque red disc on a fully clear GREEN ground: green must not bleed into the disc's edge
        img = Image.new("RGBA", (200, 200), (0, 255, 0, 0))
        ImageDraw.Draw(img).ellipse((40, 40, 159, 159), fill=(220, 20, 20, 255))
        out = pixels(images.make_derivative(encode(img, "PNG"), 100, max_pixels=CAP))
        self.assertEqual(out.getpixel((2, 2))[3], 0)
        self.assertEqual(out.getpixel((50, 50))[3], 255)
        for x in range(100):
            r, g, b, a = out.getpixel((x, 50))
            if a > 60:
                self.assertGreater(r, g + 60, (x, (r, g, b, a)))

    def test_palette_transparency_is_kept(self):
        img = Image.new("P", (64, 64), 1)
        img.putpalette([0, 0, 0, 255, 0, 0])
        img.paste(0, (0, 0, 32, 64))
        master = encode(img, "PNG", transparency=bytes([0, 255]))
        out = pixels(images.make_derivative(master, 32, max_pixels=CAP))
        self.assertEqual(out.getpixel((4, 16))[3], 0)
        self.assertEqual(out.getpixel((28, 16))[3], 255)
        self.assertGreater(out.getpixel((28, 16))[0], 200)

    def test_sixteen_bit_grey_is_scaled_not_clipped(self):
        master = raw_png(64, 64, 16, 0, (b"\x00" + struct.pack(">H", 40000) * 64) * 64)
        out = pixels(images.make_derivative(master, 32, max_pixels=CAP))
        for value in out.getpixel((16, 16))[:3]:
            self.assertAlmostEqual(value, 156, delta=4)

    def test_icc_profile_is_converted_to_srgb(self):
        grey = Image.new("RGB", (64, 64), (128, 128, 128))
        plain = pixels(images.make_derivative(encode(grey, "PNG"), 32, max_pixels=CAP)).getpixel((16, 16))
        self.assertAlmostEqual(plain[0], 128, delta=3)
        # linear 128 is about 188 in sRGB
        for fmt, options in (("PNG", {}), ("JPEG", {"quality": 95}), ("WEBP", {"lossless": True})):
            master = encode(grey, fmt, icc_profile=linear_profile(), **options)
            self.assertGreater(images.scan_metadata(master)["icc"], 0)
            result = images.make_derivative(master, 32, max_pixels=CAP)
            for value in pixels(result).getpixel((16, 16))[:3]:
                self.assertAlmostEqual(value, 188, delta=4, msg=fmt)
            self.assertEqual(images.scan_metadata(result)["icc"], 0)

    def test_icc_with_alpha(self):
        img = Image.new("RGBA", (64, 64), (128, 128, 128, 255))
        img.paste((128, 128, 128, 0), (0, 0, 32, 64))
        result = images.make_derivative(encode(img, "PNG", icc_profile=linear_profile()), 32, max_pixels=CAP)
        out = pixels(result)
        self.assertEqual(out.getpixel((4, 16))[3], 0)
        self.assertEqual(out.getpixel((28, 16))[3], 255)
        self.assertAlmostEqual(out.getpixel((28, 16))[0], 188, delta=4)

    def test_unusable_icc_profile_is_dropped(self):
        grey = Image.new("RGB", (64, 64), (128, 128, 128))
        lab = ImageCms.ImageCmsProfile(ImageCms.createProfile("LAB")).tobytes()
        for profile in (b"not a profile " * 20, linear_profile()[:100], lab):
            master = encode(grey, "PNG", icc_profile=profile)
            result = images.make_derivative(master, 32, max_pixels=CAP)
            self.assertAlmostEqual(pixels(result).getpixel((16, 16))[0], 128, delta=3)
            self.assertTrue(images.bare(images.probe(result, max_pixels=CAP)))

    def test_grey_image_with_rgb_profile(self):
        master = encode(Image.new("L", (64, 64), 128), "PNG", icc_profile=linear_profile())
        out = pixels(images.make_derivative(master, 32, max_pixels=CAP))
        self.assertAlmostEqual(out.getpixel((16, 16))[0], 188, delta=4)

    def test_cmyk_and_grey_sources(self):
        for mode in ("CMYK", "L"):
            master = encode(pattern(120, 80).convert(mode), "JPEG", quality=95)
            info = images.probe(images.make_derivative(master, 60, max_pixels=CAP), max_pixels=CAP)
            self.assertEqual((info.width, info.height, info.mode), (60, 40, "RGB"), mode)

    def test_turned_image_is_refused(self):
        for fmt in ("PNG", "JPEG"):
            turned = encode(pattern(120, 80), fmt, exif=exif_bytes(orientation=6))
            self.assertCode("derivative_orientation_unsupported", images.make_derivative, turned, 60,
                            max_pixels=CAP)
            upright = encode(pattern(120, 80), fmt, exif=exif_bytes(orientation=1))
            self.assertEqual(images.header_dimensions(images.make_derivative(upright, 60, max_pixels=CAP)),
                             (60, 40))

    def test_size_webp_cannot_hold(self):
        wide = encode(Image.new("RGB", (17000, 2), "red"), "PNG")
        self.assertCode("derivative_encode_failed", images.make_derivative, wide, 17000, max_pixels=CAP)
        self.assertEqual(images.header_dimensions(images.make_derivative(wide, 16383, max_pixels=CAP)), (16383, 2))

    def test_wrong_size_result_is_refused(self):
        master = encode(pattern(120, 80), "PNG")
        real = Image.Image.resize

        def off_by_one(img, size, *args, **kwargs):
            return real(img, (size[0], size[1] + 1), *args, **kwargs)

        with mock.patch.object(Image.Image, "resize", off_by_one):
            self.assertCode("derivative_encode_failed", images.make_derivative, master, 60, max_pixels=CAP)

    def test_master_is_not_changed(self):
        master = encode(pattern(120, 80), "PNG")
        copy = bytes(master)
        images.make_derivative(master, 60, max_pixels=CAP)
        self.assertEqual(master, copy)

    def test_same_input_same_output(self):
        master = encode(pattern(240, 160), "PNG")
        self.assertEqual(images.make_derivative(master, 120, max_pixels=CAP),
                         images.make_derivative(master, 120, max_pixels=CAP))


class ConsistencyTests(CodeAssertions):
    @classmethod
    def setUpClass(cls):
        cls.image = pattern(800, 600)
        cls.master = encode(cls.image, "PNG")
        cls.derivative = images.make_derivative(cls.master, 400, max_pixels=CAP)

    def passes(self, result):
        return result["sizeMatch"] and result["psnr"] >= 28 and result["edgePsnr"] >= 26

    def test_own_derivative_passes(self):
        for width in (200, 400, 800):
            result = images.consistency(self.master, images.make_derivative(self.master, width, max_pixels=CAP),
                                        max_pixels=CAP)
            self.assertEqual(set(result), {"sizeMatch", "psnr", "edgePsnr"})
            self.assertIs(result["sizeMatch"], True)
            self.assertIs(type(result["psnr"]), float)
            self.assertIs(type(result["edgePsnr"]), float)
            self.assertGreaterEqual(result["psnr"], 28, width)
            self.assertGreaterEqual(result["edgePsnr"], 26, width)
            self.assertLessEqual(result["psnr"], 99.0)

    def test_identical_images_reach_the_cap(self):
        result = images.consistency(self.master, self.master, max_pixels=CAP)
        self.assertEqual(result, {"sizeMatch": True, "psnr": 99.0, "edgePsnr": 99.0})

    def test_different_image_fails(self):
        other = ImageChops.invert(self.image.transpose(Image.Transpose.FLIP_LEFT_RIGHT))
        result = images.consistency(self.master, images.make_derivative(encode(other, "PNG"), 400, max_pixels=CAP),
                                    max_pixels=CAP)
        self.assertTrue(result["sizeMatch"])
        self.assertLess(result["psnr"], 28)
        self.assertFalse(self.passes(result))

    def test_cropped_derivative_fails(self):
        # the same aspect ratio, but the outer eighth is cut off on every side
        same_shape = self.image.crop((100, 75, 700, 525))
        result = images.consistency(self.master,
                                    images.make_derivative(encode(same_shape, "PNG"), 400, max_pixels=CAP),
                                    max_pixels=CAP)
        self.assertTrue(result["sizeMatch"])
        self.assertLess(result["edgePsnr"], 26)
        self.assertFalse(self.passes(result))
        # only one side trimmed: the shape gives it away
        trimmed = self.image.crop((0, 0, 800, 560))
        result = images.consistency(self.master,
                                    images.make_derivative(encode(trimmed, "PNG"), 400, max_pixels=CAP),
                                    max_pixels=CAP)
        self.assertFalse(result["sizeMatch"])
        self.assertFalse(self.passes(result))

    def test_small_corner_change_shows_in_the_edge_score(self):
        changed = self.image.copy()
        ImageDraw.Draw(changed).rectangle((0, 0, 132, 99), fill=(0, 0, 0))
        result = images.consistency(self.master,
                                    images.make_derivative(encode(changed, "PNG"), 400, max_pixels=CAP),
                                    max_pixels=CAP)
        self.assertLess(result["edgePsnr"], 26)
        self.assertLess(result["edgePsnr"], result["psnr"])

    def test_size_match_allows_one_pixel(self):
        def result_for(size):
            return images.consistency(self.master, encode(self.image.resize(size), "PNG"), max_pixels=CAP)
        self.assertTrue(result_for((400, 300))["sizeMatch"])
        self.assertTrue(result_for((400, 301))["sizeMatch"])
        self.assertTrue(result_for((400, 299))["sizeMatch"])
        self.assertFalse(result_for((400, 302))["sizeMatch"])
        self.assertFalse(result_for((300, 400))["sizeMatch"])

    def test_transparent_master(self):
        img = Image.new("RGBA", (300, 300), (0, 255, 0, 0))
        ImageDraw.Draw(img).ellipse((40, 40, 259, 259), fill=(220, 20, 20, 255))
        master = encode(img, "PNG")
        result = images.consistency(master, images.make_derivative(master, 150, max_pixels=CAP), max_pixels=CAP)
        self.assertTrue(self.passes(result), result)
        # the same picture with the clear ground filled in is a different picture
        filled = Image.new("RGB", (300, 300), (0, 255, 0))
        filled.paste(img, mask=img)
        result = images.consistency(master, images.make_derivative(encode(filled, "PNG"), 150, max_pixels=CAP),
                                    max_pixels=CAP)
        self.assertLess(result["psnr"], 28)

    def test_colour_managed_master(self):
        master = encode(self.image, "PNG", icc_profile=linear_profile())
        result = images.consistency(master, images.make_derivative(master, 400, max_pixels=CAP), max_pixels=CAP)
        self.assertTrue(self.passes(result), result)
        # the plain derivative was made without the profile, so it no longer matches
        self.assertLess(images.consistency(master, self.derivative, max_pixels=CAP)["psnr"], 28)

    def test_bad_inputs_are_coded(self):
        self.assertCode("image_unrecognized", images.consistency, self.master, b"nothing", max_pixels=CAP)
        self.assertCode("image_unrecognized", images.consistency, b"nothing", self.derivative, max_pixels=CAP)
        self.assertCode("image_decode_failed", images.consistency, self.master, self.derivative[:-40],
                        max_pixels=CAP)
        self.assertCode("image_too_many_pixels", images.consistency, self.master, self.derivative,
                        max_pixels=400 * 300)

    def test_tiny_images(self):
        dot = encode(Image.new("RGB", (1, 1), (9, 9, 9)), "PNG")
        self.assertEqual(images.consistency(dot, dot, max_pixels=CAP)["edgePsnr"], 99.0)
        other = encode(Image.new("RGB", (1, 1), (200, 9, 9)), "PNG")
        self.assertLess(images.consistency(dot, other, max_pixels=CAP)["psnr"], 28)


class DataUriTests(unittest.TestCase):
    def test_round_trip(self):
        img = pattern(40, 30)
        for fmt, media_type in (("PNG", "image/png"), ("JPEG", "image/jpeg"), ("WEBP", "image/webp")):
            data = encode(img, fmt)
            uri = images.data_uri(data, media_type)
            lead = f"data:{media_type};base64,"
            self.assertTrue(uri.startswith(lead))
            self.assertTrue(uri.isascii())
            self.assertEqual(base64.b64decode(uri[len(lead):], validate=True), data)

    def test_empty_and_odd_lengths(self):
        for data in (b"", b"a", b"ab", b"abc", bytes(range(256))):
            uri = images.data_uri(data, "image/png")
            self.assertEqual(base64.b64decode(uri.split(",", 1)[1], validate=True), data)

    def test_only_fixed_raster_types(self):
        for media_type in ("image/svg+xml", "text/html", "image/png;charset=x,<script>", "IMAGE/PNG", "", None):
            with self.assertRaises(ValueError):
                images.data_uri(b"x", media_type)


class HostileInputTests(unittest.TestCase):
    """Random damage must only ever produce a result or a coded PrepError."""

    CODES = {"image_unrecognized", "image_not_raster", "image_header_invalid", "image_too_many_pixels",
             "image_decode_failed", "image_animated_unsupported"}

    def seeds(self):
        notes = PngImagePlugin.PngInfo()
        notes.add_text("Comment", CANARY)
        img = pattern(48, 32)
        rgba = img.convert("RGBA")
        rgba.putalpha(Image.linear_gradient("L").resize((48, 32)))
        palette = img.convert("P")
        return [encode(img, "PNG", pnginfo=notes, exif=exif_bytes(), icc_profile=srgb_profile()),
                encode(rgba, "PNG"), encode(palette, "PNG", transparency=3),
                encode(img, "JPEG", exif=exif_bytes(), comment=b"note", icc_profile=srgb_profile()),
                encode(img, "JPEG", progressive=True),
                encode(img, "WEBP", quality=80), encode(img, "WEBP", lossless=True),
                encode(rgba, "WEBP", quality=80, exif=exif_bytes(), icc_profile=srgb_profile())]

    def damage(self, rng, data):
        data = bytearray(data)
        choice = rng.randrange(5)
        if choice == 0:                              # flip a few bytes anywhere
            for _ in range(rng.randint(1, 6)):
                data[rng.randrange(len(data))] = rng.randrange(256)
        elif choice == 1:                            # damage the header region
            for _ in range(rng.randint(1, 4)):
                data[rng.randrange(min(64, len(data)))] = rng.randrange(256)
        elif choice == 2:                            # cut short
            del data[rng.randrange(1, len(data)):]
        elif choice == 3:                            # insert junk
            at = rng.randrange(len(data))
            data[at:at] = rng.randbytes(rng.randint(1, 40))
        else:                                        # overwrite a 4-byte field with an extreme value
            at = rng.randrange(max(1, len(data) - 4))
            data[at:at + 4] = rng.choice((b"\xff\xff\xff\xff", b"\x00\x00\x00\x00", b"\x7f\xff\xff\xff"))
        return bytes(data)

    def test_damaged_files(self):
        rng = random.Random(20261228)
        before = Image.MAX_IMAGE_PIXELS, ImageFile.LOAD_TRUNCATED_IMAGES
        outcomes = {"ok": 0}
        for seed in self.seeds():
            for _ in range(150):
                data = self.damage(rng, seed)
                size = images.header_dimensions(data)
                self.assertTrue(size is None or (len(size) == 2 and all(type(v) is int and v > 0 for v in size)))
                try:
                    sizes = images.scan_metadata(data)
                    self.assertTrue(all(type(v) is int and v >= 0 for v in sizes.values()))
                except PrepError as error:
                    self.assertIn(error.code, self.CODES)
                for decode in (True, False):
                    try:
                        info = images.probe(data, max_pixels=1_000_000, decode=decode)
                    except PrepError as error:
                        self.assertIn(error.code, self.CODES)
                        self.assertNotIn("CANARY", repr(error.detail) + str(error))
                        outcomes[error.code] = outcomes.get(error.code, 0) + 1
                    else:
                        self.assertLessEqual(info.width * info.height, 1_000_000)
                        self.assertNotIn("CANARY", repr(info))
                        outcomes["ok"] += 1
                try:
                    result = images.make_derivative(data, 16, max_pixels=1_000_000)
                except PrepError:
                    pass
                else:
                    self.assertEqual(sum(images.scan_metadata(result).values()), 0)
        self.assertEqual((Image.MAX_IMAGE_PIXELS, ImageFile.LOAD_TRUNCATED_IMAGES), before)
        # the damage really did exercise both outcomes
        self.assertGreater(outcomes["ok"], 0)
        self.assertGreater(outcomes.get("image_decode_failed", 0), 0)

    def test_filler_floods_are_quick(self):
        started = time.monotonic()
        flood = b"\xff\xd8" + b"\xff" * 8_000_000
        self.assertIsNone(images.header_dimensions(flood))
        self.assertGreater(images.scan_metadata(flood)["other"], 0)
        stuffed = (b"\xff\xd8" + jpeg_segment(0xC0, b"\x08" + struct.pack(">HH", 8, 8) + b"\x01\x01\x11\x00")
                   + jpeg_segment(0xDA, b"\x01\x01\x00\x00\x3f\x00") + b"\xff\x00" * 4_000_000 + b"\xff\xd9")
        self.assertEqual(sum(images.scan_metadata(stuffed).values()), 0)
        with self.assertRaises(PrepError):
            images.probe(stuffed, max_pixels=CAP)
        self.assertLess(time.monotonic() - started, 5.0)



class ColourProfileAndHiddenBytes(unittest.TestCase):
    def saved(self, fmt, **options):
        buffer = io.BytesIO()
        Image.new("RGBA", (24, 24), (200, 30, 60, 120)).save(buffer, fmt, **options)
        return buffer.getvalue()

    def test_colour_profile_hash(self):
        profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
        self.assertIsNone(images.color_profile_sha256(self.saved("PNG")))
        self.assertIsNone(images.color_profile_sha256(self.saved("WEBP", lossless=True)))
        webp = self.saved("WEBP", lossless=True, icc_profile=profile)
        self.assertEqual(hashlib.sha256(profile).hexdigest(), images.color_profile_sha256(webp))   # the chunk is the profile
        png = self.saved("PNG", icc_profile=profile)
        self.assertNotIn(images.color_profile_sha256(png), (None, images.color_profile_sha256(webp)))
        for data in (b"plain text", b"<svg xmlns='x'/>"):
            with self.assertRaises(PrepError):
                images.color_profile_sha256(data)

    def test_bytes_after_the_picture_in_idat(self):
        plain = self.saved("PNG")
        self.assertEqual(0, images.bytes_after_pixels(plain))
        self.assertEqual(0, images.bytes_after_pixels(self.saved("WEBP", lossless=True)))
        at = plain.index(b"IDAT")
        size = int.from_bytes(plain[at - 4:at], "big")

        def chunk(body):
            return len(body).to_bytes(4, "big") + b"IDAT" + body + zlib.crc32(b"IDAT" + body).to_bytes(4, "big")

        head, picture, tail = plain[:at - 4], plain[at + 4:at + 4 + size], plain[at + 8 + size:]
        self.assertEqual(7, images.bytes_after_pixels(head + chunk(picture + b"hidden!") + tail))
        # in a chunk of its own, and with the picture split over several chunks
        self.assertEqual(7, images.bytes_after_pixels(head + chunk(picture) + chunk(b"hidden!") + tail))
        self.assertEqual(3, images.bytes_after_pixels(head + chunk(picture[:9]) + chunk(picture[9:] + b"abc") + tail))
        self.assertEqual(0, images.bytes_after_pixels(head + chunk(picture[:9]) + chunk(picture[9:]) + tail))


class LocalDifference(unittest.TestCase):
    def setUp(self):
        rng = random.Random(3)
        self.picture = Image.new("RGBA", (400, 400), (90, 90, 90, 255))
        draw = ImageDraw.Draw(self.picture)
        for _ in range(500):
            x, y, r = rng.randrange(400), rng.randrange(400), rng.randrange(3, 25)
            draw.ellipse((x - r, y - r, x + r, y + r), fill=tuple(rng.randrange(256) for _ in range(3)) + (255,))
        self.master = self.png(self.picture)
        self.own = images.make_derivative(self.master, 400, quality=82, max_pixels=10**6)

    @staticmethod
    def png(image):
        buffer = io.BytesIO()
        image.save(buffer, "PNG")
        return buffer.getvalue()

    def measure(self, candidate):
        return images.local_difference(self.master, candidate, self.own, max_pixels=10**6)

    def test_our_own_is_exactly_one_and_the_master_is_no_worse(self):
        self.assertEqual(1.0, self.measure(self.own))
        self.assertLessEqual(self.measure(self.master), 1.0)

    def test_a_small_change_anywhere_stands_out(self):
        for x, y in ((8, 8), (200, 200), (392, 130), (57, 391)):
            changed = self.picture.copy()
            ImageDraw.Draw(changed).rectangle((x - 6, y - 6, x + 5, y + 5), fill=(255, 0, 255, 255))
            with self.subTest(at=(x, y)):
                self.assertGreater(self.measure(self.png(changed)), 5)

    def test_a_change_of_transparency_alone_stands_out(self):
        changed = self.picture.copy()
        alpha = Image.new("L", changed.size, 255)
        ImageDraw.Draw(alpha).rectangle((100, 100, 112, 112), fill=120)
        changed.putalpha(alpha)
        self.assertGreater(self.measure(self.png(changed)), 5)

        # Black on black: only the transparency itself can show this one.
        black = self.png(Image.new("RGBA", (200, 200), (0, 0, 0, 255)))
        own = images.make_derivative(black, 200, quality=82, max_pixels=10**6)
        hole = Image.new("RGBA", (200, 200), (0, 0, 0, 255))
        ImageDraw.Draw(hole).rectangle((90, 90, 110, 110), fill=(0, 0, 0, 0))
        self.assertGreater(images.local_difference(black, self.png(hole), own, max_pixels=10**6), 1000)

    def test_the_grid_is_fine_enough(self):
        # One changed spot of 8 x 8 pixels in 1920 x 1920. On a coarser grid it would drown.
        flat = Image.effect_noise((1920, 1920), 12).convert("RGB")
        master = self.png(flat)
        own = images.make_derivative(master, 1920, quality=82, max_pixels=10**8)
        ImageDraw.Draw(flat).rectangle((1000, 1000, 1007, 1007), fill=(255, 0, 0))
        self.assertGreater(images.local_difference(master, self.png(flat), own, max_pixels=10**8), 3)

    def test_heights_may_differ_by_one_pixel_only(self):
        for height, fits in ((399, True), (401, True), (398, False), (402, False)):
            candidate = self.png(self.picture.resize((400, height), Image.Resampling.LANCZOS))
            with self.subTest(height=height):
                if fits:
                    self.assertLessEqual(self.measure(candidate), 1.0)
                else:
                    self.assertRaises(PrepError, self.measure, candidate)

    def test_sizes_must_be_the_same(self):
        with self.assertRaises(PrepError) as caught:
            self.measure(images.make_derivative(self.master, 200, quality=82, max_pixels=10**6))
        self.assertEqual("local_comparison_impossible", caught.exception.code)

    def test_tiny_pictures(self):
        dot = self.png(Image.new("RGBA", (1, 1), (5, 5, 5, 255)))
        self.assertEqual(1.0, images.local_difference(dot, dot, dot, max_pixels=10))


class KeptPicture(unittest.TestCase):
    """The last large decoded picture is kept, for the very same bytes object only."""

    def setUp(self):
        images.forget_large()
        self.addCleanup(images.forget_large)

    @staticmethod
    def large(colour) -> bytes:
        buffer = io.BytesIO()
        Image.new("RGB", (2100, 2000), colour).save(buffer, "PNG")
        return buffer.getvalue()

    def test_reuse_and_release(self):
        red, blue = self.large((255, 0, 0)), self.large((0, 0, 255))
        self.assertEqual((2100, 2000), images._decode(red, 10**7, True)[1].size)
        kept = images._last_large
        self.assertIs(red, kept[0])
        self.assertIs(kept[2], images._decode(red, 10**7, True)[1])
        self.assertEqual((0, 0, 255), images._decode(blue, 10**7, True)[1].getpixel((0, 0)))
        self.assertIs(blue, images._last_large[0])
        images.forget_large()
        self.assertIsNone(images._last_large)

    def test_the_pixel_limit_holds_for_a_kept_picture(self):
        red = self.large((255, 0, 0))
        images._decode(red, 10**7, True)
        with self.assertRaises(PrepError) as caught:
            images._decode(red, 10**6, True)
        self.assertEqual("image_too_many_pixels", caught.exception.code)

    def test_using_a_kept_picture_does_not_change_it(self):
        red = self.large((200, 10, 10))
        before = images._decode(red, 10**7, True)[1].tobytes()
        own = images.make_derivative(red, 100, max_pixels=10**7)
        images.consistency(red, own, max_pixels=10**7)
        images.local_difference(red, own, own, max_pixels=10**7)
        self.assertEqual(before, images._last_large[2].tobytes())


class ExtraParts(unittest.TestCase):
    """Only what a picture needs may be in a published file. The cases are those an adversarial review of 0.4.0
    got past the metadata check: each decodes as a normal picture and most count as bare."""

    PROSE = b"Jane Q Private lives in Springfield, pet name Rex, account holder"

    @classmethod
    def setUpClass(cls):
        rng = random.Random(11)
        cls.picture = Image.new("RGBA", (96, 60), (0, 0, 0, 0))
        draw = ImageDraw.Draw(cls.picture)
        for _ in range(40):
            x, y, r = rng.randrange(96), rng.randrange(60), rng.randrange(2, 14)
            draw.ellipse((x - r, y - r, x + r, y + r), fill=tuple(rng.randrange(256) for _ in range(4)))
        cls.png = cls.saved("PNG")
        cls.chunks = [(tag, cls.png[at:at + size]) for tag, at, size in images._png_parts(cls.png)]
        cls.raw = zlib.decompress(b"".join(data for tag, data in cls.chunks if tag == b"IDAT"))
        cls.lossless = cls.webp_chunks(cls.saved("WEBP", lossless=True))
        cls.lossy = cls.webp_chunks(cls.saved("WEBP", quality=80))

    @classmethod
    def saved(cls, fmt, picture=None, **options):
        buffer = io.BytesIO()
        (picture or cls.picture).save(buffer, fmt, **options)
        return buffer.getvalue()

    @staticmethod
    def webp_chunks(data):
        return [(tag, data[at:at + size]) for tag, at, size in images._webp_parts(data)]

    @staticmethod
    def png_file(chunks):
        return b"\x89PNG\r\n\x1a\n" + b"".join(
            struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data)) for tag, data in chunks)

    def extra(self, data):
        images.probe(data, max_pixels=10**6)            # every case is a picture that decodes
        return images.extra_parts(data, max_pixels=10**6)

    def with_picture_data(self, data):
        rest = [chunk for chunk in self.chunks if chunk[0] != b"IDAT"]
        return self.png_file(rest[:-1] + [(b"IDAT", data)] + rest[-1:])

    def test_real_encoders_write_nothing_extra(self):
        for mode in ("RGBA", "RGB", "L", "LA", "1", "I;16"):
            picture = self.picture.convert("L").convert("I").convert("I;16") if mode == "I;16" else self.picture.convert(mode)
            self.assertEqual([], self.extra(self.saved("PNG", picture)), mode)
        for options in ({"lossless": True}, {"quality": 1}, {"quality": 80}, {"quality": 100, "method": 6},
                        {"quality": 80, "alpha_quality": 40}, {"lossless": True, "exact": True}):
            for mode in ("RGBA", "RGB"):
                self.assertEqual([], self.extra(self.saved("WEBP", self.picture.convert(mode), **options)), (options, mode))
        profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
        for fmt, options in (("PNG", {}), ("WEBP", {"lossless": True}), ("WEBP", {"quality": 80})):
            self.assertEqual([], self.extra(self.saved(fmt, icc_profile=profile, **options)))   # judged by its hash

    def test_interlaced_png_size(self):
        # A 5 x 5 grey picture in seven passes, by hand: Pillow does not write interlaced files.
        rows = b"".join(b"\0" + b"\x40" * columns for columns, count in ((1, 1), (1, 1), (2, 1), (1, 2), (3, 1), (2, 3), (5, 2))
                        for _ in range(count))
        head = struct.pack(">IIBBBBB", 5, 5, 8, 0, 0, 0, 1)
        for data, expected in ((rows, []), (rows + b"x", ["picture_data_too_long"])):
            file = self.png_file([(b"IHDR", head), (b"IDAT", zlib.compress(data)), (b"IEND", b"")])
            self.assertEqual(expected, self.extra(file))

    def test_png_carriers(self):
        first, last = self.chunks[:1], self.chunks[-1:]
        after = lambda *new: self.png_file(first + list(new) + self.chunks[1:])
        unfinished = zlib.compressobj()
        unfinished = unfinished.compress(self.raw) + unfinished.flush(zlib.Z_SYNC_FLUSH)
        cases = {
            "surplus inside the compressed picture": (self.with_picture_data(zlib.compress(self.raw + self.PROSE)), "picture_data_too_long"),
            "a stream without its end": (self.with_picture_data(unfinished), "picture_data_unfinished"),
            "bytes after the stream": (self.with_picture_data(zlib.compress(self.raw) + self.PROSE), "bytes_after_the_picture_data"),
            "empty chunks whose names are the text": (after((b"jane", b""), (b"priv", b"")), "chunk_unknown"),
            "empty chunk after the picture": (self.png_file(self.chunks[:-1] + [(b"jane", b"")] + last), "chunk_order"),
            "empty known metadata chunk": (after((b"tEXt", b"")), "chunk_tEXt"),
            "histogram": (after((b"hIST", self.PROSE)), "chunk_hIST"),
            "palette nobody uses": (after((b"PLTE", self.PROSE + b"x")), "chunk_PLTE"),
            "transparency nobody uses": (after((b"tRNS", self.PROSE)), "chunk_tRNS"),
            "display hints": (after((b"mDCV", self.PROSE[:24])), "chunk_mDCV"),
            "checksums that are the text": (self.png[:-12 - 4] + b"Jane" + self.png[-12:], "chunk_checksum"),
            "the end chunk's checksum": (self.png[:-4] + b"Jane", "chunk_checksum"),
            "empty picture chunks": (self.png_file(self.chunks[:-1] + [(b"IDAT", b"")] + last), "chunk_empty"),
            "an impossible colour hint": (after((b"sRGB", b"J")), "chunk_sRGB"),
            "an impossible gamma": (after((b"gAMA", b"Jane")), "chunk_gAMA"),
            "a repeated chunk": (after((b"gAMA", b"\0\0\xb1\x8f"), (b"gAMA", b"Jane")), "chunk_gAMA"),
        }
        for name, (data, word) in cases.items():
            with self.subTest(carrier=name):
                self.assertIn(word, self.extra(data))

    def test_webp_carriers(self):
        build = images._webp_file

        def longer(chunks, tag):
            return build([(name, data + self.PROSE if name == tag else data) for name, data in chunks])

        def reserved(chunks):
            return build([(name, data[:1] + b"abc" + data[4:] if name == b"VP8X" else data) for name, data in chunks])

        data = dict(self.lossy)[b"VP8 "]
        head = int.from_bytes(data[:3], "little")
        size = head >> 5
        grown = (head & 31 | (size + len(self.PROSE)) << 5).to_bytes(3, "little") + data[3:10 + size] + self.PROSE + data[10 + size:]
        cases = {
            "lossless data": (longer(self.lossless, b"VP8L"), "bytes_after_the_picture_data"),
            "lossy data": (longer(self.lossy, b"VP8 "), "bytes_after_the_picture_data"),
            "first part of lossy data": (build([(n, grown if n == b"VP8 " else d) for n, d in self.lossy]), "bytes_after_the_picture_data"),
            "transparency data": (longer(self.lossy, b"ALPH"), "bytes_after_the_picture_data"),
            "a second picture chunk": (build(self.lossless + [(b"VP8 ", self.PROSE)]), "chunk_order"),
            "empty chunks whose names are the text": (build(self.lossy + [(b"jane", b""), (b"priv", b"")]), "chunk_unknown"),
            "empty known metadata chunk": (build(self.lossy + [(b"EXIF", b"")]), "chunk_EXIF"),
            "reserved header bytes": (reserved(self.lossy), "chunk_VP8X"),
        }
        for name, (file, word) in cases.items():
            with self.subTest(carrier=name):
                self.assertIn(word, self.extra(file))

    def test_a_picture_in_channels_nobody_sees(self):
        secret = Image.new("L", self.picture.size, 0)
        ImageDraw.Draw(secret).text((4, 4), "Jane 1990", fill=255)
        for hidden, expected in ((Image.new("L", secret.size, 0), []), (secret, ["hidden_channels"])):
            planes = Image.merge("RGBA", (hidden, self.picture.getchannel("A"), Image.new("L", secret.size, 0),
                                          Image.new("L", secret.size, 255)))
            lossless = dict(self.webp_chunks(self.saved("WEBP", planes, lossless=True, exact=True)))[b"VP8L"]
            file = images._webp_file([(n, b"\x01" + lossless[5:] if n == b"ALPH" else d) for n, d in self.lossy])
            self.assertEqual(expected, self.extra(file))

    def test_a_picture_beyond_the_edge(self):
        plain = Image.new("RGB", (160, 64), (200, 180, 90))
        written = plain.copy()
        ImageDraw.Draw(written).text((4, 51), "Jane Q Private 1990-04-17", fill=(0, 0, 0))
        for picture, expected in ((plain, []), (written, ["picture_outside_the_frame"])):
            data = dict(self.webp_chunks(self.saved("WEBP", picture, quality=90)))[b"VP8 "]
            file = images._webp_file([(b"VP8 ", data[:8] + (49).to_bytes(2, "little") + data[10:])])
            self.assertEqual((160, 49), images.header_dimensions(file))
            self.assertEqual(expected, self.extra(file))

    def test_a_file_of_very_many_odd_chunks_is_quick(self):
        odd = [(b"a%03x" % n, b"") for n in range(4096)] * 10 + [(b"iCCP", b"xx")] * 40960
        started = time.monotonic()
        self.assertEqual(["chunk_unknown"], images.extra_parts(self.png_file(self.chunks[:1] + odd + self.chunks[1:]), max_pixels=10**6))
        self.assertLess(time.monotonic() - started, 5)

    def test_smallest_lossless_file(self):
        file = self.saved("WEBP", Image.new("RGBA", (1, 1), (0, 0, 0, 0)), lossless=True, quality=100, method=6)
        self.assertEqual((1, 1), images.header_dimensions(file))
        self.assertEqual([], self.extra(file))

    def test_padding_byte(self):
        tag, data = self.lossless[0]
        odd = data if len(data) & 1 else data + b"\0"
        good = images._webp_file([(tag, odd)])
        self.assertNotIn("padding", self.extra(good))
        self.assertIn("padding", images.extra_parts(good[:-1] + b"J", max_pixels=10**6))

    def test_other_types(self):
        self.assertEqual(["format"], images.extra_parts(self.saved("JPEG", self.picture.convert("RGB")), max_pixels=10**6))
        with self.assertRaises(PrepError):
            images.extra_parts(b"<svg xmlns='x'/>", max_pixels=10**6)

if __name__ == "__main__":
    unittest.main()
