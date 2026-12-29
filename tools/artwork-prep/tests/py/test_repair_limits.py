"""Tests that hold the exact limits of the 0.4.0 repairs.

A review changed the code in about 140 small ways and looked for changes no test noticed. Each test here fails on
at least one of those. They sit beside the tests of the module they belong to and reuse their fixtures.
"""
import hashlib
import io
import os
import struct
import unittest
import zlib
from unittest import mock

from PIL import Image, ImageCms, ImageDraw, PngImagePlugin

from cozmc_prep import images, output, pipeline, privacy

from . import test_images as TI, test_output as TO, test_pipeline as TP

def only_its_own(case):
    """The fixtures of the parent class without running the parent's tests a second time."""
    for name in dir(case):
        if name.startswith("test_") and name not in vars(case):
            setattr(case, name, None)
    return case


@only_its_own
class PictureParts(TI.ExtraParts):
    def with_chunk(self, tag, data): return self.png_file(self.chunks[:1]+[(tag,data)]+self.chunks[1:])
    def test_phys(self): self.assertEqual(["chunk_pHYs"], self.extra(self.with_chunk(b"pHYs", b"Jane Q Pr")))
    def test_chrm(self): self.assertEqual(["chunk_cHRM"], self.extra(self.with_chunk(b"cHRM", self.PROSE[:32])))
    def test_bkgd(self): self.assertEqual(["chunk_bKGD"], self.extra(self.with_chunk(b"bKGD", b"Jane Q")))
    def test_srgb_gama_fine(self):
        self.assertEqual([], self.extra(self.png_file(self.chunks[:1]+[(b"sRGB",b"\0"),(b"gAMA",b"\0\0\xb1\x8f")]+self.chunks[1:])))
    def test_short(self): self.assertIn("picture_data_unfinished", images.extra_parts(self.with_picture_data(zlib.compress(self.raw[:-1])), max_pixels=10**6))
    def raw_alpha(self, extra=b""):
        a = b"\0" + self.picture.getchannel("A").tobytes() + extra
        return images._webp_file([(n, a if n==b"ALPH" else d) for n,d in self.lossy])
    def test_raw_alpha(self):
        self.assertEqual([], self.extra(self.raw_alpha()))
        self.assertIn("bytes_after_the_picture_data", self.extra(self.raw_alpha(self.PROSE)))
    def test_cut(self):
        for chunks, tag in ((self.lossless,b"VP8L"),(self.lossy,b"VP8 "),(self.lossy,b"ALPH")):
            self.assertIn("bytes_after_the_picture_data", self.extra(images._webp_file([(n, d+b"Secret" if n==tag else d) for n,d in chunks])), tag)

    def test_webp_header_and_order(self):
        def parts(chunks):
            return images.extra_parts(images._webp_file(chunks), max_pixels=10**6)

        x, alpha, picture = self.lossy
        self.assertEqual([b"VP8X", b"ALPH", b"VP8 "], [tag for tag, _ in self.lossy])
        profile = (b"ICCP", b"a profile, judged by its hash elsewhere")
        plain = (b"VP8X", b"\0" + x[1][1:])
        with_profile = (b"VP8X", bytes([x[1][0] | 0x20]) + x[1][1:])
        self.assertEqual([], parts([plain, picture]))                              # legal, if unusual
        self.assertEqual([], parts([with_profile, profile, alpha, picture]))
        for name, chunks, word in (
                ("a flag for something that is not there", [(b"VP8X", bytes([x[1][0] | 0x08]) + x[1][1:]), alpha, picture], "chunk_VP8X"),
                ("a profile the header does not announce", [x, profile, alpha, picture], "chunk_VP8X"),
                ("a header of another length", [(b"VP8X", x[1] + b"\0\0"), alpha, picture], "chunk_VP8X"),
                ("a profile after the picture", [with_profile, alpha, picture, profile], "chunk_VP8X"),
                ("two profiles", [with_profile, profile, profile, alpha, picture], "chunk_order"),
                ("a profile without a header", [profile, picture], "chunk_order"),
                ("reserved transparency bits", [x, (b"ALPH", bytes([alpha[1][0] | 0x40]) + alpha[1][1:]), picture], "chunk_ALPH")):
            with self.subTest(case=name):
                found = parts(chunks)
                self.assertTrue(word in found or "picture_data_unreadable" in found, found)



@only_its_own
class SignatureParts(TP.Signatures):
    def test_not_only_picture_blocks(self):
        plain = self.collection().signature
        at = 33
        data = plain[:at] + struct.pack(">I",9)+b"pHYs"+b"Jane Q Pr"+struct.pack(">I",zlib.crc32(b"pHYsJane Q Pr")) + plain[at:]
        result, out = self.prepare(self.with_signature(data))
        self.assertFailed(result, out, "signature_not_only_picture")
        self.assertEqual({"parts": ["chunk_pHYs"]}, self.issue(result, "signature_not_only_picture").detail)

    def test_a_signature_that_is_not_the_selected_one_is_held_to_the_same(self):
        # Every signature of the manifest is published, selected or not.
        plain = self.collection().signature
        chunk = b"pHYs" + b"Jane Q Pr"
        marked = plain[:33] + struct.pack(">I", 9) + chunk + struct.pack(">I", zlib.crc32(chunk)) + plain[33:]
        info = PngImagePlugin.PngInfo()
        info.add_text("Author", "Jane")
        buffer = io.BytesIO()
        Image.open(io.BytesIO(plain)).save(buffer, "PNG", pnginfo=info)
        for data, code in ((marked, "signature_not_only_picture"), (buffer.getvalue(), "signature_carries_private_metadata")):
            with self.subTest(code=code):
                collection = self.collection()
                with open(os.path.join(collection.signatures_dir, "mark-other.png"), "wb") as handle:
                    handle.write(data)
                other = dict(collection.manifest["signatures"][0], id="mark-other", file="mark-other.png",
                             sha256=hashlib.sha256(data).hexdigest())
                collection.manifest["signatures"].append(other)
                collection.write_manifest()
                result = pipeline.run_inspect(collection.inputs())
                self.assertEqual("signatures/mark-other", self.issue(result, code).subject)
                self.assertEqual("block", self.issue(result, code).severity)


@only_its_own
class RecordCounts(TO.Verify):
    def test_counts(self):
        self.finished(issues=self.issues("info", "warn", "warn"))
        self.edit_record(issues={"block": 0, "warn": 0, "info": 0})
        self.assertEqual(["record_contradicts_issues"], self.codes())
    def test_abandon_never_raises(self):
        folder = output.OutputFolder.create_exclusive(self.out)
        folder.write_started({"status": "STARTED"})
        with mock.patch("builtins.open", side_effect=OSError(28, "full", "path")):
            folder.abandon({"status": "FAILED"})


@only_its_own
class EarlierImages(TP.PriorDerivativeYardstick):
    def test_one_floor_is_not_a_pass(self): self.assertIs(False, self.judged((40.0, 25.9), (41.0, 30.0)))
    def test_not_comparable_blocks(self):
        collection = self.collection(kind="open", count=1, widths=(96,), with_priors=True)
        with mock.patch.object(images, "local_difference", side_effect=pipeline.PrepError("local_comparison_impossible")):
            result = pipeline.run_inspect(collection.inputs())
        self.assertEqual(["prior_derivative_not_comparable"], self.codes(result, "block"))


@only_its_own
class LocalSettings(TI.LocalDifference):
    def test_blue(self):
        changed = self.picture.copy(); r, g, b, a = changed.split()
        b.paste(b.crop((194, 194, 206, 206)).point(lambda v: 255 - v if abs(255 - 2 * v) > 90 else 255), (194, 194))
        self.assertGreater(self.measure(self.png(Image.merge("RGBA", (r, g, b, a)))), 3)
    def test_faint_mark_on_flat(self):
        flat = Image.new("RGB", (400, 400), (90, 90, 90)); own = images.make_derivative(self.png(flat), 400, max_pixels=10**6)
        ImageDraw.Draw(flat).rectangle((100, 100, 200, 200), fill=(96, 96, 96))
        self.assertGreater(images.local_difference(self.png(Image.new("RGB", (400, 400), (90, 90, 90))), self.png(flat), own, max_pixels=10**6), 3)
    def test_grid_sizes(self):
        seen = []; real = images._local_errors
        with mock.patch.object(images, "_local_errors", side_effect=lambda a, b, grid: seen.append(grid) or real(a, b, grid)):
            for w, h in ((960, 960), (200, 40)):
                d = self.png(Image.new("RGB", (w, h), (1, 2, 3))); images.local_difference(d, d, d, max_pixels=10**7)
        self.assertEqual([(48, 48)] * 2 + [(25, 5)] * 2, seen)
    def test_hidden_colour_is_ignored(self):
        clear = lambda c: self.png(Image.new("RGBA", (64, 64), c + (0,)))
        self.assertEqual(1.0, images.local_difference(clear((0, 0, 0)), clear((250, 9, 9)), clear((0, 0, 0)), max_pixels=10**6))
    def test_small_change_against_a_master_with_a_profile(self):
        profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
        swapped = profile.replace(b"rXYZ", b"tmp!", 1).replace(b"gXYZ", b"rXYZ", 1).replace(b"tmp!", b"gXYZ", 1)   # red and green change places
        b = io.BytesIO(); self.picture.convert("RGB").save(b, "PNG", icc_profile=swapped); self.master = b.getvalue()
        self.own = images.make_derivative(self.master, 400, max_pixels=10**6)
        changed = images._srgb(Image.open(io.BytesIO(self.master))); ImageDraw.Draw(changed).rectangle((194, 194, 205, 205), fill=(255, 0, 255))
        self.assertGreater(self.measure(self.png(changed)), 3)


@only_its_own
class KeptByIdentity(TI.KeptPicture):
    def test_same_length_other_picture(self):
        def stored(c):
            b = io.BytesIO(); Image.new("RGB", (2100, 2000), c).save(b, "PNG", compress_level=0); return b.getvalue()
        red, blue = stored((255, 0, 0)), stored((0, 0, 255)); self.assertEqual(len(red), len(blue))
        images._decode(red, 10**7, True)
        self.assertEqual((0, 0, 255), images._decode(blue, 10**7, True)[1].getpixel((0, 0)))


class TextInPictures(unittest.TestCase):
    def scan(self, extra, profiles=()):
        b = io.BytesIO(); Image.new("RGBA", (24, 24), (200, 30, 60, 120)).save(b, "PNG")
        data = b.getvalue(); at = len(data) - 12
        data = data[:at] + struct.pack(">I", len(extra)) + b"IDAT" + extra + struct.pack(">I", zlib.crc32(b"IDAT" + extra)) + data[at:]
        return {f["pattern"] for f in privacy.scan_files({"public/artists/t/mark.png": data}, approved_profiles=profiles)}
    def test_not_only_picture(self): self.assertEqual({"not_only_picture"}, self.scan(b"\x01\x02"))
    def test_readable_text(self): self.assertIn("readable_text", self.scan(b"\x01my cat Rex likes tuna and milk..\x01"))
    def test_readable_32(self): self.assertNotIn("readable_text", self.scan(b"\x01my cat Rex likes tuna and milk\x01"))
    def test_run_20(self): self.assertIn("email", self.scan(b"\x01to jane@example.com x\x01"))


class TextBesideAProfile(unittest.TestCase):
    def test_flat_run_is_fine(self): self.assertEqual(set(), privacy._text_in_bytes(b"\x01" + b"u-" * 40 + b"\x01"))
    def test_icc_and_more(self):
        """A picture with an approved profile may still hold nothing else, and its text is read unless approved."""
        profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
        b = io.BytesIO(); Image.new("RGBA", (24, 24), (200, 30, 60, 120)).save(b, "PNG", icc_profile=profile); data = b.getvalue()
        name = b"write to jane@example.com"
        at = data.index(b"iCCP"); size = int.from_bytes(data[at-4:at], "big")
        body = name + data[data.index(b"\0", at + 4):at + 4 + size]
        named = data[:at-4] + struct.pack(">I", len(body)) + b"iCCP" + body + struct.pack(">I", zlib.crc32(b"iCCP" + body)) + data[at + 8 + size:]
        scan = lambda d, ok: {f["pattern"] for f in privacy.scan_files({"public/artists/t/mark.png": d}, approved_profiles=ok)}
        # What stands in an approved profile is approved with it, its name too.
        self.assertEqual(set(), scan(named, [images.color_profile_sha256(named)]))
        self.assertEqual({"email", "color_profile_not_approved"}, scan(named, []))
        phys = data[:33] + struct.pack(">I", 9) + b"pHYs" + b"Jane Q Pr" + struct.pack(">I", zlib.crc32(b"pHYsJane Q Pr")) + data[33:]
        self.assertEqual({"not_only_picture"}, scan(phys, [images.color_profile_sha256(phys)]))


@only_its_own
class PlainFlatSignature(TP.Signatures):
    def test_a_flat_lossless_mark_is_not_taken_for_a_long_number(self):
        # Found by the review: method 0 writes runs such as ":7777777777777777" for flat pictures.
        for size in range(40, 200, 5):
            mark = Image.new("RGBA", (size, size), (0, 0, 0, 0))
            ImageDraw.Draw(mark).rectangle((size // 4, size // 4, size // 2, size // 2), fill=(200, 160, 40, 255))
            buffer = io.BytesIO()
            mark.save(buffer, "WEBP", lossless=True, method=0)
            data = buffer.getvalue()
            self.assertEqual(set(), privacy._text_in_bytes(data), size)
        self.assertEqual({"long_number"}, set(privacy._screen(":" + "7" * 32)))     # what such a run says by itself
        self.assertEqual(set(), privacy._text_in_bytes(b"\0:" + b"7" * 32 + b"\0"))


@only_its_own
class OwnImageMissing(TP.PriorDerivativeYardstick):
    def test_an_earlier_image_is_not_blamed_when_our_own_could_not_be_made(self):
        collection = self.collection(kind="open", count=1, widths=(96,), with_priors=True)
        with mock.patch.object(images, "make_derivative", side_effect=pipeline.PrepError("derivative_encode_failed")):
            result = pipeline.run_inspect(collection.inputs())
        self.assertIn("prior_derivative_not_comparable", self.codes(result, "block"))
        self.assertEqual("own_derivative_missing", self.issue(result, "prior_derivative_not_comparable").detail["reason"])
        self.assertNotIn("derivative_inconsistent_with_master", self.codes(result))


# Imported modules are not test cases of this file.
del TI, TO, TP


if __name__ == "__main__":
    unittest.main()
