"""Unit tests for cozmc_prep.studio.

The studio.js files are short synthetic stubs written to a temp folder that is
removed afterwards. No real Studio source is read.
"""
import dataclasses
import hashlib
import os
import shutil
import tempfile
import threading
import unittest

from cozmc_prep import studio
from cozmc_prep.studio import DOCUMENTED, StudioLimits

UPLOAD_SPELLINGS = ("17825792", "17 * 1024 * 1024", "17*1024*1024", "17*2**20", "17 * 2 ** 20")
EMBEDDED_SPELLINGS = ("24000000", "24e6", "24_000_000")


def stub(upload, embedded, pixels="48000000") -> str:
    return ("const MAX_UPLOAD_BYTES = %s;\nconst MAX_EMBEDDED = %s;\nconst MAX_PIXELS = %s;\n"
            "export function accept(file) { return file.size <= MAX_UPLOAD_BYTES }\n" % (upload, embedded, pixels))


class StudioCase(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="cozmc-studio-test-")
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)

    def write(self, text, *, nested=True, name="case"):
        """Write a studio.js and return the folder to hand to detect_limits."""
        base = os.path.join(self.root, name)
        folder = os.path.join(base, "studio") if nested else base
        os.makedirs(folder, exist_ok=True)
        data = text if isinstance(text, bytes) else text.encode("utf-8")
        with open(os.path.join(folder, "studio.js"), "wb") as handle:
            handle.write(data)
        return base


class DocumentedTests(unittest.TestCase):
    def test_values(self):
        self.assertEqual(DOCUMENTED.upload_bytes, 17_825_792)
        self.assertEqual(DOCUMENTED.upload_bytes, 17 * 1024 * 1024)
        self.assertEqual(DOCUMENTED.embedded_chars, 24_000_000)
        self.assertEqual(DOCUMENTED.art_types, ("image/webp", "image/png", "image/jpeg"))
        self.assertEqual(DOCUMENTED.signature_types, ("image/webp", "image/png"))
        self.assertEqual(DOCUMENTED.source, "documented")
        self.assertIsInstance(DOCUMENTED.note, str)
        self.assertTrue(DOCUMENTED.note)

    def test_no_svg_anywhere(self):
        self.assertNotIn("image/svg+xml", DOCUMENTED.art_types + DOCUMENTED.signature_types)

    def test_frozen(self):
        with self.assertRaises(dataclasses.FrozenInstanceError):
            DOCUMENTED.upload_bytes = 1
        self.assertEqual([f.name for f in dataclasses.fields(StudioLimits)],
                         ["upload_bytes", "embedded_chars", "art_types", "signature_types", "source", "note",
                          "max_pixels", "preset_bytes", "text_maxlength", "source_sha256", "webp_confirmed"])
        self.assertEqual((DOCUMENTED.max_pixels, DOCUMENTED.preset_bytes, DOCUMENTED.text_maxlength),
                         (48_000_000, 50_000_000, 28))
        self.assertIsNone(DOCUMENTED.source_sha256)
        self.assertIs(DOCUMENTED.webp_confirmed, False)


class DetectTests(StudioCase):
    def test_every_listed_spelling_pair(self):
        for i, upload in enumerate(UPLOAD_SPELLINGS):
            for j, embedded in enumerate(EMBEDDED_SPELLINGS):
                found = studio.detect_limits(self.write(stub(upload, embedded), name=f"pair-{i}-{j}"))
                self.assertIsNotNone(found, (upload, embedded))
                self.assertEqual(found.source, "detected")
                self.assertEqual((found.upload_bytes, found.embedded_chars), (17_825_792, 24_000_000))
                self.assertEqual((found.art_types, found.signature_types),
                                 (DOCUMENTED.art_types, DOCUMENTED.signature_types))
                self.assertNotEqual(found.note, DOCUMENTED.note)

    def test_pixel_limit_is_required_too(self):
        self.assertIsNone(studio.detect_limits(self.write(stub("17825792", "24000000", "1"), name="no-pixels")))
        for i, pixels in enumerate(("48000000", "48e6", "48_000_000")):
            found = studio.detect_limits(self.write(stub("17825792", "24000000", pixels), name=f"px-{i}"))
            self.assertEqual((found.source, found.max_pixels), ("detected", 48_000_000))

    def test_built_studio_html_file(self):
        # The shape of the real built Studio: one HTML file with the script inline.
        script = ("const validateImage=async (src,signature=false)=>{\n"
                  "const pattern=signature?/^data:image\\/(png|webp);base64,/i:/^data:image\\/(png|webp|jpeg);base64,/i\n"
                  "if(src.length>24000000) throw Error('x')\nif(image.width*image.height>48000000) throw Error('y')}\n"
                  "if(file.size>17825792) throw Error('z')\n")
        path = os.path.join(self.root, "COZMC Holo Studio.html")
        data = ("<!doctype html><html><body><script>" + script + "</script></body></html>").encode("utf-8")
        with open(path, "wb") as handle:
            handle.write(data)
        found = studio.detect_limits(path)
        self.assertEqual(found.source, "detected")
        self.assertIs(found.webp_confirmed, True)
        self.assertEqual(found.source_sha256, hashlib.sha256(data).hexdigest())
        # the same numbers without the image pattern: detected, but WebP stays unconfirmed
        bare = os.path.join(self.root, "bare.html")
        with open(bare, "w", encoding="utf-8") as handle:
            handle.write("<script>" + stub("17825792", "24000000") + "</script>")
        self.assertIs(studio.detect_limits(bare).webp_confirmed, False)
        # an HTML path is read as that one file, never as a folder
        self.assertIsNone(studio.detect_limits(os.path.join(self.root, "missing.html")))

    def test_fits_pixels(self):
        self.assertTrue(studio.fits_pixels(DOCUMENTED, 6000, 8000))            # exactly the cap
        self.assertFalse(studio.fits_pixels(DOCUMENTED, 6000, 8001))
        for bad in ((0, 10), (10, -1), (True, 10), (10.0, 10), (None, 10)):
            self.assertFalse(studio.fits_pixels(DOCUMENTED, *bad), bad)

    def test_folder_may_be_the_studio_folder_itself(self):
        found = studio.detect_limits(self.write(stub("17825792", "24e6"), nested=False))
        self.assertEqual(found.source, "detected")

    def test_path_objects(self):
        import pathlib
        found = studio.detect_limits(pathlib.Path(self.write(stub("17825792", "24e6"))))
        self.assertEqual(found.source, "detected")

    def test_only_one_number_is_not_enough(self):
        for i, upload in enumerate(UPLOAD_SPELLINGS):
            self.assertIsNone(studio.detect_limits(self.write(stub(upload, "5_000_000"), name=f"up-{i}")))
        for j, embedded in enumerate(EMBEDDED_SPELLINGS):
            self.assertIsNone(studio.detect_limits(self.write(stub("1024", embedded), name=f"em-{j}")))
        self.assertIsNone(studio.detect_limits(self.write(stub("1", "2"), name="neither")))
        self.assertIsNone(studio.detect_limits(self.write("", name="empty")))

    def test_numbers_split_over_two_files_do_not_count(self):
        base = self.write(stub("17825792", "1"))
        with open(os.path.join(base, "studio.js"), "w", encoding="utf-8") as handle:
            handle.write(stub("1", "24000000"))
        self.assertIsNone(studio.detect_limits(base))

    def test_near_misses(self):
        misses = ("117825792", "178257920", "17825792n", "0x17825792", "x17825792", "17825792.5", "1.17825792",
                  "17 * 1024 * 10240", "17*2**200", "17 + 1024 * 1024", "17_825_792")
        for i, upload in enumerate(misses):
            self.assertIsNone(studio.detect_limits(self.write(stub(upload, "24000000"), name=f"u-{i}")), upload)
        misses = ("240000000", "124000000", "24e60", "24e6n", "1.24e6", "'#24e6'", "24_000_0000", "a24e6f",
                  "24.000000", "24 000 000", "2.4e7")
        for j, embedded in enumerate(misses):
            self.assertIsNone(studio.detect_limits(self.write(stub("17825792", embedded), name=f"e-{j}")), embedded)

    def test_missing_file_and_folder(self):
        self.assertIsNone(studio.detect_limits(os.path.join(self.root, "nowhere")))
        empty = os.path.join(self.root, "empty")
        os.makedirs(os.path.join(empty, "studio"))
        self.assertIsNone(studio.detect_limits(empty))
        self.assertIsNone(studio.detect_limits(None))
        self.assertIsNone(studio.detect_limits(12345))
        self.assertIsNone(studio.detect_limits("bad\x00name"))
        self.assertIsNone(studio.detect_limits(""))

    def test_other_file_names_are_not_read(self):
        base = os.path.join(self.root, "other")
        os.makedirs(os.path.join(base, "studio"))
        for name in ("studio.mjs", "Studio.JS.bak", "limits.js"):
            with open(os.path.join(base, "studio", name), "w", encoding="utf-8") as handle:
                handle.write(stub("17825792", "24000000"))
        self.assertIsNone(studio.detect_limits(base))

    def test_huge_file_is_not_read(self):
        filler = "// padding line that carries nothing of interest\n" * (studio._MAX_SOURCE_BYTES // 49 + 1)
        text = stub("17825792", "24000000") + filler
        self.assertGreater(len(text), studio._MAX_SOURCE_BYTES)
        self.assertIsNone(studio.detect_limits(self.write(text, name="huge")))
        at_cap = text[:studio._MAX_SOURCE_BYTES]
        self.assertEqual(studio.detect_limits(self.write(at_cap, name="at-cap")).source, "detected")

    def test_binary_file_is_not_trusted(self):
        text = stub("17825792", "24000000").encode()
        self.assertIsNone(studio.detect_limits(self.write(b"\x00\x01\x02" + text, name="nul")))
        self.assertIsNone(studio.detect_limits(self.write(b"\xff\xfe\x80" + text, name="not-utf8")))
        self.assertIsNone(studio.detect_limits(self.write(os.urandom(4096) + text, name="noise")))
        self.assertIsNone(studio.detect_limits(self.write(text.decode().encode("utf-16"), name="utf16")))

    def test_long_runs_do_not_stall_the_search(self):
        text = "17 " + " " * 2_000_000 + "* x;\n" + "17" * 500_000 + "\n" + "24e" * 500_000 + "\n"
        self.assertIsNone(studio.detect_limits(self.write(text, name="runs")))

    def test_symlink_is_not_followed(self):
        real = self.write(stub("17825792", "24000000"), name="real")
        linked = os.path.join(self.root, "linked", "studio")
        os.makedirs(linked)
        try:
            os.symlink(os.path.join(real, "studio", "studio.js"), os.path.join(linked, "studio.js"))
        except (OSError, NotImplementedError):
            self.skipTest("symlinks are not available here")
        self.assertIsNone(studio.detect_limits(os.path.join(self.root, "linked")))

    def test_folder_named_like_the_file(self):
        base = os.path.join(self.root, "dir")
        os.makedirs(os.path.join(base, "studio", "studio.js"))
        self.assertIsNone(studio.detect_limits(base))

    @unittest.skipUnless(hasattr(os, "mkfifo"), "named pipes are not available here")
    def test_named_pipe_does_not_hang(self):
        base = os.path.join(self.root, "pipe")
        os.makedirs(os.path.join(base, "studio"))
        os.mkfifo(os.path.join(base, "studio", "studio.js"))
        outcome = []
        worker = threading.Thread(target=lambda: outcome.append(studio.detect_limits(base)), daemon=True)
        worker.start()
        worker.join(5)
        self.assertFalse(worker.is_alive(), "detect_limits blocked on a named pipe")
        self.assertEqual(outcome, [None])

    def test_source_is_left_untouched(self):
        base = self.write(stub("17825792", "24000000"))
        path = os.path.join(base, "studio", "studio.js")

        def state():
            with open(path, "rb") as handle:
                return handle.read(), os.stat(path).st_mtime_ns, sorted(os.listdir(os.path.dirname(path)))

        before = state()
        studio.detect_limits(base)
        self.assertEqual(state(), before)

    def test_result_never_carries_source_text(self):
        marker = "SOURCE-TEXT-MARKER"
        found = studio.detect_limits(self.write("// %s\n%s" % (marker, stub("17825792", "24000000"))))
        self.assertNotIn(marker, repr(found))


class FitTests(unittest.TestCase):
    SMALL = StudioLimits(10, 20, ("image/webp",), ("image/webp",), "documented", "test")

    def test_upload_boundary(self):
        self.assertTrue(studio.fits_upload(DOCUMENTED, 17_825_792))
        self.assertFalse(studio.fits_upload(DOCUMENTED, 17_825_793))
        self.assertTrue(studio.fits_upload(DOCUMENTED, 0))
        self.assertTrue(studio.fits_upload(self.SMALL, 10))
        self.assertFalse(studio.fits_upload(self.SMALL, 11))

    def test_upload_rejects_what_is_not_a_size(self):
        for size in (-1, 5.0, "5", None, True):
            self.assertFalse(studio.fits_upload(self.SMALL, size), repr(size))

    def test_embedded_boundary(self):
        lead = "data:image/webp;base64,"
        at_cap = lead + "A" * (24_000_000 - len(lead))
        self.assertEqual(len(at_cap), 24_000_000)
        self.assertTrue(studio.fits_embedded(DOCUMENTED, at_cap))
        self.assertFalse(studio.fits_embedded(DOCUMENTED, at_cap + "A"))
        self.assertTrue(studio.fits_embedded(self.SMALL, "x" * 20))
        self.assertFalse(studio.fits_embedded(self.SMALL, "x" * 21))
        self.assertTrue(studio.fits_embedded(self.SMALL, ""))

    def test_embedded_counts_javascript_string_length(self):
        # one emoji is two UTF-16 units in the Studio's string
        self.assertTrue(studio.fits_embedded(self.SMALL, "\U0001F600" * 10))
        self.assertFalse(studio.fits_embedded(self.SMALL, "\U0001F600" * 10 + "x"))
        self.assertTrue(studio.fits_embedded(self.SMALL, "\u00e9" * 20))
        self.assertFalse(studio.fits_embedded(self.SMALL, "\u00e9" * 21))
        self.assertTrue(studio.fits_embedded(self.SMALL, "\ud800" * 20))        # a lone surrogate is one unit

    def test_embedded_rejects_what_is_not_a_string(self):
        for value in (None, b"data:", 5, ["data:"]):
            self.assertFalse(studio.fits_embedded(self.SMALL, value), repr(value))

    def test_detected_limits_fit_the_same_way(self):
        detected = dataclasses.replace(DOCUMENTED, source="detected")
        self.assertTrue(studio.fits_upload(detected, 17_825_792))
        self.assertFalse(studio.fits_upload(detected, 17_825_793))


if __name__ == "__main__":
    unittest.main()
