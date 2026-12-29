"""End-to-end tests of the pipeline: run_inspect / run_prepare called directly, and the command line
run in a subprocess (``python3 -B prep.py ...``) exactly as a user runs it.

Every input is synthetic and built by tests/py/helpers.py in a temp folder that is removed afterwards:
generated pattern images, a generated ZIP, a generated manifest. No supplied artwork is read. The one
exception to "everything synthetic" is named where it happens: one inspect run uses the renderer kit
that ships in this package (scripts and logo images, not artwork) to cover the default ``--kit``.
"""
import base64
import dataclasses
import io
import json
import os
import random
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import types
import unittest
import zipfile
import zlib
from unittest import mock

from PIL import Image, ImageCms, ImageDraw, ImageFilter, PngImagePlugin

from cozmc_prep import images, pipeline, privacy, studio
from cozmc_prep.codes import PrepError
from cozmc_prep.manifest import STATUS_FIELDS
from cozmc_prep.output import verify_output

from .helpers import (MAX_PIXELS, TOOL_ROOT, Collection, append_bytes, file_sha256, output_files, pattern_image,
                      png_bytes, read_json, run_cli, sha256, tree_snapshot)

CANARY = "Quillon Vandersloot"
NOT_WRITTEN_ON_FAILURE = ("public", "studio", "gallery-additions")
PRESET_CARD_KEYS = ["character", "collection", "artist", "art", "signature", "foil", "stars", "tilt", "nebula",
                    "twinkle", "energy", "flow", "pulse", "seed", "paused", "points"]
LONG_TITLE = "The Guardian Who Walks Between Every Star And Each Tide"


def holds(data: bytes, text: str) -> bool:
    """True when the bytes hold the text in any letter case, as UTF-8 or UTF-16."""
    lowered = data.lower()
    return any(text.lower().encode(encoding) in lowered for encoding in ("utf-8", "utf-16-le", "utf-16-be"))


def keys_everywhere(node) -> set:
    found = set()
    if isinstance(node, dict):
        for key, value in node.items():
            found.add(key)
            found |= keys_everywhere(value)
    elif isinstance(node, list):
        for item in node:
            found |= keys_everywhere(item)
    return found


class PipelineCase(unittest.TestCase):
    def setUp(self):
        # realpath: the output path rules refuse a symlink anywhere in the path, and on some systems
        # the temp folder itself is reached through one.
        self.root = os.path.realpath(tempfile.mkdtemp(prefix="cozmc-pipeline-test-"))
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.count = 0

    def collection(self, **options) -> Collection:
        self.count += 1
        folder = os.path.join(self.root, f"inputs-{self.count}")
        os.mkdir(folder)
        return Collection(folder, **options)

    def out(self, name: str = "out") -> str:
        return os.path.join(self.root, name)

    def prepare(self, collection, name: str = "out", **changes):
        return pipeline.run_prepare(collection.inputs(**changes), self.out(name)), self.out(name)

    def codes(self, result, severity=None) -> list:
        return [issue.code for issue in result.issues if severity is None or issue.severity == severity]

    def issue(self, result, code):
        return next(issue for issue in result.issues if issue.code == code)

    def assertPrepared(self, result, out, status=pipeline.PREPARED):
        self.assertEqual([], [(i.code, i.subject, i.detail) for i in result.issues if i.severity == "block"])
        self.assertEqual(status, result.status)
        self.assertEqual(pipeline.EXIT_CODES[status], result.exit_code)
        self.assertEqual(status, read_json(out, "PREPARATION.json")["status"])
        self.assertEqual({"ok": True, "status": status}, {k: verify_output(out)[k] for k in ("ok", "status")})

    def assertFailed(self, result, out, *codes):
        """FAILED, exit 1, the issue lists written, and no public, Studio or gallery content."""
        self.assertEqual((pipeline.FAILED, 1), (result.status, result.exit_code))
        for code in codes:
            self.assertIn(code, self.codes(result, "block"))
        self.assertEqual(sorted(["PREPARATION.json", "review/ISSUES.md", "review/issues.json", "review/output-hashes.json",
                                 "review/run-result.json"]),
                         sorted(output_files(out)))
        for name in NOT_WRITTEN_ON_FAILURE:
            self.assertFalse(os.path.exists(os.path.join(out, name)))
        record = read_json(out, "PREPARATION.json")
        self.assertEqual("FAILED", record["status"])
        self.assertGreaterEqual(record["issues"]["block"], 1)
        written = {issue["code"] for issue in read_json(out, "review/issues.json")["issues"]}
        self.assertLessEqual(set(codes), written)
        self.assertFalse(verify_output(out)["ok"])

    def assertRecovers(self, failed_out, corrected: Collection, **changes):
        """After a failure, corrected input into a NEW folder succeeds and the failed folder is untouched."""
        before = tree_snapshot(failed_out)
        with self.assertRaises(PrepError) as refused:
            pipeline.run_prepare(corrected.inputs(**changes), failed_out)
        self.assertEqual("output_exists", refused.exception.code)
        result, out = self.prepare(corrected, "recovered", **changes)
        self.assertPrepared(result, out)
        self.assertEqual(before, tree_snapshot(failed_out))


class OrdinaryIntake(PipelineCase):
    EXPECTED_FIXED = {
        "PREPARATION.json", "public/catalog.json", "public/artists/tester/mark-gold.png",
        "gallery-additions/sample-prints.ts", "gallery-additions/sample-prints.json", "review/issues.json",
        "review/ISSUES.md", "review/source-hashes.json", "review/status.json", "review/run-result.json",
        "review/output-hashes.json"}

    def expected_files(self, collection) -> set:
        expected = set(self.EXPECTED_FIXED)
        for artwork_id in collection.ids:
            expected |= {f"public/gallery/sample-prints/{artwork_id}-48.webp",
                         f"public/gallery/sample-prints/{artwork_id}-96.webp",
                         f"public/presets/{artwork_id}.json", f"studio/presets/{artwork_id}.json",
                         f"review/provenance/{artwork_id}.json"}
        return expected

    def test_prepared_for_review_with_every_expected_file(self):
        collection = self.collection()
        result, out = self.prepare(collection, run_label="Synthetic run 1")
        self.assertPrepared(result, out)
        self.assertFalse(result.internal_error)
        self.assertEqual(self.expected_files(collection), set(output_files(out)))

        record = read_json(out, "PREPARATION.json")
        self.assertEqual(["schema", "tool", "python", "pillow", "libwebp", "runLabel", "status", "startedAtUtc",
                          "finishedAtUtc", "inputs", "counts", "issues", "releaseBlockers", "privacyScan",
                          "notes", "outputHashesSha256"], list(record))
        self.assertEqual("cozmc-preparation/1", record["schema"])
        self.assertEqual({"name": "cozmc-artwork-prep", "version": "0.4.0"}, record["tool"])
        self.assertEqual("Synthetic run 1", record["runLabel"])
        self.assertEqual({"artworks": 12, "mastersVerified": 12, "mastersMissing": 0, "derivativesGenerated": 24,
                          "derivativesReused": 0}, record["counts"])
        self.assertEqual({"findings": 0, "items": []}, record["privacyScan"])
        self.assertEqual(0, record["issues"]["block"])
        self.assertEqual(sha256(output_files(out)["review/output-hashes.json"]), record["outputHashesSha256"])
        for note in ("Prepared for review. Not approved for release.",
                     "Mint status, asset IDs, edition sizes, royalties and prices are unknown unless the manifest "
                     "carries evidence.",
                     "Studio presets carry review images, not final mint media."):
            self.assertIn(note, record["notes"])
        for stamp in (record["startedAtUtc"], record["finishedAtUtc"]):
            self.assertRegex(stamp, r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
        inputs = record["inputs"]
        self.assertEqual(file_sha256(collection.manifest_path), inputs["manifestSha256"])
        self.assertEqual(file_sha256(collection.zip_path), inputs["source"]["sha256"])
        self.assertEqual((True, False, True, False, False),
                         (inputs["signaturesSupplied"], inputs["priorDerivativesSupplied"],
                          inputs["approvalChecksumsSupplied"], inputs["symbolismGuideSupplied"],
                          inputs["allowMissingMasters"]))
        self.assertEqual({"uploadBytes": 17825792, "embeddedChars": 24000000, "source": "documented"},
                         {key: inputs["studioLimits"][key] for key in ("uploadBytes", "embeddedChars", "source")})
        # No path of this machine is recorded anywhere.
        for data in output_files(out).values():
            self.assertFalse(holds(data, self.root))

    def test_hash_record_covers_every_file_but_the_two_records(self):
        result, out = self.prepare(self.collection())
        files = output_files(out)
        listed = read_json(out, "review/output-hashes.json")
        self.assertEqual(["files"], list(listed))
        self.assertEqual(sorted(set(files) - {"PREPARATION.json", "review/output-hashes.json"}),
                         [entry["path"] for entry in listed["files"]])
        for entry in listed["files"]:
            self.assertEqual({"path", "bytes", "sha256"}, set(entry))
            self.assertEqual((len(files[entry["path"]]), sha256(files[entry["path"]])), (entry["bytes"], entry["sha256"]))

    def test_derivatives_are_bare_webp_of_the_right_size_and_match_the_catalog(self):
        collection = self.collection()
        result, out = self.prepare(collection)
        files = output_files(out)
        catalog = read_json(out, "public/catalog.json")
        self.assertEqual(collection.ids, [artwork["id"] for artwork in catalog["artworks"]])
        for artwork in catalog["artworks"]:
            self.assertEqual([48, 96], [variant["width"] for variant in artwork["variants"]])
            for variant in artwork["variants"]:
                data = files["public" + variant["src"]]
                info = images.probe(data, max_pixels=MAX_PIXELS)
                self.assertEqual(("image/webp", variant["width"], variant["height"], True),
                                 (info.media_type, info.width, info.height, images.bare(info)))
                self.assertEqual((len(data), sha256(data)), (variant["bytes"], variant["sha256"]))
                # The picture is the master's, whole: it compares well with the master it came from.
                measured = images.consistency(collection.masters[artwork["id"]], data, max_pixels=MAX_PIXELS)
                self.assertTrue(measured["sizeMatch"])
                self.assertGreater(measured["psnr"], 30)
            self.assertEqual(sha256(collection.masters[artwork["id"]]), artwork["masterSha256"])
        self.assertEqual(collection.signature, files["public/artists/tester/mark-gold.png"])
        self.assertEqual(sha256(collection.signature), catalog["signature"]["sha256"])

    def test_no_master_byte_is_written_to_the_output(self):
        collection = self.collection()
        result, out = self.prepare(collection)
        master_hashes = {sha256(data) for data in collection.masters.values()}
        for rel, data in output_files(out).items():
            self.assertNotIn(sha256(data), master_hashes, rel)
            self.assertNotIn(collection.masters["sample-aries"][:64], data, rel)

    def test_finished_folder_passes_the_privacy_scan_including_the_final_record(self):
        result, out = self.prepare(self.collection(with_priors=True), run_label="Synthetic run 2")
        self.assertPrepared(result, out)
        self.assertEqual([], privacy.scan_output(out))

    def test_source_may_be_a_folder(self):
        collection = self.collection()
        folder = os.path.join(collection.root, "masters-folder")
        os.makedirs(os.path.join(folder, "masters"))
        for name, data in collection.zip_members():
            with open(os.path.join(folder, *name.split("/")), "wb") as handle:
                handle.write(data)
        result, out = self.prepare(collection, source=folder)
        self.assertPrepared(result, out)
        source = read_json(out, "PREPARATION.json")["inputs"]["source"]
        self.assertEqual(("directory", "ACCEPTED", None, 13), (source["kind"], source["verdict"], source["sha256"],
                                                              source["memberCount"]))

    def test_through_the_command_line(self):
        collection = self.collection()
        out = self.out()
        done = run_cli(["prepare", *collection.cli_args(), "--out", out, "--run-label", "Synthetic run 3"])
        self.assertEqual((0, ""), (done.returncode, done.stderr))
        self.assertIn("Status: PREPARED_FOR_REVIEW", done.stdout)
        self.assertIn("Privacy scan of the output folder: 0 findings", done.stdout)
        self.assertIn("Note: Prepared for review. Not approved for release.", done.stdout)
        self.assertEqual(self.expected_files(collection), set(output_files(out)))
        self.assertEqual("Synthetic run 3", read_json(out, "PREPARATION.json")["runLabel"])
        checked = run_cli(["verify-output", out])
        self.assertEqual((0, ""), (checked.returncode, checked.stderr))
        # Reworded after review: the command shows that the files are intact, and says what it cannot show.
        self.assertTrue(checked.stdout.endswith(
            "Result: files intact, every listed file matches and nothing else is present\n"
            "Note: PREPARATION.json is not itself covered by a hash; its status was cross-checked against the "
            "hashed review files.\n"), checked.stdout)
        self.assertNotIn("verified,", checked.stdout)
        self.assertIn("Recorded status: PREPARED_FOR_REVIEW\n", checked.stdout)
        self.assertIn("Files listed in the hash record: 69", checked.stdout)
        self.assertIn("Privacy scan of the files before writing: 0 findings\n", done.stdout)

    def test_command_line_echoes_a_path_only_when_it_is_plain_text(self):
        collection = self.collection()
        plain = run_cli(["prepare", *collection.cli_args(), "--out", "plain-out"], cwd=self.root)
        self.assertEqual(0, plain.returncode)
        self.assertIn("Output folder: plain-out\n", plain.stdout)
        odd = os.path.join(self.root, CANARY + " <b>")
        done = run_cli(["prepare", *collection.cli_args(), "--out", odd])
        self.assertEqual(0, done.returncode)
        self.assertRegex(done.stdout, r"Output folder: path_[0-9a-f]{16}\n")
        checked = run_cli(["verify-output", odd])
        self.assertEqual(0, checked.returncode)
        self.assertRegex(checked.stdout, r"Folder: path_[0-9a-f]{16}\n")
        self.assertFalse(holds((done.stdout + done.stderr + checked.stdout + checked.stderr).encode(), CANARY))
        self.assertFalse(holds(output_files(odd)["PREPARATION.json"], CANARY))

    def test_verify_output_command_fails_on_a_changed_file(self):
        result, out = self.prepare(self.collection())
        with open(os.path.join(out, "public", "catalog.json"), "ab") as handle:
            handle.write(b" ")
        checked = run_cli(["verify-output", out])
        self.assertEqual(1, checked.returncode)
        self.assertIn("[problem] file_size_mismatch at public/catalog.json", checked.stdout)
        self.assertIn("NOT verified", checked.stdout)
        self.assertEqual(1, run_cli(["verify-output", os.path.join(self.root, "absent")]).returncode)

    def test_verify_output_does_not_take_an_edited_record_at_its_word(self):
        # After review. PREPARATION.json is covered by no hash, so each folder below verified once
        # its record alone had been edited; the hashed review files say otherwise.
        collection = self.collection(with_priors=True)
        collection.write_checksums([(sha256(collection.masters[artwork_id]), "x") for artwork_id in collection.ids[1:]])
        failed, failed_out = self.prepare(collection, "failed")
        self.assertEqual("FAILED", failed.status)
        collection.write_checksums()
        incomplete, incomplete_out = self.prepare(collection, "incomplete", source=None, allow_missing_masters=True)
        self.assertEqual("INCOMPLETE_MASTERS_NOT_VERIFIED", incomplete.status)
        self.assertEqual(0, run_cli(["verify-output", incomplete_out]).returncode)

        def edit_record(out, **changes):
            record = read_json(out, "PREPARATION.json")
            record.update(changes)
            with open(os.path.join(out, "PREPARATION.json"), "w", encoding="utf-8") as handle:
                json.dump(record, handle, indent=2)

        edit_record(failed_out, status="PREPARED_FOR_REVIEW", releaseBlockers=[], notes=["Approved for release."])
        checked = run_cli(["verify-output", failed_out])
        self.assertEqual(1, checked.returncode)
        self.assertIn("Recorded status: PREPARED_FOR_REVIEW\n", checked.stdout)
        self.assertIn("  [problem] record_contradicts_issues at review/issues.json\n", checked.stdout)
        self.assertRegex(checked.stdout, r"Result: NOT verified, \d problems\n$")
        self.assertNotIn("files intact", checked.stdout)

        edit_record(incomplete_out, status="PREPARED_FOR_REVIEW")
        checked = run_cli(["verify-output", incomplete_out])
        self.assertEqual(1, checked.returncode)
        self.assertIn("  [problem] record_contradicts_source_hashes at review/source-hashes.json\n", checked.stdout)

        # Whatever else is typed into the record's status is not printed back.
        claim = "APPROVED FOR RELEASE (minted, verified)"
        edit_record(incomplete_out, status=claim)
        checked = run_cli(["verify-output", incomplete_out])
        self.assertEqual(1, checked.returncode)
        self.assertIn("Recorded status: not a status this tool writes\n", checked.stdout)
        for word in ("APPROVED", "minted", "verified)"):
            self.assertNotIn(word, checked.stdout + checked.stderr)
        self.assertIn("Recorded status: not readable\n", run_cli(["verify-output", self.out("absent")]).stdout)

    def test_two_runs_are_identical_except_for_the_record(self):
        collection = self.collection(with_priors=True)
        stamps = iter(["2001-01-01T00:00:00Z", "2001-01-01T00:00:09Z", "2002-02-02T00:00:00Z", "2002-02-02T00:00:09Z"])
        first = pipeline.run_prepare(collection.inputs(), self.out("one"), clock=lambda: next(stamps))
        second = pipeline.run_prepare(collection.inputs(), self.out("two"), clock=lambda: next(stamps))
        self.assertPrepared(first, self.out("one"))
        self.assertPrepared(second, self.out("two"))
        one, two = output_files(self.out("one")), output_files(self.out("two"))
        self.assertEqual(one["review/output-hashes.json"], two["review/output-hashes.json"])
        self.assertEqual(set(one), set(two))
        self.assertEqual(["PREPARATION.json"], [rel for rel in one if one[rel] != two[rel]])
        self.assertNotIn(b"PREPARATION.json", one["review/output-hashes.json"])
        # The times are in the record and nowhere else.
        first_record, second_record = json.loads(one["PREPARATION.json"]), json.loads(two["PREPARATION.json"])
        self.assertEqual(("2001-01-01T00:00:00Z", "2001-01-01T00:00:09Z"),
                         (first_record["startedAtUtc"], first_record["finishedAtUtc"]))
        del first_record["startedAtUtc"], first_record["finishedAtUtc"]
        del second_record["startedAtUtc"], second_record["finishedAtUtc"]
        self.assertEqual(first_record, second_record)
        for rel, data in one.items():
            if rel != "PREPARATION.json":
                self.assertNotIn(b"2001-01-01", data, rel)

    def test_status_words_never_claim_more_than_review(self):
        result, out = self.prepare(self.collection())
        self.assertIn(read_json(out, "PREPARATION.json")["status"],
                      ("PREPARED_FOR_REVIEW", "INCOMPLETE_MASTERS_NOT_VERIFIED", "FAILED"))
        for status in (pipeline.STARTED, pipeline.PREPARED, pipeline.INCOMPLETE, pipeline.FAILED):
            self.assertNotRegex(status.lower(), r"ready|approved|released|live|minted")


class Inspect(PipelineCase):
    def test_reports_what_prepare_would_record_and_writes_nothing(self):
        collection = self.collection(with_priors=True)
        before = tree_snapshot(self.root)
        with mock.patch("socket.socket", side_effect=AssertionError("inspect must not open a socket")):
            result = pipeline.run_inspect(collection.inputs())
        self.assertEqual(before, tree_snapshot(self.root))
        self.assertEqual(("inspect", pipeline.PREPARED, 0), (result.command, result.status, result.exit_code))
        # The scan of the built files is made in memory, so inspect makes it too; the second scan,
        # of the written folder, is the one check it cannot make.
        self.assertEqual(["privacy_scan_before_writing"], result.record["checksRun"])
        self.assertEqual(0, result.scan_before_writing)
        self.assertEqual(["privacy_scan_of_output"], result.record["checksNotRun"])
        for absent in ("startedAtUtc", "finishedAtUtc", "outputHashesSha256", "privacyScan"):
            self.assertNotIn(absent, result.record)
        prepared, out = self.prepare(collection)
        self.assertEqual([(i.code, i.severity, i.subject, i.detail) for i in result.issues],
                         [(i.code, i.severity, i.subject, i.detail) for i in prepared.issues])
        self.assertEqual(result.record["counts"], prepared.record["counts"])
        self.assertEqual(result.record["releaseBlockers"], prepared.record["releaseBlockers"])

    def test_is_the_default_command(self):
        collection = self.collection()
        default = run_cli(collection.cli_args())
        named = run_cli(["inspect", *collection.cli_args()])
        self.assertEqual((0, ""), (default.returncode, default.stderr))
        self.assertEqual(named.stdout, default.stdout)
        self.assertIn("cozmc-artwork-prep 0.4.0: inspect\nRead-only: nothing was written.\n"
                      "Status prepare would record: PREPARED_FOR_REVIEW\n", default.stdout)
        self.assertIn("Privacy scan of the files before writing: 0 findings\n", default.stdout)
        self.assertIn("Not checked by inspect: privacy_scan_of_output (the second scan, of the written folder with "
                      "its run record and hash list)\n", default.stdout)

    def test_command_line_leaves_no_trace_anywhere(self):
        collection = self.collection(with_priors=True)
        work = os.path.join(self.root, "read-only-cwd")
        temp = os.path.join(self.root, "tmp")
        home = os.path.join(self.root, "home")
        for folder in (work, temp, home):
            os.mkdir(folder)
        os.chmod(work, 0o555)
        self.addCleanup(os.chmod, work, 0o755)
        package = os.path.join(TOOL_ROOT, "cozmc_prep")

        def caches():
            return sorted(os.path.join(folder, name) for folder, names, _ in os.walk(TOOL_ROOT)
                          for name in names if name == "__pycache__")

        before = (tree_snapshot(self.root), tree_snapshot(package), sorted(os.listdir(TOOL_ROOT)), caches())
        env = {"TMPDIR": temp, "HOME": home, "PYTHONDONTWRITEBYTECODE": ""}
        for args in (collection.cli_args(), ["inspect", *collection.cli_args(), "--json"],
                     ["inspect", *collection.cli_args(source=False), "--allow-missing-masters"]):
            done = run_cli(args, cwd=work, env=env)
            self.assertEqual((0, ""), (done.returncode, done.stderr))
        self.assertEqual(before, (tree_snapshot(self.root), tree_snapshot(package), sorted(os.listdir(TOOL_ROOT)), caches()))
        self.assertEqual(([], [], []), (os.listdir(work), os.listdir(temp), os.listdir(home)))

    def test_launcher_turns_bytecode_off_before_importing_the_package(self):
        with open(os.path.join(TOOL_ROOT, "prep.py"), encoding="utf-8") as handle:
            source = handle.read()
        self.assertLess(source.index("sys.dont_write_bytecode = True"), source.index("from cozmc_prep"))
        # Without -B and with bytecode writing asked for by the environment, the launcher still writes none.
        collection = self.collection()
        env = {key: value for key, value in os.environ.items() if key not in ("PYTHONDONTWRITEBYTECODE", "COZMC_PREP_DEBUG")}
        done = subprocess.run([sys.executable, os.path.join(TOOL_ROOT, "prep.py"), *collection.cli_args()],
                              cwd=self.root, env=env, capture_output=True, text=True, timeout=600)
        self.assertEqual(0, done.returncode)
        self.assertEqual([], [folder for folder, names, _ in os.walk(TOOL_ROOT) if "__pycache__" in names])

    def test_json_report(self):
        collection = self.collection()
        done = run_cli(["inspect", *collection.cli_args(), "--json"])
        report = json.loads(done.stdout)
        self.assertEqual(["command", "status", "exitCode", "issues", "record"], list(report))
        self.assertEqual(("inspect", "PREPARED_FOR_REVIEW", 0), (report["command"], report["status"], report["exitCode"]))
        self.assertEqual({"code", "severity", "subject", "detail"}, set(report["issues"][0]))
        self.assertEqual(12, report["record"]["counts"]["mastersVerified"])

    def test_exit_code_one_when_something_blocks(self):
        collection = self.collection()
        done = run_cli(["inspect", *collection.cli_args(source=False)])
        self.assertEqual(1, done.returncode)
        self.assertIn("Status prepare would record: FAILED", done.stdout)
        self.assertEqual(12, done.stdout.count("[block] master_missing at artworks/sample-"))
        # Nothing was built, so nothing was scanned, and the report does not say otherwise.
        self.assertNotIn("Privacy scan of the files", done.stdout)
        result = pipeline.run_inspect(collection.inputs(source=None))
        self.assertIsNone(result.scan_before_writing)
        self.assertNotIn("checksRun", result.record)

    @unittest.skipUnless(os.path.isdir(pipeline.DEFAULT_KIT), "the renderer kit (kit/) is not in this checkout")
    def test_default_kit_is_the_one_beside_the_launcher(self):
        # Uses the renderer kit shipped in this package (scripts and logo images; no artwork).
        collection = self.collection()
        args = [arg for arg in collection.cli_args() if arg not in ("--kit", collection.kit_dir)]
        done = run_cli(["inspect", *args, "--json"], cwd=self.root)
        self.assertEqual(0, done.returncode)
        result = pipeline.run_inspect(collection.inputs(kit=None))
        self.assertNotIn("kit_incomplete", self.codes(result))

    def test_usage_errors_exit_two(self):
        collection = self.collection()
        for args in ([], ["inspect"], ["prepare", *collection.cli_args()], ["inspect", "--manifest"],
                     ["inspect", *collection.cli_args(), "--unknown-option"], ["verify-output"],
                     ["inspect", *collection.cli_args(), "--approval-checksums-in-source", "README.md"],
                     ["inspect", *collection.cli_args(), "--out", self.out()],
                     ["inspect", "--mani", collection.manifest_path]):
            with self.subTest(args=args[:1] + args[-2:]):
                done = run_cli(args)
                self.assertEqual(2, done.returncode)
                self.assertEqual("", done.stdout)
        self.assertFalse(os.path.exists(self.out()))


class OutputFolderRules(PipelineCase):
    def refused(self, collection, out, code, extra=()):
        before = tree_snapshot(self.root)
        done = run_cli(["prepare", *collection.cli_args(), "--out", out, *extra])
        self.assertEqual(2, done.returncode)
        self.assertEqual("", done.stdout)
        self.assertEqual(f"cozmc-artwork-prep: refused ({code}). Nothing was written.\n", done.stderr)
        self.assertEqual(before, tree_snapshot(self.root))

    def test_existing_folder_missing_parent_symlinked_parent_and_dot_dot_are_refused(self):
        collection = self.collection()
        os.mkdir(self.out("exists"))
        self.refused(collection, self.out("exists"), "output_exists")
        self.refused(collection, os.path.join(self.root, "absent", "out"), "output_parent_missing")
        os.mkdir(self.out("real"))
        os.symlink(self.out("real"), self.out("link"))
        self.refused(collection, os.path.join(self.out("link"), "out"), "output_unsafe_path")
        self.refused(collection, os.path.join(self.out("real"), "..", "out"), "output_unsafe_path")
        os.symlink(os.path.join(self.root, "nowhere"), self.out("dangling"))
        self.refused(collection, self.out("dangling"), "output_unsafe_path")

    def test_same_refusals_from_the_function(self):
        collection = self.collection()
        os.mkdir(self.out("exists"))
        before = tree_snapshot(self.root)
        for out, code in ((self.out("exists"), "output_exists"),
                          (os.path.join(self.root, "absent", "out"), "output_parent_missing"),
                          (os.path.join(self.out("exists"), "..", "out"), "output_unsafe_path")):
            with self.assertRaises(PrepError) as caught:
                pipeline.run_prepare(collection.inputs(), out)
            self.assertEqual(code, caught.exception.code)
        self.assertEqual(before, tree_snapshot(self.root))

    def test_run_label_must_be_plain_text(self):
        collection = self.collection()
        for label in ("made 2026-12-27", "for someone@example.org", "x" * 121, "line\nbreak", "tab\there",
                      "<b>bold</b>", "ends with newline\n", ""):
            with self.subTest(label=label):
                self.refused(collection, self.out(), "run_label_unsafe", ["--run-label", label])
                with self.assertRaises(PrepError):
                    pipeline.run_inspect(collection.inputs(run_label=label))

    def test_run_label_may_not_read_as_a_status_the_tool_never_gives(self):
        # After review: "APPROVED FOR RELEASE, minted and live" was accepted and written into the record.
        collection = self.collection()
        self.refused(collection, self.out(), "run_label_unsafe", ["--run-label", "APPROVED FOR RELEASE, minted and live"])
        for label in ("Minted set", "now released", "Published", "site is LIVE", "verified masters", "masters not verified",
                      "Ready", "ready-to-mint", "approved for the site", "Approved  For release", "(live)", "v2/released"):
            with self.subTest(label=label):
                with self.assertRaises(PrepError) as refused:
                    pipeline.run_inspect(collection.inputs(run_label=label))
                self.assertEqual("run_label_unsafe", refused.exception.code)
        self.assertFalse(os.path.exists(self.out()))
        # Whole words only, and the labels used for the BEX runs still pass.
        for label in ("BEX V31 from the approved masters, Studio limits read from the built Holo Studio",
                      "BEX V31 from Adapter v0.2 derivatives, masters not supplied", "Synthetic run 1",
                      "delivered by hand", "already read", "unverifiedness", "Olive set", "preapproved formats"):
            with self.subTest(label=label):
                self.assertEqual(label, pipeline.run_inspect(collection.inputs(run_label=label)).record["runLabel"])

    def test_invalid_limits_file_is_refused(self):
        collection = self.collection()
        limits = os.path.join(collection.root, "limits.json")
        with open(limits, "w") as handle:
            json.dump({"maxMembers": 0}, handle)
        self.refused(collection, self.out(), "limits_invalid", ["--limits", limits])
        with open(limits, "w") as handle:
            json.dump({"maxMembers": 4}, handle)
        result, out = self.prepare(collection, limits=limits)
        self.assertFailed(result, out, "limit_members")

    @unittest.skipUnless(hasattr(os, "mkfifo"), "this system has no named pipes")
    def test_limits_file_that_is_a_pipe_a_device_or_a_link_is_refused_without_waiting(self):
        # After review: --limits pointed at a named pipe waited for ever (a plain open()).
        collection = self.collection()
        real = os.path.join(collection.root, "limits.json")
        with open(real, "w") as handle:
            json.dump({"maxMembers": 100}, handle)
        pipe = os.path.join(collection.root, "limits-pipe.json")
        os.mkfifo(pipe)
        link = os.path.join(collection.root, "limits-link.json")
        os.symlink(real, link)
        for label, path in (("pipe", pipe), ("device", os.devnull), ("link", link)):
            with self.subTest(label):
                env = {key: value for key, value in os.environ.items() if key != "COZMC_PREP_DEBUG"}
                done = subprocess.run([sys.executable, "-B", os.path.join(TOOL_ROOT, "prep.py"), "prepare",
                                       *collection.cli_args(), "--out", self.out(), "--limits", path],
                                      env=env, capture_output=True, text=True, timeout=60)     # a hang fails here
                self.assertEqual((2, "", "cozmc-artwork-prep: refused (limits_invalid). Nothing was written.\n"),
                                 (done.returncode, done.stdout, done.stderr))
                self.assertFalse(os.path.exists(self.out()))

    def test_output_folder_the_system_will_not_make_is_a_refusal_not_a_traceback(self):
        # After review: --out under a place that refuses mkdir was a PermissionError traceback, exit 1.
        collection = self.collection()
        self.refused(collection, os.path.join(self.root, "n" * 300), "output_unwritable")      # the system's own refusal
        from cozmc_prep import cli
        for error in (PermissionError(1, "Operation not permitted"), OSError(30, "Read-only file system")):
            stdout, stderr = io.StringIO(), io.StringIO()
            before = tree_snapshot(self.root)
            with mock.patch("cozmc_prep.output.os.mkdir", side_effect=error), \
                    mock.patch("sys.stdout", stdout), mock.patch("sys.stderr", stderr):
                code = cli.main(["prepare", *collection.cli_args(), "--out", self.out()])
            self.assertEqual((2, "", "cozmc-artwork-prep: refused (output_unwritable). Nothing was written.\n"),
                             (code, stdout.getvalue(), stderr.getvalue()))
            self.assertEqual(before, tree_snapshot(self.root))

    def test_output_folder_inside_an_input_folder_is_refused(self):
        collection = self.collection(with_priors=True)
        folder_source = os.path.join(collection.root, "masters-folder")
        os.mkdir(folder_source)
        studio_dir = os.path.join(collection.root, "studio-src")
        os.mkdir(studio_dir)
        os.mkdir(os.path.join(collection.signatures_dir, "nested"))
        before = tree_snapshot(self.root)
        for out in (os.path.join(collection.signatures_dir, "out"), os.path.join(collection.prior_dir, "out"),
                    os.path.join(collection.kit_dir, "out"), os.path.join(collection.kit_dir, "assets", "out"),
                    os.path.join(folder_source, "out"), os.path.join(studio_dir, "out"),
                    os.path.join(collection.signatures_dir, "nested", "out")):
            with self.subTest(out=os.path.relpath(out, collection.root)):
                with self.assertRaises(PrepError) as caught:
                    pipeline.run_prepare(collection.inputs(source=folder_source, studio_source=studio_dir), out)
                self.assertEqual("output_inside_input", caught.exception.code)
        self.assertEqual(before, tree_snapshot(self.root))
        done = run_cli(["prepare", *collection.cli_args(), "--out", os.path.join(collection.signatures_dir, "out")])
        self.assertEqual((2, "cozmc-artwork-prep: refused (output_inside_input). Nothing was written.\n"),
                         (done.returncode, done.stderr))
        # Beside the inputs is fine, and so is a folder whose name merely starts like an input folder's.
        result = pipeline.run_prepare(collection.inputs(), os.path.join(collection.root, "signatures-out"))
        self.assertEqual(pipeline.PREPARED, result.status)

    @unittest.skipUnless(os.path.isdir(pipeline.DEFAULT_KIT), "the renderer kit (kit/) is not in this checkout")
    def test_output_folder_inside_the_default_kit_is_refused(self):
        collection = self.collection()
        with self.assertRaises(PrepError) as caught:
            pipeline.run_prepare(collection.inputs(kit=None), os.path.join(pipeline.DEFAULT_KIT, "cozmc-test-out"))
        self.assertEqual("output_inside_input", caught.exception.code)
        self.assertFalse(os.path.exists(os.path.join(pipeline.DEFAULT_KIT, "cozmc-test-out")))

    def test_both_checksum_options_together_are_refused_by_the_function(self):
        collection = self.collection()
        with self.assertRaises(PrepError) as caught:
            pipeline.run_prepare(collection.inputs(approval_checksums_in_source="README.md"), self.out())
        self.assertEqual("options_conflict", caught.exception.code)
        self.assertFalse(os.path.exists(self.out()))


class Masters(PipelineCase):
    def test_corrupted_master_fails_and_a_corrected_input_recovers_in_a_new_folder(self):
        collection = self.collection()
        damaged = bytearray(collection.masters["sample-leo"])
        damaged[len(damaged) // 2] ^= 0x01                         # one bit of one byte
        members = [(name, bytes(damaged) if name == collection.member_names["sample-leo"] else data)
                   for name, data in collection.zip_members()]
        collection.write_zip(members)
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "source_image_not_in_manifest", "master_missing")
        self.assertEqual("artworks/sample-leo", self.issue(result, "master_missing").subject)
        self.assertEqual(1, self.codes(result).count("master_missing"))
        done = run_cli(["prepare", *collection.cli_args(), "--out", self.out("cli")])
        self.assertEqual(1, done.returncode)
        self.assertIn("Status: FAILED", done.stdout)
        self.assertIn("Note: This run failed. Nothing in this folder is to be used.", done.stdout)
        collection.write_zip()
        self.assertRecovers(out, collection)

    def test_missing_master_fails(self):
        collection = self.collection()
        collection.write_zip([member for member in collection.zip_members()
                              if member[0] != collection.member_names["sample-virgo"]])
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "master_missing")
        self.assertEqual(("block", "artworks/sample-virgo"), (self.issue(result, "master_missing").severity,
                                                              self.issue(result, "master_missing").subject))
        collection.write_zip()
        self.assertRecovers(out, collection)

    def test_missing_master_is_not_excused_without_prior_derivatives(self):
        collection = self.collection()
        result, out = self.prepare(collection, source=None, allow_missing_masters=True)
        self.assertFailed(result, out, "master_missing")
        self.assertEqual({"reason": "prior_derivatives_not_supplied"}, self.issue(result, "master_missing").detail)

    def test_allowed_missing_master_takes_verified_prior_derivatives_byte_for_byte(self):
        collection = self.collection(with_priors=True)
        # Prior derivatives the tool itself would not produce (another quality), so a copy is told from a remake.
        for width in collection.widths:
            collection.set_prior("sample-leo", width, images.make_derivative(
                collection.masters["sample-leo"], width, quality=60, max_pixels=MAX_PIXELS))
        collection.write_zip([member for member in collection.zip_members()
                              if member[0] != collection.member_names["sample-leo"]])
        result, out = self.prepare(collection, allow_missing_masters=True)
        self.assertPrepared(result, out, pipeline.INCOMPLETE)
        self.assertEqual(3, result.exit_code)
        missing = self.issue(result, "master_missing")
        self.assertEqual(("warn", "artworks/sample-leo", {"reason": "prior_derivatives_verified"}),
                         (missing.severity, missing.subject, missing.detail))
        files = output_files(out)
        for width in collection.widths:
            self.assertEqual(collection.priors[("sample-leo", width)], files[f"public/gallery/sample-prints/sample-leo-{width}.webp"])
        record = read_json(out, "PREPARATION.json")
        self.assertEqual({"artworks": 12, "mastersVerified": 11, "mastersMissing": 1, "derivativesGenerated": 22,
                          "derivativesReused": 2}, record["counts"])
        self.assertIn("Some or all masters were not supplied. Their web images are prior derivatives that match the "
                      "manifest hashes; they were not compared with the masters.", record["notes"])
        # After review: what was not looked at in a copied file is said, as a warning and in the record.
        copied = [issue for issue in result.issues if issue.code == "copied_derivative_picture_not_compared"]
        self.assertEqual([("warn", "prior-derivatives", {"count": 2})],
                         [(issue.severity, issue.subject, issue.detail) for issue in copied])
        self.assertIn(pipeline.project.NOTE_COPIED_NOT_EXAMINED,
                      record["notes"])
        self.assertIn({"kind": "issue", "severity": "warn", "code": "copied_derivative_picture_not_compared",
                       "count": 1}, record["releaseBlockers"])
        provenance = read_json(out, "review/provenance/sample-leo.json")
        self.assertEqual({"declaredSha256": sha256(collection.masters["sample-leo"]), "verified": False, "bytes": None,
                          "width": None, "height": None, "mode": None, "fullyOpaque": None}, provenance["master"])
        self.assertEqual(["prior_derivative_copied"] * 2, [item["origin"] for item in provenance["derivatives"]])
        self.assertEqual(["generated_from_master"] * 2,
                         [item["origin"] for item in read_json(out, "review/provenance/sample-aries.json")["derivatives"]])
        # The same input without the permission fails, through the command line too.
        done = run_cli(["prepare", *collection.cli_args(), "--out", self.out("strict")])
        self.assertEqual(1, done.returncode)
        done = run_cli(["prepare", *collection.cli_args(), "--out", self.out("allowed"), "--allow-missing-masters"])
        self.assertEqual(3, done.returncode)
        self.assertIn("Status: INCOMPLETE_MASTERS_NOT_VERIFIED", done.stdout)
        self.assertEqual(0, run_cli(["verify-output", self.out("allowed")]).returncode)

    def test_no_source_at_all_with_permission_copies_every_prior_derivative(self):
        collection = self.collection(with_priors=True)
        result, out = self.prepare(collection, source=None, allow_missing_masters=True)
        self.assertPrepared(result, out, pipeline.INCOMPLETE)
        files = output_files(out)
        for (artwork_id, width), data in collection.priors.items():
            self.assertEqual(data, files[f"public/gallery/sample-prints/{artwork_id}-{width}.webp"])
        self.assertEqual({"artworks": 12, "mastersVerified": 0, "mastersMissing": 12, "derivativesGenerated": 0,
                          "derivativesReused": 24}, result.record["counts"])
        self.assertIsNone(result.record["inputs"]["source"])
        self.assertEqual(12, self.codes(result, "warn").count("master_missing"))
        self.assertEqual({"count": 24}, self.issue(result, "copied_derivative_picture_not_compared").detail)
        self.assertEqual(1, self.codes(result).count("copied_derivative_picture_not_compared"))
        self.assertIn(pipeline.project.NOTE_COPIED_NOT_EXAMINED, read_json(out, "PREPARATION.json")["notes"])

    def test_bytes_hidden_in_a_copied_web_image_fail_the_run(self):
        # The reviewer's case: a prior derivative whose VP8 chunk is padded with text still decodes and
        # still counts as bare. It used to be published with a warning; the padding is now found.
        collection = self.collection(with_priors=True)
        good = collection.priors[("sample-leo", 96)]
        size = int.from_bytes(good[16:20], "little")
        self.assertEqual((b"VP8 ", len(good)), (good[12:16], 20 + size + (size & 1)))
        payload = good[20:20 + size] + b"padding that is not picture data " * 4
        body = b"WEBP" + b"VP8 " + len(payload).to_bytes(4, "little") + payload + (b"\x00" if len(payload) & 1 else b"")
        collection.set_prior("sample-leo", 96, b"RIFF" + len(body).to_bytes(4, "little") + body)
        result, out = self.prepare(collection, source=None, allow_missing_masters=True)
        self.assertFailed(result, out, "privacy_scan_finding")
        found = {(i.subject, i.detail["pattern"]) for i in result.issues if i.code == "privacy_scan_finding"}
        self.assertLessEqual({("public/gallery/sample-prints/sample-leo-96.webp", "not_only_picture"),
                              ("public/gallery/sample-prints/sample-leo-96.webp", "readable_text"),
                              ("studio/presets/sample-leo.json", "not_only_picture")}, found)
        for data in output_files(out).values():
            self.assertNotIn(b"padding that is not", data)

    def test_a_run_from_verified_masters_carries_no_copied_image_warning(self):
        collection = self.collection(with_priors=True)
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        self.assertNotIn("copied_derivative_picture_not_compared", self.codes(result))
        self.assertNotIn(pipeline.project.NOTE_COPIED_NOT_EXAMINED, read_json(out, "PREPARATION.json")["notes"])

    def test_prior_derivatives_that_do_not_verify_do_not_excuse_a_missing_master(self):
        webp_with_exif = io.BytesIO()
        exif = Image.Exif()
        exif[0x010E] = "a description"
        pattern_image(4, 96).save(webp_with_exif, "WEBP", quality=80, exif=exif)
        wrong_width = images.make_derivative(png_bytes(pattern_image(4)), 64, quality=82, max_pixels=MAX_PIXELS)
        cases = {
            "prior_derivative_hash_mismatch": lambda c: append_bytes(os.path.join(c.prior_dir, "sample-leo-96.webp"), b"x"),
            "prior_derivative_missing": lambda c: os.remove(os.path.join(c.prior_dir, "sample-leo-48.webp")),
            "prior_derivative_not_bare": lambda c: c.set_prior("sample-leo", 96, webp_with_exif.getvalue()),
            "prior_derivative_width_mismatch": lambda c: c.set_prior("sample-leo", 96, wrong_width),
            "prior_derivative_not_webp": lambda c: c.set_prior("sample-leo", 96, png_bytes(pattern_image(4, 96))),
            "prior_derivative_unreadable": lambda c: c.set_prior("sample-leo", 96, b"RIFF\x10\x00\x00\x00WEBPVP8 junk"),
        }
        for code, damage in cases.items():
            with self.subTest(code=code):
                collection = self.collection(with_priors=True)
                damage(collection)
                result, out = self.prepare(collection, code, source=None, allow_missing_masters=True)
                self.assertFailed(result, out, code, "master_missing")
                blocked = [issue for issue in result.issues if issue.code == "master_missing" and issue.severity == "block"]
                self.assertEqual([("artworks/sample-leo", {"reason": "prior_derivatives_not_verified"})],
                                 [(issue.subject, issue.detail) for issue in blocked])

    def test_incomplete_set_of_prior_derivatives_does_not_excuse_a_missing_master(self):
        collection = self.collection(with_priors=True)
        del collection.manifest["artworks"][4]["priorDerivatives"][0]
        collection.write_manifest()
        result, out = self.prepare(collection, source=None, allow_missing_masters=True)
        self.assertFailed(result, out, "master_missing")
        self.assertEqual({"reason": "prior_derivatives_incomplete"},
                         next(i.detail for i in result.issues if i.code == "master_missing" and i.severity == "block"))

    def test_expectations_about_the_masters_are_checked(self):
        def as_webp(collection):
            buffer = io.BytesIO()
            pattern_image(50).save(buffer, "WEBP", lossless=True)
            collection.set_master("sample-leo", buffer.getvalue())

        def with_transparency(collection):
            image = pattern_image(51).convert("RGBA")
            image.putpixel((3, 3), (0, 0, 0, 0))
            collection.set_master("sample-leo", png_bytes(image))

        cases = [
            (["width"], lambda c: c.set_master("sample-leo", png_bytes(pattern_image(52).resize((300, 256))))),
            (["height"], lambda c: c.set_master("sample-leo", png_bytes(pattern_image(53).resize((256, 200))))),
            (["mediaType"], as_webp),
            (["alpha"], with_transparency),
            (["bytes"], lambda c: (c.manifest["artworks"][4]["master"].update(bytes=5), c.write_manifest())),
        ]
        for fields, change in cases:
            with self.subTest(fields=fields):
                collection = self.collection()
                change(collection)
                result, out = self.prepare(collection, fields[0])
                self.assertFailed(result, out, "master_expectation_mismatch")
                issue = self.issue(result, "master_expectation_mismatch")
                self.assertEqual(("artworks/sample-leo", {"fields": fields}), (issue.subject, issue.detail))
                self.assertNotIn("master_missing", self.codes(result))

    def test_alpha_expectation_transparent_and_any(self):
        collection = self.collection()
        collection.manifest["masters"]["alpha"] = "transparent"
        collection.write_manifest()
        result, out = self.prepare(collection, "transparent")
        self.assertFailed(result, out, "master_expectation_mismatch")
        self.assertEqual(12, self.codes(result).count("master_expectation_mismatch"))
        collection.manifest["masters"]["alpha"] = "any"
        collection.write_manifest()
        result, out = self.prepare(collection, "any")
        self.assertPrepared(result, out)

    def test_two_masters_that_give_the_same_web_image_are_refused(self):
        # The same picture saved twice: different master files, identical derivatives.
        collection = self.collection()
        same_picture = png_bytes(pattern_image(3), compress_level=1)
        self.assertNotEqual(collection.masters["sample-cancer"], same_picture)
        collection.set_master("sample-leo", same_picture)
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "derivative_hash_duplicate")
        self.assertEqual([("artworks/sample-leo", {"width": 48}), ("artworks/sample-leo", {"width": 96})],
                         [(i.subject, i.detail) for i in result.issues if i.code == "derivative_hash_duplicate"])

    def test_master_narrower_than_a_derivative_width_is_not_upscaled(self):
        collection = self.collection(size=64)
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "derivative_upscale_refused")
        self.assertEqual({"width": 96}, self.issue(result, "derivative_upscale_refused").detail)

    def test_oversize_master_against_the_studio_cap(self):
        # A real PNG of more than 17,825,792 bytes: 2600 x 2600 random RGB does not compress.
        noise = Image.frombytes("RGB", (2600, 2600), random.Random(7).randbytes(2600 * 2600 * 3))
        master = png_bytes(noise, compress_level=1)
        self.assertGreater(len(master), 17_825_792)
        collection = self.collection(kind="open", count=1, size=2600, master_images={"sample-01": master})
        collection.write_zip(compression=zipfile.ZIP_STORED)
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        issue = self.issue(result, "master_exceeds_studio_upload")
        self.assertEqual(("warn", "artworks/sample-01", {"bytes": len(master), "limit": 17825792, "basis": "measured"}),
                         (issue.severity, issue.subject, issue.detail))
        files = output_files(out)
        preset = json.loads(files["studio/presets/sample-01.json"])
        prefix = "data:image/webp;base64,"
        self.assertTrue(preset["card"]["art"].startswith(prefix))
        embedded = base64.b64decode(preset["card"]["art"][len(prefix):], validate=True)
        self.assertEqual(files["public/gallery/sample-prints/sample-01-96.webp"], embedded)
        self.assertLess(len(files["studio/presets/sample-01.json"]), 1_000_000)
        self.assertNotEqual(sha256(master), sha256(embedded))
        self.assertIs(False, read_json(out, "review/source-hashes.json")["artworks"][0]["studioUploadFits"])
        self.assertIn({"kind": "issue", "severity": "warn", "code": "master_exceeds_studio_upload", "count": 1},
                      read_json(out, "PREPARATION.json")["releaseBlockers"])

    def test_declared_size_over_the_cap_is_warned_when_the_master_is_not_supplied(self):
        collection = self.collection(with_priors=True)
        collection.manifest["artworks"][0]["master"]["bytes"] = 17_825_793
        collection.manifest["artworks"][1]["master"]["bytes"] = 17_825_792
        collection.write_manifest()
        result, out = self.prepare(collection, source=None, allow_missing_masters=True)
        self.assertPrepared(result, out, pipeline.INCOMPLETE)
        over = [issue for issue in result.issues if issue.code == "master_exceeds_studio_upload"]
        self.assertEqual([("artworks/sample-aries", {"bytes": 17825793, "limit": 17825792, "basis": "declared"})],
                         [(issue.subject, issue.detail) for issue in over])


class ManifestProblems(PipelineCase):
    def test_unknown_field_fails_and_is_never_echoed(self):
        collection = self.collection()
        collection.manifest["artworks"][2][CANARY] = "x"
        collection.write_manifest()
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "manifest_unknown_key")
        self.assertIsNone(result.record["inputs"]["manifestSha256"])
        self.assertEqual(0, result.record["counts"]["artworks"])
        del collection.manifest["artworks"][2][CANARY]
        collection.write_manifest()
        self.assertRecovers(out, collection)

    def test_duplicate_sign_and_duplicate_master_hash(self):
        collection = self.collection()
        collection.manifest["artworks"][1]["sign"] = "aries"
        collection.write_manifest()
        result, out = self.prepare(collection, "sign")
        self.assertFailed(result, out, "sign_duplicate", "sign_missing")

        collection = self.collection()
        collection.manifest["artworks"][1]["master"] = dict(collection.manifest["artworks"][0]["master"])
        collection.write_manifest()
        result, out = self.prepare(collection, "hash")
        self.assertFailed(result, out, "master_hash_duplicate")

    def test_manifest_that_is_not_json(self):
        collection = self.collection()
        with open(collection.manifest_path, "w") as handle:
            handle.write("{ not json " + CANARY)
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "manifest_invalid_json")
        for data in output_files(out).values():
            self.assertFalse(holds(data, CANARY))

    def test_missing_manifest_file(self):
        collection = self.collection()
        result, out = self.prepare(collection, manifest=os.path.join(collection.root, "absent.json"))
        self.assertFailed(result, out, "manifest_unreadable")

    def test_long_title_needs_a_card_label(self):
        collection = self.collection()
        collection.manifest["artworks"][0]["title"] = LONG_TITLE
        collection.write_manifest()
        result, out = self.prepare(collection, "long")
        self.assertFailed(result, out, "title_exceeds_renderer_limit")

        collection.manifest["artworks"][0]["cardLabel"] = "The Guardian"
        collection.write_manifest()
        result, out = self.prepare(collection, "labelled")
        self.assertPrepared(result, out)
        self.assertIn("card_label_needs_approval", self.codes(result, "warn"))
        catalog = read_json(out, "public/catalog.json")
        self.assertEqual((LONG_TITLE, "The Guardian"), (catalog["artworks"][0]["title"], catalog["artworks"][0]["cardLabel"]))
        for folder in ("public", "studio"):
            self.assertEqual("The Guardian", read_json(out, f"{folder}/presets/sample-aries.json")["card"]["character"])
        self.assertEqual(LONG_TITLE, read_json(out, "gallery-additions/sample-prints.json")["artwork"][0]["title"])

    def test_gallery_text_issues(self):
        collection = self.collection()
        result, out = self.prepare(collection, "defaults")
        for code in ("gallery_description_missing", "gallery_cover_not_chosen", "gallery_order_not_chosen"):
            self.assertIn(code, self.codes(result, "warn"))
        # Rewritten after review (this used to assert that nothing was marked without a description):
        # the twelve alt texts are draft copy too, and the one warning of the run says what it covers.
        self.assertEqual([("warn", "manifest", {"description": False, "altTexts": 12})],
                         [(i.severity, i.subject, i.detail) for i in result.issues if i.code == "copy_needs_approval"])
        self.assertEqual("Sample Prints by TESTER.",
                         read_json(out, "gallery-additions/sample-prints.json")["collection"]["description"])

        collection.manifest["collection"].update(description="Twelve generated test patterns.",
                                                 coverArtworkId="sample-leo", galleryOrder=4)
        collection.write_manifest()
        result, out = self.prepare(collection, "chosen")
        self.assertPrepared(result, out)
        self.assertEqual([("warn", "manifest", {"description": True, "altTexts": 12})],
                         [(i.severity, i.subject, i.detail) for i in result.issues if i.code == "copy_needs_approval"])
        self.assertIn({"kind": "issue", "severity": "warn", "code": "copy_needs_approval", "count": 1},
                      read_json(out, "PREPARATION.json")["releaseBlockers"])
        for code in ("gallery_description_missing", "gallery_cover_not_chosen", "gallery_order_not_chosen"):
            self.assertNotIn(code, self.codes(result))
        additions = read_json(out, "gallery-additions/sample-prints.json")["collection"]
        self.assertEqual(("Twelve generated test patterns.", "/gallery/sample-prints/sample-leo-96.webp", 4),
                         (additions["description"], additions["cover"]["src"], additions["order"]))


class Source(PipelineCase):
    def test_extra_unlisted_image_fails(self):
        collection = self.collection()
        collection.write_zip(collection.zip_members() + [("extras/unlisted.png", png_bytes(pattern_image(60)))])
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "source_image_not_in_manifest")
        issue = self.issue(result, "source_image_not_in_manifest")
        self.assertEqual(("member_13", {"index", "name_digest"}), (issue.subject, set(issue.detail)))
        self.assertNotIn("master_missing", self.codes(result))
        collection.write_zip()
        self.assertRecovers(out, collection)

    def test_image_member_the_manifest_does_not_name_is_refused_without_being_decoded(self):
        # Rewritten after review. This used to expect image_unrecognized as well: every image member
        # was decoded before its hash was looked up. An unlisted one is now told from its hash alone.
        collection = self.collection()
        unlisted = [b"this is text, not a PNG", png_bytes(pattern_image(60))]
        collection.write_zip(collection.zip_members() + [("extras/not-an-image.png", unlisted[0]),
                                                         ("extras/unlisted.png", unlisted[1])])
        with mock.patch.object(pipeline.images, "probe", wraps=images.probe) as probe, \
                mock.patch.object(pipeline.archive, "read_member", wraps=pipeline.archive.read_member) as read:
            result, out = self.prepare(collection)
        self.assertFailed(result, out, "source_image_not_in_manifest")
        self.assertEqual(["source_image_not_in_manifest"] * 2, self.codes(result, "block"))
        self.assertEqual(["member_13", "member_14"], [issue.subject for issue in result.issues if issue.severity == "block"])
        # Neither was read again after the inventory, and neither reached the decoder.
        self.assertEqual(set(range(1, 13)), {call.args[2].index for call in read.call_args_list})
        self.assertGreaterEqual(probe.call_count, 13)
        self.assertEqual([], [call for call in probe.call_args_list if call.args[0] in unlisted])

    def test_master_that_does_not_decode_is_reported(self):
        collection = self.collection()
        collection.set_master("sample-leo", b"this is text, not a PNG")
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "image_unrecognized")
        self.assertEqual("member_5", self.issue(result, "image_unrecognized").subject)
        self.assertNotIn("source_image_not_in_manifest", self.codes(result))

    def test_listed_reference_image_is_accepted_and_never_published(self):
        reference = png_bytes(pattern_image(61, 128))
        collection = self.collection()
        collection.manifest["sourceReferences"] = [{"sha256": sha256(reference), "role": "overview"}]
        collection.write_manifest()
        collection.write_zip(collection.zip_members() + [("previews/overview.png", reference)])
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        self.assertEqual([{"sha256": sha256(reference), "role": "overview", "present": True, "bytes": len(reference),
                           "published": False, "mediaType": "image/png", "width": 128, "height": 128, "mode": "RGB",
                           "fullyOpaque": True, "metadata": {}}],
                         read_json(out, "review/source-hashes.json")["references"])
        files = output_files(out)
        self.assertNotIn(sha256(reference), {sha256(data) for data in files.values()})
        for rel, data in files.items():
            if rel.startswith(("public/", "studio/", "gallery-additions/")):
                self.assertNotIn(sha256(reference).encode(), data, rel)
        self.assertEqual(12, len(read_json(out, "public/catalog.json")["artworks"]))

    def test_listed_reference_that_is_absent_is_a_warning(self):
        collection = self.collection()
        collection.manifest["sourceReferences"] = [{"sha256": sha256(b"absent"), "role": "reference"}]
        collection.write_manifest()
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        issue = self.issue(result, "source_reference_missing")
        self.assertEqual(("warn", "sourceReferences/0"), (issue.severity, issue.subject))
        self.assertIs(False, read_json(out, "review/source-hashes.json")["references"][0]["present"])

    def test_hostile_zip_is_rejected_and_nothing_is_extracted_anywhere(self):
        collection = self.collection()
        collection.write_zip(collection.zip_members() + [("../../escaped.txt", b"escaped"),
                                                         ("/absolute-escape.txt", b"escaped too")])
        before = tree_snapshot(self.root)
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "member_traversal", "member_absolute")
        after = tree_snapshot(self.root)
        added = sorted(set(after) - set(before))
        self.assertTrue(all(rel == "out" or rel.startswith("out" + os.sep) for rel in added), added)
        self.assertEqual(before, {rel: facts for rel, facts in after.items() if rel in before})
        for folder in (self.root, os.path.dirname(self.root), os.path.dirname(os.path.dirname(self.root)), os.sep):
            for name in ("escaped.txt", "absolute-escape.txt"):
                self.assertFalse(os.path.lexists(os.path.join(folder, name)))
        # A rejected source hands nothing on: no per-master verdicts, no member list.
        self.assertNotIn("master_missing", self.codes(result))
        self.assertNotIn("source_image_not_in_manifest", self.codes(result))
        source = result.record["inputs"]["source"]
        self.assertEqual(("REJECTED", 0, []), (source["verdict"], source["memberCount"], source["members"]))
        self.assertEqual(0, result.record["counts"]["mastersVerified"])
        done = run_cli(["prepare", *collection.cli_args(), "--out", self.out("cli")])
        self.assertEqual(1, done.returncode)
        self.assertIn("[block] member_traversal at member_13", done.stdout)
        self.assertNotIn("escaped", done.stdout + done.stderr)
        collection.write_zip()
        self.assertRecovers(out, collection)

    def test_symlink_member_and_nested_archive_are_rejected(self):
        collection = self.collection()
        with zipfile.ZipFile(collection.zip_path, "a") as archive:
            link = zipfile.ZipInfo("masters/link.png")
            link.external_attr = (0o120777 << 16)
            archive.writestr(link, "/etc/hostname")
            archive.writestr("inner.zip", b"PK\x05\x06" + b"\x00" * 18)
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "member_symlink", "member_nested_archive")

    def test_source_that_is_not_a_zip(self):
        collection = self.collection()
        with open(collection.zip_path, "wb") as handle:
            handle.write(b"not a zip at all")
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "source_unreadable")

    def test_source_that_changes_after_the_inventory_is_refused(self):
        collection = self.collection()
        real = pipeline.archive.inspect_source

        def inventory_then_change(path, limits, log):
            report = real(path, limits, log)
            members = collection.zip_members()
            members[5] = (members[5][0], png_bytes(pattern_image(90)))       # another picture under the same name
            collection.write_zip(members)
            return report

        with mock.patch.object(pipeline.archive, "inspect_source", inventory_then_change):
            result, out = self.prepare(collection)
        self.assertFailed(result, out, "source_changed")
        self.assertEqual(0, result.record["counts"]["derivativesGenerated"])

    @unittest.skipUnless(hasattr(os, "mkfifo"), "this system has no named pipes")
    def test_pipes_and_links_in_place_of_input_files_are_refused_without_waiting(self):
        collection = self.collection(with_priors=True)

        def as_pipe(path):
            if os.path.lexists(path):
                os.remove(path)
            os.mkfifo(path)

        guide = os.path.join(collection.root, "guide.pdf")
        as_pipe(guide)
        as_pipe(os.path.join(collection.signatures_dir, "mark-gold.png"))
        as_pipe(collection.checksums_path)
        as_pipe(os.path.join(collection.kit_dir, "galaxy.js"))
        as_pipe(os.path.join(collection.kit_dir, "assets", "pipe.png"))
        prior = os.path.join(collection.prior_dir, "sample-leo-96.webp")
        os.rename(prior, prior + ".moved")
        os.symlink(prior + ".moved", prior)
        collection.write_zip([m for m in collection.zip_members() if m[0] != collection.member_names["sample-leo"]])
        result, out = self.prepare(collection, symbolism_guide=guide, allow_missing_masters=True)
        self.assertFailed(result, out, "signature_missing", "approval_checksums_unreadable", "kit_incomplete",
                          "kit_asset_unreadable", "symbolism_document_unreadable", "prior_derivative_missing")
        self.assertEqual({"role": "raster", "reason": "not_a_regular_file"}, self.issue(result, "signature_missing").detail)
        self.assertEqual({"reason": "not_a_regular_file"}, self.issue(result, "approval_checksums_unreadable").detail)
        self.assertEqual({"width": 96, "reason": "unreadable"}, self.issue(result, "prior_derivative_missing").detail)

    def test_inputs_are_not_changed_by_a_run(self):
        collection = self.collection(with_priors=True)
        before = tree_snapshot(collection.root)
        result, out = self.prepare(collection, "full")
        self.assertPrepared(result, out)
        result, out = self.prepare(collection, "copied", source=None, allow_missing_masters=True)
        self.assertPrepared(result, out, pipeline.INCOMPLETE)
        pipeline.run_inspect(collection.inputs())
        after = tree_snapshot(collection.root)
        self.assertEqual(before, after)         # every file: same bytes (SHA-256), same size, same mtime
        for rel in ("masters.zip", os.path.join("signatures", "mark-gold.png"), os.path.join("prior", "sample-leo-96.webp")):
            self.assertEqual("file", after[rel][0])


class ApprovalChecksums(PipelineCase):
    def test_missing_hash_fails(self):
        collection = self.collection()
        collection.write_checksums([(sha256(collection.masters[artwork_id]), "x") for artwork_id in collection.ids[1:]])
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "approval_checksum_missing")
        self.assertEqual("artworks/sample-aries", self.issue(result, "approval_checksum_missing").subject)
        collection.write_checksums()
        self.assertRecovers(out, collection)

    def test_not_supplied_is_a_warning(self):
        collection = self.collection()
        result, out = self.prepare(collection, approval_checksums=None)
        self.assertPrepared(result, out)
        self.assertIn("approval_checksums_not_supplied", self.codes(result, "warn"))
        self.assertIs(False, result.record["inputs"]["approvalChecksumsSupplied"])

    def test_other_layouts_upper_case_and_extra_hashes(self):
        collection = self.collection()
        lines = ["Order\tSign\tPNG\tSHA-256\n"]
        lines += [f"{n:02d}\t{name}\t{sha256(collection.masters[artwork_id]).upper()}\n"
                  for n, (artwork_id, name) in enumerate(collection.member_names.items(), start=1)]
        lines += [f"sha256:{sha256(b'other one')} extra\n", f"{sha256(b'other two')} *also-extra\n",
                  "f" * 65 + " not a hash: one digit too many\n"]
        with open(collection.checksums_path, "w", encoding="utf-8") as handle:
            handle.writelines(lines)
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        extra = self.issue(result, "approval_checksum_not_in_manifest")
        self.assertEqual(("warn", {"count": 2}), (extra.severity, extra.detail))
        recorded = read_json(out, "review/source-hashes.json")["approvalChecksums"]
        self.assertEqual({"supplied": True, "origin": "file", "sha256": sha256("".join(lines).encode()),
                          "hashesListed": 14, "mastersListed": 12, "notInManifest": 2}, recorded)

    def test_unreadable_lists(self):
        cases = {"not_utf8": b"\xff\xfe" + b"00" * 40, "too_large": b"a" * (2**20 + 1)}
        for reason, content in cases.items():
            with self.subTest(reason=reason):
                collection = self.collection()
                with open(collection.checksums_path, "wb") as handle:
                    handle.write(content)
                result, out = self.prepare(collection, reason)
                self.assertFailed(result, out, "approval_checksums_unreadable")
                self.assertEqual({"reason": reason}, self.issue(result, "approval_checksums_unreadable").detail)
        collection = self.collection()
        result, out = self.prepare(collection, approval_checksums=os.path.join(collection.root, "absent"))
        self.assertFailed(result, out, "approval_checksums_unreadable")

    def test_list_read_from_the_source(self):
        collection = self.collection()
        listing = "".join(f"{sha256(data)}  {artwork_id}\n" for artwork_id, data in collection.masters.items())
        collection.write_zip(collection.zip_members() + [("Approved Versions.txt", listing.encode())])
        result, out = self.prepare(collection, approval_checksums=None, approval_checksums_in_source="Approved Versions.txt")
        self.assertPrepared(result, out)
        self.assertIn("approval_checksums_from_same_archive", self.codes(result, "info"))
        self.assertEqual("source_member", read_json(out, "review/source-hashes.json")["approvalChecksums"]["origin"])
        done = run_cli(["inspect", "--manifest", collection.manifest_path, "--source", collection.zip_path,
                        "--signatures", collection.signatures_dir, "--kit", collection.kit_dir,
                        "--approval-checksums-in-source", "Approved Versions.txt"])
        self.assertEqual(0, done.returncode)
        self.assertIn("[info] approval_checksums_from_same_archive", done.stdout)
        self.assertNotIn("Approved Versions", done.stdout)

    def test_list_in_the_source_over_the_size_limit_is_not_read(self):
        collection = self.collection()
        lines = "".join(f"{sha256(data)}  {artwork_id}\n" for artwork_id, data in collection.masters.items())
        filler = "".join(f"{random.Random(n).getrandbits(256):064x}\n" for n in range(2**20 // 65 + 1))
        self.assertGreater(len(lines + filler), 2**20)
        collection.write_zip(collection.zip_members() + [("approved.txt", (lines + filler).encode())])
        result, out = self.prepare(collection, approval_checksums=None, approval_checksums_in_source="approved.txt")
        self.assertFailed(result, out, "approval_checksums_unreadable")
        self.assertEqual({"reason": "too_large"}, self.issue(result, "approval_checksums_unreadable").detail)

    def test_member_named_for_the_list_must_exist_exactly(self):
        collection = self.collection()
        for name in ("readme.md", "README.md ", "masters", CANARY + " <list>.txt"):
            with self.subTest(name=name):
                result = pipeline.run_inspect(collection.inputs(approval_checksums=None, approval_checksums_in_source=name))
                issue = self.issue(result, "approval_checksums_member_not_found")
                self.assertEqual("block", issue.severity)
                self.assertFalse(holds(json.dumps([i.to_dict() for i in result.issues]).encode(), CANARY))
        result, out = self.prepare(collection, source=None, approval_checksums=None, approval_checksums_in_source="README.md")
        self.assertFailed(result, out, "approval_checksums_member_not_found")
        self.assertIs(False, self.issue(result, "approval_checksums_member_not_found").detail["source_accepted"])


class Signatures(PipelineCase):
    def with_signature(self, data: bytes, file: str = "mark-gold.png", keep_hash: bool = False) -> Collection:
        collection = self.collection()
        os.remove(os.path.join(collection.signatures_dir, "mark-gold.png"))
        with open(os.path.join(collection.signatures_dir, file), "wb") as handle:
            handle.write(data)
        collection.manifest["signatures"][0]["file"] = file
        if not keep_hash:
            collection.manifest["signatures"][0]["sha256"] = sha256(data)
        collection.write_manifest()
        return collection

    def test_hash_mismatch_fails_and_recovers(self):
        collection = self.collection()
        with open(os.path.join(collection.signatures_dir, "mark-gold.png"), "ab") as handle:
            handle.write(b"\x00")
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "signature_hash_mismatch")
        issue = self.issue(result, "signature_hash_mismatch")
        self.assertEqual(("signatures/mark-gold", "raster", sha256(collection.signature + b"\x00")),
                         (issue.subject, issue.detail["role"], issue.detail["actual_sha256"]))
        collection.write_signatures()
        self.assertRecovers(out, collection)

    def test_missing_signature_or_folder(self):
        collection = self.collection()
        os.remove(os.path.join(collection.signatures_dir, "mark-gold.png"))
        result, out = self.prepare(collection, "file")
        self.assertFailed(result, out, "signature_missing")
        self.assertEqual({"role": "raster", "reason": "missing"}, self.issue(result, "signature_missing").detail)
        result, out = self.prepare(collection, "folder", signatures=None)
        self.assertFailed(result, out, "signature_missing")
        self.assertEqual("signatures_not_supplied", self.issue(result, "signature_missing").detail["reason"])

    def test_symlinked_signature_file_is_not_followed(self):
        collection = self.collection()
        path = os.path.join(collection.signatures_dir, "mark-gold.png")
        elsewhere = os.path.join(collection.root, "elsewhere.png")
        os.rename(path, elsewhere)
        os.symlink(elsewhere, path)
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "signature_missing")

    def test_opaque_signature_fails(self):
        result, out = self.prepare(self.with_signature(png_bytes(pattern_image(70, 96))))
        self.assertFailed(result, out, "signature_opaque")
        opaque_with_alpha_channel = png_bytes(pattern_image(71, 96).convert("RGBA"))
        result, out = self.prepare(self.with_signature(opaque_with_alpha_channel), "rgba")
        self.assertFailed(result, out, "signature_opaque")

    def test_signature_that_is_not_a_raster_image(self):
        svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h4v4z"/></svg>'
        result, out = self.prepare(self.with_signature(svg), "svg")
        self.assertFailed(result, out, "signature_not_raster")
        result, out = self.prepare(self.with_signature(b"plain text"), "text")
        self.assertFailed(result, out, "signature_not_raster")
        damaged = self.collection().signature[:-20]
        result, out = self.prepare(self.with_signature(damaged), "damaged")
        self.assertFailed(result, out, "signature_not_raster")
        self.assertEqual({"reason": "image_decode_failed"}, self.issue(result, "signature_not_raster").detail)

    def test_extension_must_agree_with_the_bytes(self):
        collection = self.collection()
        result, out = self.prepare(self.with_signature(collection.signature, file="mark-gold.webp"))
        self.assertFailed(result, out, "signature_type_mismatch")

    def test_private_metadata_blocks_and_nothing_is_published(self):
        # Independent review, R1: this was only a warning, and the text went out in public/artists/ and
        # inside every Studio preset.
        image = Image.open(io.BytesIO(self.collection().signature))
        text = PngImagePlugin.PngInfo()
        text.add_text("Author", CANARY)
        with_text = png_bytes(image, pnginfo=text)
        self.assertTrue(holds(with_text, CANARY))
        collection = self.with_signature(with_text)
        result = pipeline.run_inspect(collection.inputs())
        issue = self.issue(result, "signature_carries_private_metadata")
        self.assertEqual(("block", "signatures/mark-gold", {"containers": {"text": len("Author") + 1 + len(CANARY)}}),
                         (issue.severity, issue.subject, issue.detail))
        self.assertNotIn("signature_carries_metadata", self.codes(result))
        self.assertFalse(holds(json.dumps([i.to_dict() for i in result.issues]).encode(), CANARY))
        original = os.path.join(collection.signatures_dir, "mark-gold.png")
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "signature_carries_private_metadata")
        for data in output_files(out).values():
            self.assertFalse(holds(data, CANARY))
        with open(original, "rb") as handle:
            self.assertEqual(with_text, handle.read())          # the supplied mark is never cleaned in place
        self.assertRecovers(out, self.collection())
        # The same in a WebP signature.
        exif = Image.Exif()
        exif[0x010E] = CANARY
        buffer = io.BytesIO()
        image.save(buffer, "WEBP", lossless=True, exif=exif.tobytes())
        result, out = self.prepare(self.with_signature(buffer.getvalue(), file="mark-gold.webp"), "webp")
        self.assertFailed(result, out, "signature_carries_private_metadata")
        self.assertEqual(["exif"], list(self.issue(result, "signature_carries_private_metadata").detail["containers"]))

    def test_bytes_hidden_after_the_picture_data_fail(self):
        plain = self.collection().signature
        at = plain.index(b"IDAT")
        size = int.from_bytes(plain[at - 4:at], "big")
        body = plain[at + 4:at + 4 + size] + CANARY.encode()
        hidden = (plain[:at - 4] + len(body).to_bytes(4, "big") + b"IDAT" + body
                  + zlib.crc32(b"IDAT" + body).to_bytes(4, "big") + plain[at + 8 + size:])
        Image.open(io.BytesIO(hidden)).load()                   # decoders take it without a word
        result, out = self.prepare(self.with_signature(hidden))
        self.assertFailed(result, out, "signature_bytes_after_picture_data")
        self.assertEqual({"bytes": len(CANARY)}, self.issue(result, "signature_bytes_after_picture_data").detail)

    def test_a_colour_profile_needs_its_exact_hash_in_the_manifest(self):
        image = Image.open(io.BytesIO(self.collection().signature))
        profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
        data = png_bytes(image, icc_profile=profile)
        approved = images.color_profile_sha256(data)

        result, out = self.prepare(self.with_signature(data), "undeclared")
        self.assertFailed(result, out, "signature_color_profile_not_approved")
        detail = self.issue(result, "signature_color_profile_not_approved").detail
        self.assertEqual((approved, False), (detail["actual_sha256"], detail["declared"]))

        def declared(signature, value):
            collection = self.with_signature(signature)
            collection.manifest["signatures"][0]["colorProfileSha256"] = value
            collection.write_manifest()
            return collection

        result, out = self.prepare(declared(data, sha256(b"another")), "another")
        self.assertFailed(result, out, "signature_color_profile_not_approved")
        self.assertIs(True, self.issue(result, "signature_color_profile_not_approved").detail["declared"])

        result, out = self.prepare(declared(data, approved), "approved")
        self.assertPrepared(result, out)
        issue = self.issue(result, "signature_carries_metadata")
        self.assertEqual(("info", ["icc"]), (issue.severity, list(issue.detail["containers"])))
        self.assertEqual(data, output_files(out)["public/artists/tester/mark-gold.png"])

        # An approved profile excuses nothing beside it.
        exif = Image.Exif()
        exif[0x013B] = CANARY
        both = png_bytes(image, icc_profile=profile, exif=exif)
        result = pipeline.run_inspect(declared(both, approved).inputs())
        self.assertEqual(["exif"], list(self.issue(result, "signature_carries_private_metadata").detail["containers"]))
        self.assertEqual(pipeline.FAILED, result.status)
        # A PNG names its profile in free text: another name is another hash.
        at = data.index(b"iCCP")
        size = int.from_bytes(data[at - 4:at], "big")
        body = CANARY.encode()[:79] + data[data.index(b"\0", at + 4):at + 4 + size]
        renamed = data[:at - 4] + len(body).to_bytes(4, "big") + b"iCCP" + body \
            + zlib.crc32(b"iCCP" + body).to_bytes(4, "big") + data[at + 8 + size:]
        result = pipeline.run_inspect(declared(renamed, approved).inputs())
        self.assertIn("signature_color_profile_not_approved", self.codes(result, "block"))
        # A bare signature raises none of this.
        result = pipeline.run_inspect(self.collection().inputs())
        self.assertEqual([], [code for code in self.codes(result) if code.startswith("signature_")])

    def test_bytes_after_the_end_of_the_signature_image_fail(self):
        # After review: a signature is published byte for byte, and bytes after its end went with it.
        plain = self.collection().signature
        result, out = self.prepare(self.with_signature(plain + b"trailing: " + CANARY.encode()), "png")
        self.assertFailed(result, out, "signature_trailing_bytes")
        issue = self.issue(result, "signature_trailing_bytes")
        self.assertEqual(("signatures/mark-gold", {"bytes": 10 + len(CANARY)}), (issue.subject, issue.detail))
        self.assertNotIn("signature_carries_private_metadata", self.codes(result))

        buffer = io.BytesIO()
        Image.open(io.BytesIO(plain)).save(buffer, "WEBP", lossless=True)
        webp = buffer.getvalue()
        result, out = self.prepare(self.with_signature(webp, file="mark-gold.webp"), "webp-plain")
        self.assertPrepared(result, out)
        self.assertEqual([], [code for code in self.codes(result) if code.startswith("signature_")])
        result, out = self.prepare(self.with_signature(webp + b"\x00\x00", file="mark-gold.webp"), "webp")
        self.assertFailed(result, out, "signature_trailing_bytes")
        self.assertEqual({"bytes": 2}, self.issue(result, "signature_trailing_bytes").detail)

    def test_vector_file_is_checked_and_not_published(self):
        svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h4v4z"/></svg>'
        collection = self.collection()
        collection.manifest["signatures"][0].update(vectorFile="mark-gold.svg", vectorSha256=sha256(svg))
        collection.write_manifest()
        result, out = self.prepare(collection, "absent")
        self.assertFailed(result, out, "signature_missing")
        self.assertEqual("vector", self.issue(result, "signature_missing").detail["role"])
        with open(os.path.join(collection.signatures_dir, "mark-gold.svg"), "wb") as handle:
            handle.write(svg + b" ")
        result, out = self.prepare(collection, "changed")
        self.assertFailed(result, out, "signature_hash_mismatch")
        not_svg = png_bytes(pattern_image(72, 32))
        with open(os.path.join(collection.signatures_dir, "mark-gold.svg"), "wb") as handle:
            handle.write(not_svg)
        collection.manifest["signatures"][0]["vectorSha256"] = sha256(not_svg)
        collection.write_manifest()
        result, out = self.prepare(collection, "not-svg")
        self.assertFailed(result, out, "signature_vector_not_svg")
        with open(os.path.join(collection.signatures_dir, "mark-gold.svg"), "wb") as handle:
            handle.write(svg)
        collection.manifest["signatures"][0]["vectorSha256"] = sha256(svg)
        collection.write_manifest()
        result, out = self.prepare(collection, "good")
        self.assertPrepared(result, out)
        self.assertEqual({"file": "mark-gold.svg", "sha256": sha256(svg), "verified": True, "published": False},
                         read_json(out, "review/source-hashes.json")["signatures"][0]["vector"])
        self.assertEqual([], [rel for rel in output_files(out) if rel.endswith(".svg")])


class PriorDerivativesWithMasters(PipelineCase):
    def test_comparison_with_the_master_is_recorded(self):
        collection = self.collection(with_priors=True)
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        checks = read_json(out, "review/provenance/sample-leo.json")["priorDerivativeChecks"]
        self.assertEqual([48, 96], [check["width"] for check in checks])
        for check in checks:
            self.assertEqual(["width", "sha256", "sizeMatch", "psnr", "edgePsnr"], list(check))
            self.assertEqual(sha256(collection.priors[("sample-leo", check["width"])]), check["sha256"])
            self.assertIs(True, check["sizeMatch"])
            self.assertGreaterEqual(check["psnr"], pipeline.MIN_PSNR)
            self.assertGreaterEqual(check["edgePsnr"], pipeline.MIN_EDGE_PSNR)
        recorded = read_json(out, "review/source-hashes.json")["artworks"][4]["priorDerivatives"]
        self.assertEqual(["compared", "compared"], [entry["use"] for entry in recorded])
        self.assertTrue(result.record["inputs"]["priorDerivativesSupplied"])
        self.assertEqual(24, result.record["counts"]["derivativesGenerated"])

    def test_supplied_prior_derivatives_are_never_used_when_the_master_is_present(self):
        collection = self.collection(with_priors=True)
        other_quality = images.make_derivative(collection.masters["sample-leo"], 96, quality=90, max_pixels=MAX_PIXELS)
        collection.set_prior("sample-leo", 96, other_quality)
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        written = output_files(out)["public/gallery/sample-prints/sample-leo-96.webp"]
        self.assertNotEqual(other_quality, written)
        self.assertEqual(images.make_derivative(collection.masters["sample-leo"], 96, quality=82, max_pixels=MAX_PIXELS), written)

    def test_a_clearly_weaker_copy_is_refused_and_leaving_it_out_recovers(self):
        collection = self.collection(with_priors=True)
        weak = images.make_derivative(collection.masters["sample-leo"], 96, quality=30, max_pixels=MAX_PIXELS)
        collection.set_prior("sample-leo", 96, weak)
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "prior_derivative_differs_locally")
        self.assertRecovers(out, collection, prior_derivatives=None)

    def test_prior_derivative_that_is_another_picture_fails(self):
        collection = self.collection(with_priors=True)
        other = images.make_derivative(png_bytes(pattern_image(77)), 96, quality=82, max_pixels=MAX_PIXELS)
        collection.set_prior("sample-leo", 96, other)
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "derivative_inconsistent_with_master")
        issue = self.issue(result, "derivative_inconsistent_with_master")
        self.assertEqual(("artworks/sample-leo", 96, True), (issue.subject, issue.detail["width"], issue.detail["sizeMatch"]))
        self.assertLess(issue.detail["psnr"], pipeline.MIN_PSNR)
        self.assertEqual(1, self.codes(result).count("derivative_inconsistent_with_master"))

    def test_cropped_prior_derivative_fails(self):
        collection = self.collection(with_priors=True)
        cropped = pattern_image(4).crop((40, 40, 232, 232))               # the middle, corners cut away
        collection.set_prior("sample-leo", 96, images.make_derivative(png_bytes(cropped), 96, quality=82, max_pixels=MAX_PIXELS))
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "derivative_inconsistent_with_master")

    def test_prior_derivative_of_another_shape_fails_on_size(self):
        collection = self.collection(with_priors=True)
        squashed = pattern_image(4).resize((256, 128))
        collection.set_prior("sample-leo", 96, images.make_derivative(png_bytes(squashed), 96, quality=82, max_pixels=MAX_PIXELS))
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "derivative_inconsistent_with_master")
        self.assertIs(False, self.issue(result, "derivative_inconsistent_with_master").detail["sizeMatch"])

    def test_changed_or_missing_prior_derivative_fails_even_with_the_master_present(self):
        collection = self.collection(with_priors=True)
        with open(os.path.join(collection.prior_dir, "sample-leo-96.webp"), "ab") as handle:
            handle.write(b"x")
        result, out = self.prepare(collection, "changed")
        self.assertFailed(result, out, "prior_derivative_hash_mismatch")
        os.remove(os.path.join(collection.prior_dir, "sample-leo-96.webp"))
        result, out = self.prepare(collection, "missing")
        self.assertFailed(result, out, "prior_derivative_missing")

    def test_listed_but_not_supplied_is_noted_once(self):
        collection = self.collection(with_priors=True)
        result, out = self.prepare(collection, prior_derivatives=None)
        self.assertPrepared(result, out)
        issue = self.issue(result, "prior_derivatives_not_compared")
        self.assertEqual(("info", {"artworks": 12}), (issue.severity, issue.detail))
        self.assertEqual([], read_json(out, "review/provenance/sample-leo.json")["priorDerivativeChecks"])


class Presets(PipelineCase):
    def test_both_presets_exact_keys_order_and_values(self):
        collection = self.collection()
        result, out = self.prepare(collection)
        files = output_files(out)
        for artwork_id in collection.ids:
            seed = int(sha256(collection.masters[artwork_id])[:8], 16)
            for folder in ("public", "studio"):
                text = files[f"{folder}/presets/{artwork_id}.json"].decode("utf-8")
                pairs = json.loads(text, object_pairs_hook=list)
                self.assertEqual(["format", "card"], [key for key, _ in pairs])
                self.assertEqual(PRESET_CARD_KEYS, [key for key, _ in pairs[1][1]])
                preset = json.loads(text)
                self.assertEqual("cozmc-galaxy-v1", preset["format"])
                card = preset["card"]
                self.assertEqual((0, 0, 0, 0, 0, []), (card["nebula"], card["twinkle"], card["energy"], card["flow"],
                                                       card["pulse"], card["points"]))
                self.assertEqual((72, 68, 12, seed, False), (card["foil"], card["stars"], card["tilt"], card["seed"],
                                                             card["paused"]))
                self.assertEqual(("Sample Prints", "TESTER"), (card["collection"], card["artist"]))
                # The written text is exactly the one JSON format.
                self.assertEqual(json.dumps(preset, indent=2, ensure_ascii=False, sort_keys=False) + "\n", text)
            website = json.loads(files[f"public/presets/{artwork_id}.json"])["card"]
            self.assertEqual((f"/gallery/sample-prints/{artwork_id}-96.webp", "/artists/tester/mark-gold.png"),
                             (website["art"], website["signature"]))
            self.assertIn("public" + website["art"], files)
            self.assertIn("public" + website["signature"], files)

    def test_studio_data_uris_decode_to_exactly_the_public_bytes(self):
        collection = self.collection()
        result, out = self.prepare(collection)
        files = output_files(out)
        for artwork_id in collection.ids:
            studio = json.loads(files[f"studio/presets/{artwork_id}.json"])["card"]
            website = json.loads(files[f"public/presets/{artwork_id}.json"])["card"]
            art = re.fullmatch(r"data:image/webp;base64,([A-Za-z0-9+/]+={0,2})", studio["art"])
            mark = re.fullmatch(r"data:image/png;base64,([A-Za-z0-9+/]+={0,2})", studio["signature"])
            self.assertEqual(files["public" + website["art"]], base64.b64decode(art.group(1), validate=True))
            self.assertEqual(files["public" + website["signature"]], base64.b64decode(mark.group(1), validate=True))
            for key in PRESET_CARD_KEYS:
                if key not in ("art", "signature"):
                    self.assertEqual(website[key], studio[key])
        self.assertIn("studio_webp_import_unverified", self.codes(result, "info"))
        self.assertIn("opaque_background_nebula_hidden", self.codes(result, "info"))
        self.assertEqual(1, self.codes(result).count("opaque_background_nebula_hidden"))

    def test_provenance_binds_the_written_files(self):
        collection = self.collection()
        result, out = self.prepare(collection)
        files = output_files(out)
        for artwork_id in collection.ids:
            record = json.loads(files[f"review/provenance/{artwork_id}.json"])
            self.assertEqual(sha256(collection.masters[artwork_id]), record["master"]["declaredSha256"])
            self.assertIs(True, record["master"]["verified"])
            for item in record["derivatives"]:
                self.assertEqual((len(files[item["path"]]), sha256(files[item["path"]])), (item["bytes"], item["sha256"]))
            self.assertEqual(sha256(files[record["signature"]["path"]]), record["signature"]["sha256"])
            for kind in ("website", "studio"):
                self.assertEqual(sha256(files[record["presets"][kind]["path"]]), record["presets"][kind]["sha256"])
            self.assertEqual(["cozmc-card.js", "galaxy.js", "nebula.js", "assets/logo.png"],
                             [item["file"] for item in record["kit"]])
            self.assertEqual(sha256(b"// stand-in for galaxy.js\n"), record["kit"][1]["sha256"])

    def test_gallery_typescript_holds_the_same_data_as_the_json(self):
        collection = self.collection()
        result, out = self.prepare(collection)
        files = output_files(out)
        text = files["gallery-additions/sample-prints.ts"].decode("utf-8")
        additions = json.loads(files["gallery-additions/sample-prints.json"])
        decoder = json.JSONDecoder()
        marker_one = "export const SAMPLE_PRINTS_COLLECTION: GalleryCollection = "
        marker_two = "export const SAMPLE_PRINTS_ARTWORK: GalleryArtwork[] = "
        self.assertEqual(additions["collection"], decoder.raw_decode(text, text.index(marker_one) + len(marker_one))[0])
        self.assertEqual(additions["artwork"], decoder.raw_decode(text, text.index(marker_two) + len(marker_two))[0])
        self.assertIn("import type { GalleryArtwork, GalleryCollection } from '../types'\n", text)
        self.assertEqual({"id", "collection", "title", "image", "description", "visible", "order"}, set(additions["artwork"][0]))
        self.assertEqual({"id", "name", "description", "cover", "visible", "order"}, set(additions["collection"]))
        self.assertTrue(all(entry["description"] == "Art by TESTER." for entry in additions["artwork"]))
        for entry in additions["artwork"]:
            self.assertIn("public" + entry["image"]["src"], files)

    def test_reviewed_glow_points_are_left_out_with_a_warning(self):
        collection = self.collection()
        collection.manifest["artworks"][0]["glow"] = {
            "points": [{"x": 0.5, "y": 0.5, "color": "#ffcc00", "radius": 0.1}],
            "review": {"state": "approved", "evidence": "record G-1", "facesReviewed": 1}}
        collection.write_manifest()
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        issue = self.issue(result, "glow_points_not_applied")
        self.assertEqual(("warn", "artworks/sample-aries", {"points": 1}), (issue.severity, issue.subject, issue.detail))
        self.assertEqual([], read_json(out, "public/presets/sample-aries.json")["card"]["points"])


class Statuses(PipelineCase):
    def test_all_six_are_written_separately_and_none_is_inferred(self):
        collection = self.collection()
        collection.manifest["status"] = {"artworkApproval": {"state": "approved", "evidence": "record A-1"}}
        collection.write_manifest()
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        status = read_json(out, "review/status.json")
        self.assertEqual(list(STATUS_FIELDS), list(status["collection"]))
        self.assertEqual({"state": "approved", "evidence": "record A-1"}, status["collection"]["artworkApproval"])
        for name in STATUS_FIELDS[1:]:
            self.assertEqual({"state": "unknown", "evidence": None}, status["collection"][name], name)
        self.assertEqual(12, len(status["artworks"]))
        for entry in status["artworks"]:
            self.assertEqual(list(STATUS_FIELDS), list(entry["status"]))
            for name in STATUS_FIELDS[1:]:
                self.assertEqual("unknown", entry["status"][name]["state"])
        blockers = [blocker for blocker in read_json(out, "PREPARATION.json")["releaseBlockers"] if blocker["kind"] == "status"]
        self.assertEqual([{"kind": "status", "scope": "collection", "field": name, "state": "unknown"}
                          for name in STATUS_FIELDS[1:]], blockers)
        self.assertEqual("unknown", read_json(out, "public/catalog.json")["artworks"][0]["mintStatus"])
        self.assertEqual("PREPARED_FOR_REVIEW", read_json(out, "PREPARATION.json")["status"])
        self.assertIn("approval_reference_not_verified", self.codes(result, "info"))
        self.assertEqual(1, self.codes(result).count("approval_reference_not_verified"))

    def test_every_status_approved_still_leaves_mint_status_and_warnings_as_blockers(self):
        collection = self.collection()
        collection.manifest["status"] = {name: {"state": "approved", "evidence": "record X-1"}
                                         for name in STATUS_FIELDS if name != "mintStatus"}
        collection.write_manifest()
        result, out = self.prepare(collection)
        blockers = read_json(out, "PREPARATION.json")["releaseBlockers"]
        self.assertEqual([{"kind": "status", "scope": "collection", "field": "mintStatus", "state": "unknown"}],
                         [blocker for blocker in blockers if blocker["kind"] == "status"])
        self.assertIn({"kind": "issue", "severity": "warn", "code": "gallery_cover_not_chosen", "count": 1}, blockers)
        self.assertEqual("PREPARED_FOR_REVIEW", read_json(out, "PREPARATION.json")["status"])

    def test_evidence_stays_in_the_private_status_file(self):
        evidence = ("Handoff README (SHA-256 " + "ab" * 32 + "), signed 2026-12-27 at 07:45 by " + CANARY)
        collection = self.collection()
        collection.manifest["status"] = {"artworkApproval": {"state": "approved", "evidence": evidence}}
        collection.write_manifest()
        out = self.out()
        done = run_cli(["prepare", *collection.cli_args(), "--out", out])
        # A date, a time and a hash in an approval reference do not fail the output scan.
        self.assertEqual((0, ""), (done.returncode, done.stderr))
        self.assertFalse(holds(done.stdout.encode(), CANARY))
        holders = sorted(rel for rel, data in output_files(out).items() if holds(data, CANARY))
        self.assertEqual(["review/status.json"], holders)
        self.assertEqual(evidence, read_json(out, "review/status.json")["collection"]["artworkApproval"]["evidence"])

    def test_unknowns_stay_unknown(self):
        collection = self.collection(with_priors=True)
        result, out = self.prepare(collection)
        forbidden = re.compile(r"asaid|assetid|explorer|price|royalt|edition", re.IGNORECASE)
        for rel, data in output_files(out).items():
            if rel.endswith(".json"):
                keys = keys_everywhere(json.loads(data))
                self.assertEqual([], sorted(key for key in keys if forbidden.search(key)), rel)
            elif rel.endswith(".ts"):
                keys = re.findall(r'"([^"\\]+)":', data.decode("utf-8"))
                self.assertEqual([], [key for key in keys if forbidden.search(key)], rel)
        self.assertNotIn(b"https://", output_files(out)["gallery-additions/sample-prints.ts"])

    def test_minted_artwork_with_evidence_and_asset_id(self):
        collection = self.collection()
        collection.manifest["artworks"][2]["status"] = {
            "mintStatus": {"state": "minted", "evidence": "record M-3", "assetId": 3135550199}}
        collection.write_manifest()
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)         # a ten-digit asset id does not trip the output scan
        additions = read_json(out, "gallery-additions/sample-prints.json")["artwork"]
        self.assertEqual([None, None, 3135550199, None], [entry.get("asaId") for entry in additions[:4]])
        self.assertIn(b'"asaId": 3135550199,', output_files(out)["gallery-additions/sample-prints.ts"])
        self.assertNotIn("explorerUrl", keys_everywhere(additions))
        catalog = read_json(out, "public/catalog.json")
        self.assertEqual(["unknown", "minted"], [catalog["artworks"][n]["mintStatus"] for n in (1, 2)])
        self.assertNotIn(b"3135550199", output_files(out)["public/catalog.json"])
        status = read_json(out, "review/status.json")
        self.assertEqual({"state": "minted", "evidence": "record M-3", "assetId": 3135550199},
                         status["artworks"][2]["status"]["mintStatus"])
        self.assertEqual({"state": "unknown", "evidence": None}, status["collection"]["mintStatus"])
        self.assertIn({"kind": "status", "scope": "artwork", "artworkId": "sample-gemini", "field": "mintStatus",
                       "state": "minted"}, read_json(out, "PREPARATION.json")["releaseBlockers"])


class Privacy(PipelineCase):
    def run_both_ways(self, collection, expect_failed=False):
        """Prepare through the function and through the command line; return every byte that came out."""
        result, out = self.prepare(collection, "function")
        done = run_cli(["prepare", *collection.cli_args(), "--out", self.out("cli")])
        inspected = run_cli(["inspect", *collection.cli_args(), "--json"])
        self.assertEqual(pipeline.FAILED if expect_failed else pipeline.PREPARED, result.status)
        self.assertEqual(1 if expect_failed else 0, done.returncode)
        produced = dict(output_files(out))
        produced.update({"cli/" + rel: data for rel, data in output_files(self.out("cli")).items()})
        produced["stdout"] = (done.stdout + inspected.stdout).encode("utf-8")
        produced["stderr"] = (done.stderr + inspected.stderr).encode("utf-8")
        produced["issues"] = json.dumps([issue.to_dict() for issue in result.issues]).encode("utf-8")
        return produced

    def assertCanaryAbsent(self, produced, canary=CANARY):
        self.assertEqual([], sorted(name for name, data in produced.items() if holds(data, canary)))

    def test_canary_in_a_master_text_chunk(self):
        text = PngImagePlugin.PngInfo()
        text.add_text("Comment", "Commissioned by " + CANARY)
        text.add_itxt("Description", "For " + CANARY, lang="en")
        master = png_bytes(pattern_image(4), pnginfo=text)
        self.assertTrue(holds(master, CANARY))
        collection = self.collection()
        collection.set_master("sample-leo", master)
        produced = self.run_both_ways(collection)
        self.assertCanaryAbsent(produced)
        result = pipeline.run_inspect(collection.inputs())
        issue = self.issue(result, "master_carries_metadata")
        self.assertEqual(("info", "artworks/sample-leo", ["text"]), (issue.severity, issue.subject, list(issue.detail["containers"])))
        info = images.probe(produced["public/gallery/sample-prints/sample-leo-96.webp"], max_pixels=MAX_PIXELS)
        self.assertTrue(images.bare(info))

    def test_canary_in_master_exif_and_xmp(self):
        exif = Image.Exif()
        exif[0x013B] = CANARY                    # Artist
        master = png_bytes(pattern_image(4), exif=exif)
        self.assertTrue(holds(master, CANARY))
        collection = self.collection()
        collection.set_master("sample-leo", master)
        self.assertCanaryAbsent(self.run_both_ways(collection))

    def test_canary_in_a_non_image_member(self):
        collection = self.collection()
        collection.write_zip(collection.zip_members() + [
            ("notes/client.txt", f"Private commission for {CANARY}, born 1990-04-17.".encode()),
            ("notes/client.json", json.dumps({"customer": CANARY}).encode())])
        self.assertCanaryAbsent(self.run_both_ways(collection))

    def test_canary_in_a_manifest_unknown_key_and_value(self):
        collection = self.collection()
        collection.manifest["artworks"][3][CANARY] = "x"
        collection.manifest["collection"]["commissionedFor"] = CANARY
        collection.manifest["customerName"] = CANARY
        collection.write_manifest()
        produced = self.run_both_ways(collection, expect_failed=True)
        self.assertCanaryAbsent(produced)
        self.assertIn(b"manifest_unknown_key", produced["review/issues.json"])
        self.assertIn(b"manifest_private_field", produced["review/issues.json"])

    def test_canary_in_member_names_plain_and_not_plain(self):
        collection = self.collection()
        collection.member_names["sample-aries"] = f"masters/{CANARY} aries.png"             # plain-looking
        collection.member_names["sample-taurus"] = f"masters/{CANARY}'s taurus (final).png"  # not plain text
        collection.member_names["sample-gemini"] = f"masters/{CANARY.upper()} \u00e9toile.png"
        collection.write_zip(collection.zip_members() + [(f"{CANARY}/notes.txt", b"nothing private in here")])
        collection.write_checksums()
        produced = self.run_both_ways(collection)
        self.assertCanaryAbsent(produced)
        self.assertCanaryAbsent(produced, "taurus (final)")
        members = json.loads(produced["PREPARATION.json"])["inputs"]["source"]["members"]
        self.assertEqual(14, len(members))
        self.assertTrue(all(set(member) == {"index", "nameDigest", "size", "sha256", "kind"} for member in members))

    def test_canary_in_rejected_member_names(self):
        collection = self.collection()
        collection.write_zip(collection.zip_members() + [(f"../{CANARY}.txt", b"x"), (f"masters/{CANARY}.exe", b"x"),
                                                         (f"{CANARY}.png", png_bytes(pattern_image(88)))])
        produced = self.run_both_ways(collection, expect_failed=True)
        self.assertCanaryAbsent(produced)
        self.assertIn(b"member_traversal", produced["review/issues.json"])
        self.assertIn(b"member_unsupported", produced["review/issues.json"])

    def test_canary_in_the_approval_list_and_the_symbolism_guide(self):
        collection = self.collection()
        guide = os.path.join(collection.root, "guide.pdf")
        with open(guide, "wb") as handle:
            handle.write(b"%PDF-1.7\n" + f"Aries: the reading written for {CANARY}".encode() + b"\n%%EOF\n")
        collection.manifest["artworks"][0]["symbolism"] = {"documentSha256": file_sha256(guide), "page": 3}
        collection.write_manifest()
        collection.write_checksums([(sha256(data), f"{CANARY} {artwork_id}.png") for artwork_id, data in collection.masters.items()])
        result, out = self.prepare(collection, symbolism_guide=guide)
        self.assertPrepared(result, out)
        self.assertEqual([], [rel for rel, data in output_files(out).items() if holds(data, CANARY)])

    def long_number_in_the_gallery_file(self):
        """A collection the manifest loader accepts and the output scan does not: its gallery order
        is a number with a long run of digits, which the TypeScript additions file then holds as text.
        (The loader screens strings, ids and the names made from them; the scan reads the files.)"""
        collection = self.collection(kind="open", count=2)
        collection.manifest["collection"]["galleryOrder"] = 4.123456789
        collection.write_manifest()
        return collection

    def test_scan_finding_fails_the_run_before_anything_is_written(self):
        # Rewritten after review. A scan finding used to be found in the WRITTEN folder: the whole
        # public tree stayed behind, the issue lists said "Blocking (0)" and inspect had said
        # PREPARED_FOR_REVIEW. The scan is now made on the files in memory, and a finding is a
        # blocking issue like any other.
        collection = self.long_number_in_the_gallery_file()
        result, out = self.prepare(collection)
        self.assertFailed(result, out, "privacy_scan_finding")        # the issue lists and nothing else
        found = [issue for issue in result.issues if issue.code == "privacy_scan_finding"]
        self.assertEqual(len(found), result.scan_before_writing)
        self.assertEqual(["privacy_scan_finding"], self.codes(result, "block"))
        self.assertEqual([("gallery-additions/sample-prints.ts", {"kind": "text", "pattern": "long_number"})],
                         [(issue.subject, issue.detail) for issue in found])

        record = read_json(out, "PREPARATION.json")
        self.assertEqual(len(found), record["issues"]["block"])
        self.assertIn({"kind": "issue", "severity": "block", "code": "privacy_scan_finding", "count": len(found)},
                      record["releaseBlockers"])
        # The second check, of what was written, has nothing to find: nothing but the issue lists is there.
        self.assertEqual({"findings": 0, "items": []}, record["privacyScan"])
        self.assertIn("This run failed. Nothing in this folder is to be used.", record["notes"])
        written = read_json(out, "review/issues.json")["issues"]
        self.assertEqual(len(found), sum(issue["code"] == "privacy_scan_finding" for issue in written))
        listing = output_files(out)["review/ISSUES.md"].decode("utf-8")
        self.assertIn("## Blocking (1)", listing)
        self.assertIn("- `privacy_scan_finding` at gallery-additions/sample-prints.ts", listing)
        for data in output_files(out).values():
            self.assertNotIn(b"123456789", data)

        # inspect says the same, and so does the command line.
        inspected = pipeline.run_inspect(collection.inputs())
        self.assertEqual((pipeline.FAILED, 1, len(found)), (inspected.status, inspected.exit_code, inspected.scan_before_writing))
        self.assertEqual([(i.code, i.severity, i.subject, i.detail) for i in result.issues],
                         [(i.code, i.severity, i.subject, i.detail) for i in inspected.issues])
        done = run_cli(["inspect", *collection.cli_args()])
        self.assertEqual(1, done.returncode)
        self.assertIn("Status prepare would record: FAILED\n", done.stdout)
        self.assertIn("Privacy scan of the files before writing: 1 findings\n", done.stdout)
        done = run_cli(["prepare", *collection.cli_args(), "--out", self.out("cli")])
        self.assertEqual(1, done.returncode)
        self.assertIn("Issues, blocking: 1\n", done.stdout)
        self.assertIn('  [block] privacy_scan_finding at gallery-additions/sample-prints.ts '
                      '{"kind": "text", "pattern": "long_number"}\n', done.stdout)
        self.assertIn("Privacy scan of the files before writing: 1 findings (each is a blocking issue above; "
                      "none of the files was written)\n", done.stdout)
        self.assertIn("Privacy scan of the output folder: 0 findings\n", done.stdout)
        self.assertNotIn("123456789", done.stdout + done.stderr)
        self.assertEqual(sorted(output_files(out)), sorted(output_files(self.out("cli"))))
        self.assertEqual(1, run_cli(["verify-output", self.out("cli")]).returncode)

        collection.manifest["collection"]["galleryOrder"] = 4
        collection.write_manifest()
        self.assertRecovers(out, collection)

    def test_the_scan_is_given_every_file_before_one_of_them_exists(self):
        collection = self.collection(kind="open", count=2)
        seen = {}

        def scan(files, **options):
            seen["given"] = sorted(files)
            seen["options"] = options
            seen["on_disk"] = sorted(output_files(self.out()))
            return [{"path": "studio/presets/sample-01.json", "kind": "embedded", "pattern": "canary"},
                    {"path": "item_0123456789abcdef", "kind": "path", "pattern": "email"}]

        with mock.patch.object(pipeline.privacy, "scan_files", side_effect=scan):
            result, out = self.prepare(collection)
        self.assertFailed(result, out, "privacy_scan_finding")
        self.assertEqual(["PREPARATION.json"], seen["on_disk"])
        # Everything a preparation writes but the run record and the hash list, which do not exist yet.
        clean, clean_out = self.prepare(collection, "clean")
        self.assertPrepared(clean, clean_out)
        self.assertEqual(sorted(set(output_files(clean_out)) - {"PREPARATION.json", "review/run-result.json",
                                                                "review/output-hashes.json"}), seen["given"])
        self.assertEqual({"canaries": [], "approved_profiles": set()}, seen["options"])
        self.assertEqual([("studio/presets/sample-01.json", {"kind": "embedded", "pattern": "canary"}),
                          ("item_0123456789abcdef", {"kind": "path", "pattern": "email"})],
                         [(issue.subject, issue.detail) for issue in result.issues if issue.code == "privacy_scan_finding"])

    def test_the_scan_of_the_written_folder_is_still_made_as_a_second_check(self):
        collection = self.collection(kind="open", count=2)
        finding = {"path": "PREPARATION.json", "kind": "text", "pattern": "email"}
        with mock.patch.object(pipeline.privacy, "scan_output", return_value=[finding]) as second:
            result, out = self.prepare(collection)
        self.assertEqual(1, second.call_count)
        self.assertEqual((pipeline.FAILED, 1, 0), (result.status, result.exit_code, result.scan_before_writing))
        record = read_json(out, "PREPARATION.json")
        self.assertEqual(("FAILED", {"findings": 1, "items": [finding]}, 1),
                         (record["status"], record["privacyScan"], record["issues"]["block"]))
        self.assertFalse(verify_output(out)["ok"])

        # Independent review, R2: changing only the status made this folder verify. The finding is now
        # also in a file the hash list covers, so it takes more than the record to hide it.
        self.assertEqual({"findings": 1, "items": [finding]},
                         read_json(out, "review/run-result.json")["privacyScanOfOutput"])
        self.assertEqual("FAILED", read_json(out, "review/run-result.json")["status"])

        def edited(**changes):
            changed = dict(record, **changes)
            with open(os.path.join(out, "PREPARATION.json"), "w", encoding="utf-8") as handle:
                json.dump(changed, handle)
            checked = verify_output(out)
            self.assertFalse(checked["ok"])
            return {problem["code"] for problem in checked["problems"]}

        self.assertLessEqual({"record_contradicts_itself", "record_contradicts_run_result"},
                             edited(status="PREPARED_FOR_REVIEW"))
        # Every trace edited out of the record too: the hashed outcome still says otherwise.
        self.assertEqual({"record_contradicts_run_result"},
                         edited(status="PREPARED_FOR_REVIEW", privacyScan={"findings": 0, "items": []},
                                issues=dict(record["issues"], block=0), releaseBlockers=[]))
        # Recovery is a new folder; the failed one stays as it is.
        before = tree_snapshot(out)
        again, again_out = self.prepare(collection, "again")
        self.assertPrepared(again, again_out)
        self.assertEqual(before, tree_snapshot(out))

    def test_no_run_opens_a_socket(self):
        collection = self.collection(with_priors=True)
        with mock.patch("socket.socket", side_effect=AssertionError("no network")), \
                mock.patch("socket.create_connection", side_effect=AssertionError("no network")):
            result, out = self.prepare(collection)
            verify_output(out)
        self.assertPrepared(result, out)

    def test_tool_sources_have_no_network_code(self):
        pattern = re.compile(r"^\s*(?:import|from)\s+(socket|urllib|http|ftplib|smtplib|ssl|requests|asyncio|xmlrpc|"
                             r"telnetlib|webbrowser|subprocess)\b", re.MULTILINE)
        checked = [os.path.join(TOOL_ROOT, "prep.py"), os.path.join(TOOL_ROOT, "tools", "make_offline_preview.py")]
        package = os.path.join(TOOL_ROOT, "cozmc_prep")
        checked += [os.path.join(package, name) for name in sorted(os.listdir(package)) if name.endswith(".py")]
        self.assertGreaterEqual(len(checked), 12)
        for path in checked:
            with open(path, encoding="utf-8") as handle:
                self.assertEqual([], pattern.findall(handle.read()), os.path.basename(path))


class Symbolism(PipelineCase):
    def with_reference(self, content: bytes = b"%PDF-1.7 synthetic guide\n"):
        collection = self.collection()
        guide = os.path.join(collection.root, "guide.pdf")
        with open(guide, "wb") as handle:
            handle.write(content)
        for page, artwork in enumerate(collection.manifest["artworks"][:3], start=3):
            artwork["symbolism"] = {"documentSha256": sha256(content), "page": page}
        collection.write_manifest()
        return collection, guide

    def test_reference_is_recorded_in_provenance_only(self):
        collection, guide = self.with_reference()
        result, out = self.prepare(collection, symbolism_guide=guide)
        self.assertPrepared(result, out)
        document = file_sha256(guide)
        self.assertEqual({"documentSha256": document, "page": 4, "documentVerified": True},
                         read_json(out, "review/provenance/sample-taurus.json")["symbolism"])
        self.assertIsNone(read_json(out, "review/provenance/sample-leo.json")["symbolism"])
        self.assertEqual({"supplied": True, "sha256": document, "bytes": os.path.getsize(guide)},
                         read_json(out, "review/source-hashes.json")["symbolismGuide"])
        holders = sorted(rel for rel, data in output_files(out).items() if document.encode() in data)
        self.assertEqual(["review/provenance/sample-aries.json", "review/provenance/sample-gemini.json",
                          "review/provenance/sample-taurus.json", "review/source-hashes.json"], holders)
        self.assertEqual(9, self.codes(result, "info").count("symbolism_not_supplied"))
        self.assertTrue(result.record["inputs"]["symbolismGuideSupplied"])

    def test_another_document_fails(self):
        collection, guide = self.with_reference()
        with open(guide, "ab") as handle:
            handle.write(b"changed")
        result, out = self.prepare(collection, symbolism_guide=guide)
        self.assertFailed(result, out, "symbolism_document_hash_mismatch")
        self.assertEqual(["artworks/sample-aries/symbolism", "artworks/sample-taurus/symbolism", "artworks/sample-gemini/symbolism"],
                         [issue.subject for issue in result.issues if issue.code == "symbolism_document_hash_mismatch"])
        result, out = self.prepare(collection, "absent", symbolism_guide=os.path.join(collection.root, "absent.pdf"))
        self.assertFailed(result, out, "symbolism_document_unreadable")

    def test_reference_without_the_document_is_information(self):
        collection, guide = self.with_reference()
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        issue = self.issue(result, "symbolism_document_not_supplied")
        self.assertEqual(("info", {"artworks": 3}), (issue.severity, issue.detail))
        self.assertIsNone(read_json(out, "review/provenance/sample-aries.json")["symbolism"]["documentVerified"])


class StudioAndKit(PipelineCase):
    def test_limits_confirmed_from_a_supplied_studio_source(self):
        collection = self.collection()
        studio_dir = os.path.join(collection.root, "studio-src", "studio")
        os.makedirs(studio_dir)
        with open(os.path.join(studio_dir, "studio.js"), "w") as handle:
            handle.write("const MAX_UPLOAD = 17 * 1024 * 1024\nconst MAX_EMBEDDED = 24000000\nconst MAX_PIXELS = 48e6\n")
        result, out = self.prepare(collection, studio_source=os.path.dirname(studio_dir))
        self.assertPrepared(result, out)
        self.assertNotIn("studio_limits_not_confirmed_from_source", self.codes(result))
        self.assertEqual("detected", read_json(out, "PREPARATION.json")["inputs"]["studioLimits"]["source"])

    def test_limits_not_confirmed_is_a_warning(self):
        collection = self.collection()
        empty = os.path.join(collection.root, "no-studio")
        os.mkdir(empty)
        for studio_source in (None, empty):
            result = pipeline.run_inspect(collection.inputs(studio_source=studio_source))
            self.assertIn("studio_limits_not_confirmed_from_source", self.codes(result, "warn"))
            self.assertEqual("documented", result.record["inputs"]["studioLimits"]["source"])

    def with_limits(self, **changes):
        return mock.patch.object(pipeline.studio, "DOCUMENTED", dataclasses.replace(studio.DOCUMENTED, **changes))

    def test_image_too_large_to_embed_fails(self):
        collection = self.collection()
        smallest_primary = min(len(images.make_derivative(data, 96, quality=82, max_pixels=MAX_PIXELS))
                               for data in collection.masters.values())
        with self.with_limits(upload_bytes=smallest_primary - 1):
            result, out = self.prepare(collection, "bytes")
        self.assertFailed(result, out, "studio_embed_exceeds_limit")
        over = [issue for issue in result.issues if issue.code == "studio_embed_exceeds_limit"]
        self.assertEqual(13, len(over))                 # twelve primaries and the signature
        self.assertEqual({"image": "art", "limit": "upload_bytes"}, over[0].detail)
        self.assertEqual(("signatures/mark-gold", {"image": "signature", "limit": "upload_bytes"}),
                         (over[-1].subject, over[-1].detail))

        # The length of the embedded text is a limit of its own: base64 is a third longer than the bytes.
        with self.with_limits(embedded_chars=len(collection.signature) + 40):
            result, out = self.prepare(collection, "chars")
        self.assertFailed(result, out, "studio_embed_exceeds_limit")
        self.assertIn(("signatures/mark-gold", {"image": "signature", "limit": "embedded_chars"}),
                      [(i.subject, i.detail) for i in result.issues if i.code == "studio_embed_exceeds_limit"])

    def test_signature_type_the_studio_does_not_take_fails(self):
        collection = self.collection()
        with self.with_limits(signature_types=("image/webp",)):
            result, out = self.prepare(collection)
        self.assertFailed(result, out, "signature_type_not_accepted_by_studio")

    def test_large_primary_image_gets_size_advice(self):
        collection = self.collection()
        sizes = {artwork_id: len(images.make_derivative(data, 96, quality=82, max_pixels=MAX_PIXELS))
                 for artwork_id, data in collection.masters.items()}
        threshold = sorted(sizes.values())[5]
        with mock.patch.object(pipeline, "PRIMARY_SIZE_ADVICE", threshold):
            result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        advised = {issue.subject: issue.detail for issue in result.issues if issue.code == "derivative_over_size_advice"}
        self.assertEqual({f"artworks/{artwork_id}": {"bytes": size, "advised": threshold}
                          for artwork_id, size in sizes.items() if size > threshold}, advised)
        self.assertTrue(0 < len(advised) < 12)
        self.assertEqual({"info"}, {issue.severity for issue in result.issues if issue.code == "derivative_over_size_advice"})
        self.assertEqual(500_000, pipeline.PRIMARY_SIZE_ADVICE)

    def test_incomplete_kit_fails(self):
        collection = self.collection()
        os.remove(os.path.join(collection.kit_dir, "nebula.js"))
        result, out = self.prepare(collection, "missing")
        self.assertFailed(result, out, "kit_incomplete")
        self.assertEqual(("kit/nebula.js", {"reason": "missing"}),
                         (self.issue(result, "kit_incomplete").subject, self.issue(result, "kit_incomplete").detail))
        result, out = self.prepare(collection, "absent", kit=os.path.join(collection.root, "no-kit"))
        self.assertFailed(result, out, "kit_incomplete")
        self.assertEqual(3, self.codes(result).count("kit_incomplete"))

    def test_kit_asset_metadata_is_reported_by_size_only(self):
        collection = self.collection()
        text = PngImagePlugin.PngInfo()
        text.add_text("Author", CANARY)
        with open(os.path.join(collection.kit_dir, "assets", "logo.png"), "wb") as handle:
            handle.write(png_bytes(pattern_image(40, 32), pnginfo=text))
        with open(os.path.join(collection.kit_dir, "assets", CANARY + " <draft>.png"), "wb") as handle:
            handle.write(png_bytes(pattern_image(41, 32)))
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        issue = self.issue(result, "kit_asset_carries_metadata")
        self.assertEqual(("info", "kit/assets/logo.png", ["text"]), (issue.severity, issue.subject, list(issue.detail["containers"])))
        self.assertEqual([], [rel for rel, data in output_files(out).items() if holds(data, CANARY)])
        kit = read_json(out, "review/source-hashes.json")["kit"]
        self.assertEqual(5, len(kit))
        self.assertRegex(kit[3]["file"], r"^assets/item_[0-9a-f]{16}$")


class TimeLimit(PipelineCase):
    """After review: ``maxSeconds`` covered the inventory only. Image decoding and derivative making,
    the slow part of a run, are now inside it: the clock is asked before each."""

    def run_with_clock(self, collection, patched: str, jump_after: int, **changes):
        """Prepare with a clock that stands still until ``patched`` (a function of the images module)
        has been called ``jump_after`` times, then jumps past any limit. Returns (result, out, calls)."""
        now = [1000.0]
        real = getattr(images, patched)
        calls = []

        def counted(*args, **kwargs):
            calls.append(args[1] if patched == "make_derivative" else len(args[0]))
            try:
                return real(*args, **kwargs)
            finally:
                if len(calls) == jump_after:
                    now[0] += 10_000_000.0

        # Only the pipeline's own clock is replaced; the inventory keeps the real one.
        with mock.patch.object(pipeline, "time", types.SimpleNamespace(monotonic=lambda: now[0])), \
                mock.patch.object(pipeline.images, patched, side_effect=counted):
            result, out = self.prepare(collection, patched + str(jump_after), **changes)
        return result, out, calls

    def test_the_limit_stops_the_decoding_of_source_images(self):
        collection = self.collection()
        with mock.patch.object(pipeline.images, "make_derivative", wraps=images.make_derivative) as derive:
            result, out, calls = self.run_with_clock(collection, "probe", 3)
        self.assertFailed(result, out, "limit_seconds")
        self.assertEqual(3, len(calls))                     # three masters decoded, not twelve
        self.assertEqual(0, derive.call_count)
        # One issue, and no guess about the images that were not reached.
        self.assertEqual([("limit_seconds", "run", {"limit": 600.0})],
                         [(i.code, i.subject, i.detail) for i in result.issues if i.severity == "block"])
        self.assertNotIn("master_missing", self.codes(result))
        self.assertNotIn("source_reference_missing", self.codes(result))
        self.assertRecovers(out, collection)

    def test_the_limit_stops_the_making_of_derivatives(self):
        collection = self.collection()
        result, out, calls = self.run_with_clock(collection, "make_derivative", 5)
        self.assertFailed(result, out, "limit_seconds")
        self.assertEqual([48, 96, 48, 96, 48], calls)       # five derivatives made, not twenty-four
        self.assertEqual(["limit_seconds"], self.codes(result, "block"))

    def test_the_limit_stops_the_reading_of_prior_derivatives(self):
        collection = self.collection(with_priors=True)
        result, out, calls = self.run_with_clock(collection, "probe", 4, source=None, allow_missing_masters=True)
        self.assertFailed(result, out, "limit_seconds")
        self.assertEqual(4, len(calls))                     # the signature and three prior derivatives
        self.assertEqual(["limit_seconds"], self.codes(result, "block"))
        # The one artwork that was finished in time is reported as usual; nothing is said of the rest.
        self.assertEqual(["artworks/sample-aries"], [i.subject for i in result.issues if i.code == "master_missing"])

    def test_a_run_inside_its_time_is_not_touched(self):
        collection = self.collection()
        now = [5.0]
        with mock.patch.object(pipeline, "time", types.SimpleNamespace(monotonic=lambda: now[0])):
            result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        self.assertNotIn("limit_seconds", self.codes(result))

    def test_through_the_command_line_with_a_limits_file(self):
        # No source here, so the inventory's own time check plays no part: this is the pipeline's.
        collection = self.collection(with_priors=True)
        limits = os.path.join(collection.root, "limits.json")
        with open(limits, "w") as handle:
            json.dump({"maxSeconds": 1e-9}, handle)
        done = run_cli(["inspect", *collection.cli_args(source=False), "--allow-missing-masters", "--limits", limits])
        self.assertEqual((1, ""), (done.returncode, done.stderr))
        self.assertEqual(1, done.stdout.count("[block] limit_seconds at run"))
        self.assertIn("Issues, blocking: 1\n", done.stdout)


class Interruption(PipelineCase):
    def failing_derivative(self, error, after: int = 5):
        real = images.make_derivative
        calls = {"count": 0}

        def stand_in(*args, **kwargs):
            calls["count"] += 1
            if calls["count"] == after:
                raise error
            return real(*args, **kwargs)

        return mock.patch.object(pipeline.images, "make_derivative", side_effect=stand_in)

    def test_unexpected_error_midway_is_recorded_as_failed_without_its_text(self):
        collection = self.collection()
        os.environ.pop("COZMC_PREP_DEBUG", None)
        with self.failing_derivative(RuntimeError("secret detail " + CANARY)):
            result, out = self.prepare(collection)
        self.assertEqual((pipeline.FAILED, 1, True), (result.status, result.exit_code, result.internal_error))
        self.assertEqual(["PREPARATION.json", "review/run-failed.json"], sorted(output_files(out)))
        record = read_json(out, "PREPARATION.json")
        self.assertEqual("FAILED", record["status"])
        self.assertEqual({"code": "internal_error"}, record["internalError"])
        self.assertNotIn("Traceback", json.dumps(record))
        self.assertFalse(holds(output_files(out)["PREPARATION.json"], CANARY))
        self.assertFalse(holds(output_files(out)["PREPARATION.json"], "RuntimeError"))
        self.assertFalse(verify_output(out)["ok"])
        # The same folder is refused; a new one succeeds; the failed one is left as it was.
        self.assertRecovers(out, collection)

    def test_an_error_at_the_very_last_step_cannot_be_edited_away(self):
        # By then the hashed files all say PREPARED_FOR_REVIEW. A file the hash list does not know is left behind.
        real = pipeline.OutputFolder.finish
        for name, error in (("internal", RuntimeError(CANARY)), ("disk", OSError(28, CANARY, CANARY))):
            with self.subTest(error=name):
                failed = []

                def finish(folder, record):
                    if not failed:
                        failed.append(record)
                        raise error
                    return real(folder, record)

                with mock.patch.object(pipeline.OutputFolder, "finish", finish):
                    result, out = self.prepare(self.collection(), name)
                self.assertEqual((pipeline.FAILED, True), (result.status, result.internal_error))
                with open(os.path.join(out, "PREPARATION.json"), "w", encoding="utf-8") as handle:
                    json.dump(failed[0], handle)                # the very record a good run would have written
                self.assertEqual([{"code": "file_not_listed", "path": "review/run-failed.json"}],
                                 verify_output(out)["problems"])

    def test_a_disk_that_stays_broken_leaves_no_traceback_and_no_usable_folder(self):
        with mock.patch("cozmc_prep.output.os.fsync", side_effect=OSError(28, CANARY, CANARY)):
            try:
                result, out = self.prepare(self.collection())
            except PrepError as error:                          # nothing at all could be written
                self.assertNotIn(CANARY, str(error))
                out = self.out()
            else:
                self.assertEqual(pipeline.FAILED, result.status)
        self.assertFalse(verify_output(out)["ok"])

    def test_command_line_prints_a_short_message_and_no_traceback(self):
        from cozmc_prep import cli
        collection = self.collection()
        os.environ.pop("COZMC_PREP_DEBUG", None)
        stdout, stderr = io.StringIO(), io.StringIO()
        with self.failing_derivative(RuntimeError("secret detail " + CANARY)), \
                mock.patch("sys.stdout", stdout), mock.patch("sys.stderr", stderr):
            code = cli.main(["prepare", *collection.cli_args(), "--out", self.out()])
        self.assertEqual(1, code)
        self.assertIn("Status: FAILED", stdout.getvalue())
        self.assertEqual("cozmc-artwork-prep: internal error. Nothing from this run is to be used. "
                         "Set COZMC_PREP_DEBUG=1 to see the traceback.\n", stderr.getvalue())
        self.assertNotIn(CANARY, stdout.getvalue() + stderr.getvalue())

    def test_error_is_raised_again_only_in_debug_mode_and_the_folder_still_says_failed(self):
        collection = self.collection()
        with mock.patch.dict(os.environ, {"COZMC_PREP_DEBUG": "1"}):
            with self.failing_derivative(RuntimeError("boom")):
                with self.assertRaises(RuntimeError):
                    pipeline.run_prepare(collection.inputs(), self.out())
            with self.failing_derivative(RuntimeError("boom")):
                with self.assertRaises(RuntimeError):
                    pipeline.run_inspect(collection.inputs())
        self.assertEqual("FAILED", read_json(self.out(), "PREPARATION.json")["status"])
        os.environ.pop("COZMC_PREP_DEBUG", None)
        with self.failing_derivative(RuntimeError("boom")):
            result = pipeline.run_inspect(collection.inputs())
        self.assertEqual((pipeline.FAILED, 1, True), (result.status, result.exit_code, result.internal_error))

    def test_a_killed_run_leaves_started(self):
        collection = self.collection()
        with self.failing_derivative(KeyboardInterrupt()):
            with self.assertRaises(KeyboardInterrupt):
                pipeline.run_prepare(collection.inputs(), self.out())
        self.assertEqual(["PREPARATION.json"], sorted(output_files(self.out())))
        record = read_json(self.out(), "PREPARATION.json")
        self.assertEqual("STARTED", record["status"])
        self.assertEqual(["schema", "tool", "python", "pillow", "libwebp", "runLabel", "status", "startedAtUtc"], list(record))
        self.assertEqual(["hash_record_unreadable", "run_not_complete"],
                         sorted(problem["code"] for problem in verify_output(self.out())["problems"]))
        self.assertEqual(1, run_cli(["verify-output", self.out()]).returncode)
        self.assertRecovers(self.out(), collection)

    def test_ctrl_c_prints_one_line_and_leaves_started(self):
        # After review: Ctrl-C during prepare printed a KeyboardInterrupt traceback.
        from cozmc_prep import cli
        collection = self.collection()
        os.environ.pop("COZMC_PREP_DEBUG", None)
        stdout, stderr = io.StringIO(), io.StringIO()
        with self.failing_derivative(KeyboardInterrupt()), \
                mock.patch("sys.stdout", stdout), mock.patch("sys.stderr", stderr):
            try:
                code = cli.main(["prepare", *collection.cli_args(), "--out", self.out()])
            except KeyboardInterrupt:       # kept from ending the whole test run
                code = "the interrupt was passed on, which a user sees as a traceback"
        self.assertEqual((130, ""), (code, stdout.getvalue()))
        self.assertEqual("cozmc-artwork-prep: interrupted. Nothing from this run is to be used: an output folder it "
                         "had begun says STARTED. Prepare again into a new folder.\n", stderr.getvalue())
        self.assertEqual(["PREPARATION.json"], sorted(output_files(self.out())))
        self.assertEqual("STARTED", read_json(self.out(), "PREPARATION.json")["status"])
        self.assertEqual(1, run_cli(["verify-output", self.out()]).returncode)
        # inspect is interrupted the same way, having written nothing.
        stdout, stderr = io.StringIO(), io.StringIO()
        with self.failing_derivative(KeyboardInterrupt()), \
                mock.patch("sys.stdout", stdout), mock.patch("sys.stderr", stderr):
            try:
                code = cli.main(["inspect", *collection.cli_args()])
            except KeyboardInterrupt:
                code = "the interrupt was passed on"
        self.assertEqual((130, "", 1), (code, stdout.getvalue(), stderr.getvalue().count("\n")))
        # The traceback is there for whoever asks for it.
        with mock.patch.dict(os.environ, {"COZMC_PREP_DEBUG": "1"}), self.failing_derivative(KeyboardInterrupt()):
            with self.assertRaises(KeyboardInterrupt):
                cli.main(["prepare", *collection.cli_args(), "--out", self.out("debug")])
        self.assertEqual("STARTED", read_json(self.out("debug"), "PREPARATION.json")["status"])

    @unittest.skipUnless(hasattr(signal, "SIGINT") and os.name == "posix", "needs POSIX signals")
    def test_a_real_interrupt_signal_ends_the_command_with_130_and_no_traceback(self):
        # The command itself, as a user runs it, sent a real SIGINT once its STARTED record exists.
        # Larger pictures than elsewhere, so that the run is still at work when the signal arrives.
        collection = self.collection(size=1024, widths=(48, 96, 512, 1024))
        env = {key: value for key, value in os.environ.items() if key != "COZMC_PREP_DEBUG"}
        child = subprocess.Popen([sys.executable, "-B", os.path.join(TOOL_ROOT, "prep.py"), "prepare",
                                  *collection.cli_args(), "--out", self.out()], env=env,
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        record = os.path.join(self.out(), "PREPARATION.json")
        waited = time.monotonic()
        while child.poll() is None and not os.path.exists(record) and time.monotonic() - waited < 120:
            time.sleep(0.001)
        still_running = child.poll() is None
        if still_running:
            child.send_signal(signal.SIGINT)
        stdout, stderr = child.communicate(timeout=120)
        if not still_running or child.returncode in (0, 1, 3):
            self.skipTest("the run finished before the signal reached it")
        self.assertEqual((130, ""), (child.returncode, stdout))
        self.assertEqual("cozmc-artwork-prep: interrupted. Nothing from this run is to be used: an output folder it "
                         "had begun says STARTED. Prepare again into a new folder.\n", stderr)
        self.assertEqual("STARTED", read_json(self.out(), "PREPARATION.json")["status"])
        self.assertEqual([], [rel for rel in output_files(self.out()) if rel.startswith("public/")])

    def test_failure_while_writing_never_leaves_a_complete_looking_folder(self):
        collection = self.collection()
        real = pipeline.OutputFolder.write
        calls = {"count": 0}

        def stand_in(folder, rel, data):
            calls["count"] += 1
            if calls["count"] == 20:
                raise OSError("disk full")
            return real(folder, rel, data)

        with mock.patch.object(pipeline.OutputFolder, "write", stand_in):
            result, out = self.prepare(collection)
        self.assertEqual((pipeline.FAILED, True), (result.status, result.internal_error))
        self.assertEqual("FAILED", read_json(out, "PREPARATION.json")["status"])
        self.assertFalse(verify_output(out)["ok"])
        self.assertRecovers(out, collection)

    def test_first_file_written_is_the_started_record(self):
        collection = self.collection()
        seen = []
        real = pipeline._Run.evaluate

        def watching(run):
            seen.append((sorted(output_files(self.out())), read_json(self.out(), "PREPARATION.json")["status"]))
            return real(run)

        with mock.patch.object(pipeline._Run, "evaluate", watching):
            self.prepare(collection)
        self.assertEqual([(["PREPARATION.json"], "STARTED")], seen)


class StudioRulesFromTheRealStudio(PipelineCase):
    """Amendment A7: the limits read from the built Holo Studio."""

    def with_limits(self, **changes):
        return mock.patch.object(pipeline.studio, "DOCUMENTED", dataclasses.replace(studio.DOCUMENTED, **changes))

    def built_studio(self, collection) -> str:
        path = os.path.join(collection.root, "COZMC Holo Studio.html")
        with open(path, "w", encoding="utf-8") as handle:
            handle.write("<!doctype html><script>const p=/^data:image\\/(png|webp|jpeg);base64,/i\n"
                         "if(src.length>24000000||w*h>48000000||file.size>17825792) throw Error()</script>")
        return path

    def test_a_built_studio_file_confirms_the_limits_and_webp(self):
        collection = self.collection()
        path = self.built_studio(collection)
        result, out = self.prepare(collection, studio_source=path)
        self.assertPrepared(result, out)
        codes = self.codes(result)
        self.assertNotIn("studio_limits_not_confirmed_from_source", codes)
        self.assertNotIn("studio_webp_import_unverified", codes)
        limits = read_json(out, "PREPARATION.json")["inputs"]["studioLimits"]
        self.assertEqual(("detected", True, 48_000_000, 50_000_000, 28, file_sha256(path)),
                         (limits["source"], limits["webpConfirmed"], limits["maxPixels"], limits["presetBytes"],
                          limits["textMaxlength"], limits["sourceSha256"]))

    def test_without_a_studio_webp_stays_unverified(self):
        result = pipeline.run_inspect(self.collection().inputs())
        self.assertIn("studio_webp_import_unverified", self.codes(result, "info"))
        self.assertIsNone(result.record["inputs"]["studioLimits"]["sourceSha256"])

    def test_picture_over_the_pixel_limit_fails(self):
        with self.with_limits(max_pixels=96 * 96 - 1):
            result, out = self.prepare(self.collection(), "pixels")
        self.assertFailed(result, out, "studio_image_exceeds_pixel_limit")
        self.assertEqual("art", self.issue(result, "studio_image_exceeds_pixel_limit").detail["image"])

    def test_preset_file_over_the_limit_fails(self):
        with self.with_limits(preset_bytes=5000):
            result, out = self.prepare(self.collection(), "preset")
        self.assertFailed(result, out, "studio_preset_exceeds_file_limit")

    def test_card_text_longer_than_the_studio_text_box_is_a_warning(self):
        collection = self.collection()
        collection.manifest["artworks"][0]["title"] = "The Gardener of the Long Northern Road"      # 36 units
        collection.write_manifest()
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        issue = self.issue(result, "card_text_exceeds_studio_field")
        self.assertEqual(("warn", "artworks/sample-aries", "character", 28),
                         (issue.severity, issue.subject, issue.detail["field"], issue.detail["limit"]))
        self.assertEqual(1, self.codes(result).count("card_text_exceeds_studio_field"))


class PriorDerivativeYardstick(PipelineCase):
    """A prior derivative is judged against this tool's own derivative of the same master."""

    def strict(self):
        # Floors no lossy picture can reach: only the yardstick can let a derivative through.
        return mock.patch.multiple(pipeline, MIN_PSNR=98.0, MIN_EDGE_PSNR=98.0)

    def test_a_prior_as_good_as_our_own_passes_below_the_fixed_floor(self):
        collection = self.collection(with_priors=True)
        with self.strict():
            result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        entry = read_json(out, "review/source-hashes.json")["artworks"][0]["priorDerivatives"][0]
        self.assertEqual((entry["psnr"], 1.0), (entry["ownPsnr"], entry["localDifference"]))
        self.assertLess(entry["psnr"], 98.0)
        # A pass that only the yardstick allows asks for a person to look, every time, with the numbers.
        passed = [issue for issue in result.issues if issue.code == "prior_derivative_passed_relative_floor"]
        self.assertEqual(24, len(passed))
        self.assertEqual(("warn", "artworks/sample-aries", {
            "width": 48, "psnr": entry["psnr"], "edgePsnr": entry["edgePsnr"], "ownPsnr": entry["ownPsnr"],
            "ownEdgePsnr": entry["ownEdgePsnr"], "localDifference": 1.0}),
            (passed[0].severity, passed[0].subject, passed[0].detail))
        self.assertIn({"kind": "issue", "severity": "warn", "code": "prior_derivative_passed_relative_floor", "count": 24},
                      read_json(out, "PREPARATION.json")["releaseBlockers"])

    def test_either_floor_alone_is_enough_to_be_said(self):
        collection = self.collection(with_priors=True)
        for name in ("MIN_PSNR", "MIN_EDGE_PSNR"):
            with self.subTest(floor=name), mock.patch.object(pipeline, name, 98.0):
                result = pipeline.run_inspect(collection.inputs())
                self.assertEqual(pipeline.PREPARED, result.status)
                self.assertEqual(24, self.codes(result, "warn").count("prior_derivative_passed_relative_floor"))

    def test_a_prior_above_the_fixed_floors_is_not_marked(self):
        collection = self.collection(with_priors=True)
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        self.assertNotIn("prior_derivative_passed_relative_floor", self.codes(result))
        self.assertEqual((28.0, 26.0, 3.0), (pipeline.MIN_PSNR, pipeline.MIN_EDGE_PSNR, pipeline.MAX_LOCAL_DIFFERENCE))

    def judged(self, prior, own, local=1.0) -> bool:
        """Whether a prior with these (psnr, edgePsnr) passes beside an own derivative with those."""
        collection = self.collection(kind="open", count=1, widths=(96,), with_priors=True)
        calls = []

        def consistency(master, candidate, *, max_pixels):
            calls.append(candidate)
            scores = prior if len(calls) == 1 else own
            return {"sizeMatch": True, "psnr": scores[0], "edgePsnr": scores[1]}

        with mock.patch.object(images, "consistency", side_effect=consistency), \
                mock.patch.object(images, "local_difference", return_value=local):
            result = pipeline.run_inspect(collection.inputs())
        self.assertEqual(2, len(calls))
        return not {"derivative_inconsistent_with_master", "prior_derivative_differs_locally"} & set(self.codes(result))

    def test_the_rule_is_both_floors_or_both_measures_as_good_as_our_own(self):
        # Independent review, R3. The floors were applied to each measure on its own, with 3 dB of slack.
        self.assertIs(False, self.judged((25.0, 27.0), (27.0, 35.0)))        # the reviewer's counterexample
        self.assertIs(True, self.judged((28.0, 26.0), (40.0, 40.0)))         # both fixed floors, exactly
        self.assertIs(True, self.judged((27.0, 35.0), (27.0, 35.0)))         # as good as our own: no slack needed
        self.assertIs(False, self.judged((26.99, 35.0), (27.0, 35.0)))       # and none given, on either measure
        self.assertIs(False, self.judged((27.0, 24.99), (27.0, 25.0)))
        self.assertIs(False, self.judged((27.9, 60.0), (28.5, 25.0)))        # one of each is not a pass
        self.assertIs(True, self.judged((40.0, 40.0), (40.0, 40.0), local=3.0))
        self.assertIs(False, self.judged((40.0, 40.0), (40.0, 40.0), local=3.01))   # averages excuse nothing local

    def edited_prior(self, change):
        """A prior derivative of a busy synthetic picture, changed only where ``change`` draws."""
        rng = random.Random(7)
        picture = Image.new("RGB", (480, 480), (70, 80, 110))
        draw = ImageDraw.Draw(picture)
        for _ in range(900):
            x, y, r = rng.randrange(480), rng.randrange(480), rng.randrange(3, 26)
            draw.ellipse((x - r, y - r, x + r, y + r), fill=tuple(rng.randrange(30, 200) for _ in range(3)))
        picture = picture.filter(ImageFilter.GaussianBlur(4))     # soft enough that the averages are high
        draw = ImageDraw.Draw(picture)
        for x in (120, 150, 330, 360):                            # two faces, two eyes each
            draw.ellipse((x - 6, 194, x + 6, 206), fill=(120, 220, 255))
        changed = picture.copy()
        change(ImageDraw.Draw(changed))
        collection = self.collection(kind="open", count=1, size=480, widths=(240, 480), with_priors=True,
                                     master_images={"sample-01": png_bytes(picture)})
        for width in (240, 480):
            collection.set_prior("sample-01", width, images.make_derivative(
                png_bytes(changed), width, quality=86, max_pixels=MAX_PIXELS))
        return collection

    def test_a_small_change_inside_the_picture_fails_though_the_averages_pass(self):
        # The averages barely move when one eye goes missing; both faces are checked on their own.
        clean, clean_out = self.prepare(self.edited_prior(lambda draw: None), "clean")
        self.assertPrepared(clean, clean_out)
        for name, x in (("left face, left eye", 120), ("left face, right eye", 150),
                        ("right face, left eye", 330), ("right face, right eye", 360)):
            with self.subTest(change=name):
                collection = self.edited_prior(lambda draw: draw.ellipse((x - 7, 193, x + 7, 207), fill=(70, 80, 110)))
                result, out = self.prepare(collection, f"edit-{x}")
                self.assertFailed(result, out, "prior_derivative_differs_locally")
                found = [i.detail for i in result.issues if i.code == "prior_derivative_differs_locally"]
                self.assertEqual([240, 480], [detail["width"] for detail in found])
                for detail in found:                                # the averages alone let every one through
                    self.assertGreaterEqual(detail["psnr"], pipeline.MIN_PSNR)
                    self.assertGreaterEqual(detail["edgePsnr"], pipeline.MIN_EDGE_PSNR)
                    self.assertGreater(detail["localDifference"], pipeline.MAX_LOCAL_DIFFERENCE)
                self.assertNotIn("derivative_inconsistent_with_master", self.codes(result))

    def test_a_height_rounded_the_other_way_is_still_compared(self):
        # 601 x 401 at 301 wide is 200.8 pixels high: this tool rounds, other programs cut off.
        picture = pattern_image(6, 602).resize((601, 401)).filter(ImageFilter.GaussianBlur(3))
        for height in (200, 201):
            for edited in (False, True):
                with self.subTest(height=height, edited=edited):
                    smaller = picture.resize((301, height), Image.Resampling.LANCZOS)
                    if edited:
                        ImageDraw.Draw(smaller).ellipse((140, 90, 156, 106), fill=(255, 0, 255))
                    buffer = io.BytesIO()
                    smaller.save(buffer, "WEBP", quality=90)
                    collection = self.collection(kind="open", count=1, widths=(301,), with_priors=True,
                                                 master_images={"sample-01": png_bytes(picture)})
                    collection.manifest["masters"].update(width=601, height=401)
                    collection.set_prior("sample-01", 301, buffer.getvalue())
                    result = pipeline.run_inspect(collection.inputs())
                    self.assertEqual(["prior_derivative_differs_locally"] if edited else [], self.codes(result, "block"))

    def test_mirrored_and_other_pictures_still_fail(self):
        collection = self.collection(with_priors=True)
        for name, picture in (("other", pattern_image(77)), ("mirrored", pattern_image(4).transpose(Image.Transpose.FLIP_LEFT_RIGHT))):
            with self.subTest(picture=name):
                collection.set_prior("sample-leo", 96, images.make_derivative(
                    png_bytes(picture), 96, quality=82, max_pixels=MAX_PIXELS))
                with self.strict():
                    result, out = self.prepare(collection, name)
                self.assertFailed(result, out, "derivative_inconsistent_with_master")

    def test_supplied_pictures_are_never_the_source_of_the_output(self):
        collection = self.edited_prior(lambda draw: None)
        result, out = self.prepare(collection)
        self.assertPrepared(result, out)
        for width in (240, 480):
            written = output_files(out)[f"public/gallery/sample-prints/sample-01-{width}.webp"]
            self.assertNotEqual(collection.priors[("sample-01", width)], written)
            self.assertEqual(images.make_derivative(collection.masters["sample-01"], width, quality=82,
                                                    max_pixels=MAX_PIXELS), written)

if __name__ == "__main__":
    unittest.main()
