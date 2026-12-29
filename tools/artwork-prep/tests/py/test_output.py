"""Unit tests for cozmc_prep.output: the exclusive output folder, its records and verify_output.

Everything is written under a tempfile.mkdtemp folder that is removed afterwards. No images are
involved: the files are short byte strings.
"""
import errno
import json
import os
import shutil
import tempfile
import unittest
from unittest import mock

from cozmc_prep import output
from cozmc_prep.codes import PrepError

from .helpers import sha256, tree_snapshot

SECRET = "Zq9CanaryMarker"
# The two review files verify_output checks a record's status against, as a clean run writes them.
NO_ISSUES = output.json_bytes({"schema": "cozmc-issues/1", "issues": []})
BLOCKERS = [{"kind": "status", "field": "releasePermission", "state": "pending"}]
ALL_VERIFIED = output.json_bytes({"artworks": [{"id": "a", "verified": True}, {"id": "b", "verified": True}]})


class OutputCase(unittest.TestCase):
    def setUp(self):
        # realpath: on some systems the temp folder itself is reached through a symlink.
        self.root = os.path.realpath(tempfile.mkdtemp(prefix="cozmc-output-test-"))
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.out = os.path.join(self.root, "out")

    def assertRefused(self, code, path):
        before = tree_snapshot(self.root)
        with self.assertRaises(PrepError) as caught:
            output.OutputFolder.create_exclusive(path)
        self.assertEqual(code, caught.exception.code)
        self.assertEqual(before, tree_snapshot(self.root), "a refusal must write nothing")

    def finished(self, status="PREPARED_FOR_REVIEW", files=None, **changed) -> output.OutputFolder:
        """A small complete output folder. ``changed`` replaces (or with None leaves out) single files."""
        folder = output.OutputFolder.create_exclusive(self.out)
        folder.write_started({"status": "STARTED"})
        files = dict(files or {"public/catalog.json": b"{}\n", "public/gallery/c/a-48.webp": b"RIFFdata",
                               "review/issues.json": NO_ISSUES, "review/source-hashes.json": ALL_VERIFIED})
        files.update({"review/" + name.replace("_", "-") + ".json": data for name, data in changed.items()})
        # What the run itself concluded, in a file the hash list covers.
        files.setdefault("review/run-result.json", output.json_bytes(output.run_result(
            status, self.counts(files.get("review/issues.json")), BLOCKERS, [])))
        for rel, data in files.items():
            if data is None:
                continue
            folder.write(rel, data)
        folder.finish(dict(self.record(status, files.get("review/issues.json")), outputHashesSha256=folder.write_hash_record()))
        return folder

    def record(self, status, issues=NO_ISSUES) -> dict:
        """The final record a run with these issues and nothing found by its last scan would write."""
        return {"status": status, "issues": self.counts(issues), "releaseBlockers": BLOCKERS,
                "privacyScan": {"findings": 0, "items": []}}

    @staticmethod
    def counts(issues) -> dict:
        try:
            entries = json.loads(issues)["issues"]
            return {name: sum(entry["severity"] == name for entry in entries) for name in ("block", "warn", "info")}
        except (TypeError, ValueError, KeyError, UnicodeDecodeError):
            return {"block": 0, "warn": 0, "info": 0}

    def codes(self, result=None) -> list:
        result = output.verify_output(self.out) if result is None else result
        return sorted(problem["code"] for problem in result["problems"])


class NewOutputPath(OutputCase):
    def test_creates_a_new_folder(self):
        folder = output.OutputFolder.create_exclusive(self.out)
        self.assertEqual(self.out, folder.root)
        self.assertTrue(os.path.isdir(self.out))
        self.assertEqual([], os.listdir(self.out))

    def test_trailing_separator_is_the_same_folder(self):
        folder = output.OutputFolder.create_exclusive(self.out + os.sep)
        self.assertEqual(self.out, folder.root)

    def test_existing_folder_is_refused_even_when_empty(self):
        os.mkdir(self.out)
        self.assertRefused("output_exists", self.out)

    def test_existing_file_is_refused(self):
        with open(self.out, "w") as handle:
            handle.write("x")
        self.assertRefused("output_exists", self.out)

    def test_second_creation_is_refused(self):
        output.OutputFolder.create_exclusive(self.out)
        self.assertRefused("output_exists", self.out)

    def test_missing_parent_is_refused_and_not_created(self):
        self.assertRefused("output_parent_missing", os.path.join(self.root, "absent", "out"))
        self.assertFalse(os.path.exists(os.path.join(self.root, "absent")))

    def test_parent_that_is_a_file_is_refused(self):
        with open(os.path.join(self.root, "file"), "w") as handle:
            handle.write("x")
        self.assertRefused("output_parent_missing", os.path.join(self.root, "file", "out"))

    def test_dot_dot_is_refused_anywhere(self):
        os.mkdir(os.path.join(self.root, "a"))
        for path in (os.path.join(self.root, "a", "..", "out"), os.path.join(self.root, "..", "out"),
                     os.path.join("..", "out"), os.path.join(self.root, "a", "out", "..")):
            with self.subTest(path=path):
                self.assertRefused("output_unsafe_path", path)

    def test_symlinked_parent_is_refused(self):
        real = os.path.join(self.root, "real")
        os.mkdir(real)
        os.symlink(real, os.path.join(self.root, "link"))
        self.assertRefused("output_unsafe_path", os.path.join(self.root, "link", "out"))
        self.assertEqual([], os.listdir(real))

    def test_symlinked_grandparent_is_refused(self):
        os.makedirs(os.path.join(self.root, "real", "inner"))
        os.symlink(os.path.join(self.root, "real"), os.path.join(self.root, "link"))
        self.assertRefused("output_unsafe_path", os.path.join(self.root, "link", "inner", "out"))

    def test_symlink_as_the_output_itself_is_refused(self):
        real = os.path.join(self.root, "real")
        os.mkdir(real)
        os.symlink(real, self.out)
        self.assertRefused("output_unsafe_path", self.out)
        os.remove(self.out)
        os.symlink(os.path.join(self.root, "nowhere"), self.out)       # dangling: still a link
        self.assertRefused("output_unsafe_path", self.out)
        self.assertFalse(os.path.exists(os.path.join(self.root, "nowhere")))

    def test_a_folder_the_system_will_not_make_is_refused_not_raised(self):
        # After review: permission denied, a read-only file system and the like used to be a traceback.
        for error in (PermissionError(errno.EACCES, "denied"), PermissionError(errno.EPERM, "not permitted"),
                      OSError(errno.EROFS, "read-only file system"), OSError(errno.ENOSPC, "no space"),
                      OSError(errno.ENAMETOOLONG, "name too long")):
            with self.subTest(error=error.errno):
                with mock.patch("cozmc_prep.output.os.mkdir", side_effect=error):
                    self.assertRefused("output_unwritable", self.out)
        self.assertFalse(os.path.exists(self.out))

    def test_a_name_too_long_for_the_file_system_is_refused(self):
        # A real refusal by the system, no stand-in: one path component of 300 characters.
        self.assertRefused("output_unwritable", os.path.join(self.root, "x" * 300))

    def test_empty_and_malformed_paths_are_refused(self):
        for path in ("", "out\x00x", None, 7, os.sep):
            with self.subTest(path=path):
                self.assertRefused("output_unsafe_path", path)


class Writing(OutputCase):
    def setUp(self):
        super().setUp()
        self.folder = output.OutputFolder.create_exclusive(self.out)

    def read(self, rel):
        with open(os.path.join(self.out, *rel.split("/")), "rb") as handle:
            return handle.read()

    def test_write_records_size_and_hash(self):
        returned = self.folder.write("public/gallery/c/a-48.webp", b"abc")
        self.assertEqual(sha256(b"abc"), returned)
        self.assertEqual(b"abc", self.read("public/gallery/c/a-48.webp"))
        self.assertEqual([{"path": "public/gallery/c/a-48.webp", "bytes": 3, "sha256": sha256(b"abc")}],
                         self.folder.files())

    def test_a_path_is_written_once(self):
        self.folder.write("review/a.json", b"1")
        with self.assertRaises(ValueError):
            self.folder.write("review/a.json", b"2")
        self.assertEqual(b"1", self.read("review/a.json"))

    def test_a_file_already_on_disk_is_never_overwritten(self):
        self.folder.write("review/first.json", b"1")          # the run's own folder now exists
        with open(os.path.join(self.out, "review", "a.json"), "wb") as handle:
            handle.write(b"theirs")
        with open(os.path.join(self.out, "top.json"), "wb") as handle:
            handle.write(b"theirs")
        for rel in ("review/a.json", "top.json"):
            with self.assertRaises(FileExistsError):
                self.folder.write(rel, b"ours")
            self.assertEqual(b"theirs", self.read(rel))
        self.assertEqual(["review/first.json"], [entry["path"] for entry in self.folder.files()])

    def test_records_are_never_overwritten_either(self):
        with open(os.path.join(self.out, output.RECORD), "wb") as handle:
            handle.write(b"theirs")
        with self.assertRaises(FileExistsError):
            self.folder.write_started({"status": "STARTED"})
        self.assertEqual(b"theirs", self.read(output.RECORD))
        os.mkdir(os.path.join(self.out, "review"))
        with self.assertRaises(FileExistsError):
            self.folder.write_hash_record()

    def test_a_folder_this_run_did_not_make_is_not_used(self):
        other = os.path.join(self.root, "elsewhere")
        os.mkdir(other)
        os.symlink(other, os.path.join(self.out, "public"))
        with self.assertRaises(FileExistsError):
            self.folder.write("public/catalog.json", b"{}")
        self.assertEqual([], os.listdir(other))

    def test_only_plain_relative_paths_are_written(self):
        before = tree_snapshot(self.root)
        for rel in ("../escape.txt", "/etc/escape", "a/../../escape", "a//b", "", ".", "..", ".hidden", "a/.hidden",
                    "a\\b", "a/b.", "a b", "a/b\n", "C:/x", "\u00e9.txt", None, 5, "a/" + "x" * 256):
            with self.subTest(rel=rel):
                with self.assertRaises(ValueError):
                    self.folder.write(rel, b"x")
        self.assertEqual(before, tree_snapshot(self.root))
        self.assertEqual([], self.folder.files())

    def test_record_names_are_reserved(self):
        for rel in (output.RECORD, output.HASH_RECORD, output.PARTIAL_RECORD):
            with self.subTest(rel=rel):
                with self.assertRaises(ValueError):
                    self.folder.write(rel, b"x")

    def test_json_is_written_in_the_one_format(self):
        self.folder.write_json("review/a.json", {"b": 1, "a": ["é", None, True]})
        self.assertEqual('{\n  "b": 1,\n  "a": [\n    "é",\n    null,\n    true\n  ]\n}\n'.encode("utf-8"),
                         self.read("review/a.json"))

    def test_json_refuses_values_that_are_not_json(self):
        for value in (float("nan"), float("inf")):
            with self.assertRaises(ValueError):
                output.json_bytes({"x": value})

    def test_hash_record_lists_every_other_file_in_path_order(self):
        self.folder.write_started({"status": "STARTED"})
        self.folder.write("review/b.json", b"2")
        self.folder.write("public/a.webp", b"1")
        returned = self.folder.write_hash_record()
        data = self.read(output.HASH_RECORD)
        self.assertEqual(sha256(data), returned)
        self.assertEqual({"files": [{"path": "public/a.webp", "bytes": 1, "sha256": sha256(b"1")},
                                    {"path": "review/b.json", "bytes": 1, "sha256": sha256(b"2")}]},
                         json.loads(data))
        with self.assertRaises(ValueError):
            self.folder.write_hash_record()

    def test_started_record_is_first_and_final_record_replaces_it(self):
        self.folder.write_started({"status": "STARTED"})
        self.assertEqual([output.RECORD], os.listdir(self.out))
        self.assertEqual({"status": "STARTED"}, json.loads(self.read(output.RECORD)))
        with self.assertRaises(ValueError):
            self.folder.write_started({"status": "STARTED"})
        self.folder.finish({"status": "FAILED"})
        self.assertEqual({"status": "FAILED"}, json.loads(self.read(output.RECORD)))
        self.assertEqual([output.RECORD], os.listdir(self.out), "the partial record must not be left behind")

    def test_a_finish_that_dies_before_the_rename_leaves_started(self):
        self.folder.write_started({"status": "STARTED"})
        with mock.patch("cozmc_prep.output.os.replace", side_effect=OSError("disk")):
            with self.assertRaises(PrepError) as caught:
                self.folder.finish({"status": "PREPARED_FOR_REVIEW"})
        # A code, not the system's message, which quotes the folder's path.
        self.assertEqual("record_write_failed", caught.exception.code)
        self.assertEqual({"status": "STARTED"}, json.loads(self.read(output.RECORD)))
        self.assertNotIn(output.PARTIAL_RECORD, os.listdir(self.out))
        self.assertFalse(output.verify_output(self.out)["ok"])

    def test_somebody_elses_partial_record_is_neither_used_nor_removed(self):
        self.folder.write_started({"status": "STARTED"})
        with open(os.path.join(self.out, output.PARTIAL_RECORD), "w") as handle:
            handle.write("mine")
        with self.assertRaises(FileExistsError):
            self.folder.finish({"status": "PREPARED_FOR_REVIEW"})
        self.assertEqual(b"mine", self.read(output.PARTIAL_RECORD))


class Verify(OutputCase):
    def path(self, rel):
        return os.path.join(self.out, *rel.split("/"))

    def test_complete_folder_verifies(self):
        self.finished()
        result = output.verify_output(self.out)
        self.assertEqual({"ok": True, "status": "PREPARED_FOR_REVIEW", "filesListed": 5, "problems": []}, result)

    def test_incomplete_masters_status_also_verifies(self):
        self.finished(status="INCOMPLETE_MASTERS_NOT_VERIFIED")
        self.assertTrue(output.verify_output(self.out)["ok"])

    def test_verify_writes_nothing(self):
        self.finished()
        before = tree_snapshot(self.root)
        output.verify_output(self.out)
        self.assertEqual(before, tree_snapshot(self.root))

    def test_unfinished_and_failed_runs_do_not_verify(self):
        for status in ("STARTED", "FAILED", "APPROVED", "", None, 3, ["PREPARED_FOR_REVIEW"]):
            with self.subTest(status=status):
                shutil.rmtree(self.out, ignore_errors=True)
                self.finished(status=status)
                result = output.verify_output(self.out)
                self.assertFalse(result["ok"])
                self.assertEqual(["run_not_complete"], self.codes(result))

    def test_a_started_folder_has_no_hash_record(self):
        folder = output.OutputFolder.create_exclusive(self.out)
        folder.write_started({"status": "STARTED"})
        self.assertEqual(["hash_record_unreadable", "run_not_complete"], self.codes())

    def test_changed_byte_is_found(self):
        self.finished()
        with open(self.path("public/gallery/c/a-48.webp"), "r+b") as handle:
            handle.write(b"S")
        self.assertEqual(["file_hash_mismatch"], self.codes())

    def test_changed_size_is_found(self):
        self.finished()
        with open(self.path("public/catalog.json"), "ab") as handle:
            handle.write(b"more")
        self.assertEqual(["file_size_mismatch"], self.codes())
        with open(self.path("public/catalog.json"), "wb"):
            pass
        self.assertEqual(["file_size_mismatch"], self.codes())

    def test_missing_file_is_found(self):
        self.finished()
        os.remove(self.path("review/issues.json"))
        self.assertEqual(["file_missing"], self.codes())

    def test_extra_file_is_found_and_named_safely(self):
        self.finished()
        with open(self.path("public/extra.txt"), "w") as handle:
            handle.write("x")
        with open(self.path("public/" + SECRET + " <b>.txt"), "w") as handle:
            handle.write("x")
        result = output.verify_output(self.out)
        self.assertEqual(["file_not_listed", "file_not_listed"], self.codes(result))
        paths = sorted(problem["path"] for problem in result["problems"])
        self.assertEqual("public/extra.txt", paths[1])
        self.assertRegex(paths[0], r"^item_[0-9a-f]{16}$")
        self.assertNotIn(SECRET, json.dumps(result))

    def test_extra_empty_folder_is_found(self):
        self.finished()
        os.mkdir(self.path("public/empty"))
        self.assertEqual(["folder_not_listed"], self.codes())

    def test_leftover_partial_record_is_found(self):
        self.finished()
        with open(self.path(output.PARTIAL_RECORD), "w") as handle:
            handle.write("{}")
        self.assertEqual(["file_not_listed"], self.codes())

    def test_link_in_place_of_a_listed_file_is_refused_even_with_the_same_content(self):
        self.finished()
        target = os.path.join(self.root, "copy.json")
        shutil.copy(self.path("public/catalog.json"), target)
        os.remove(self.path("public/catalog.json"))
        os.symlink(target, self.path("public/catalog.json"))
        self.assertEqual(["entry_not_regular"], self.codes())

    def test_extra_link_is_found_and_not_followed(self):
        self.finished()
        os.symlink(self.root, self.path("public/loop"))
        self.assertEqual(["entry_not_regular"], self.codes())

    def test_changed_hash_record_is_found(self):
        self.finished()
        with open(self.path(output.HASH_RECORD), "rb") as handle:
            record = json.loads(handle.read())
        # Re-point the list at a changed file: every listed file still matches, the list itself does not.
        with open(self.path("public/catalog.json"), "wb") as handle:
            handle.write(b"[1]\n")
        for entry in record["files"]:
            if entry["path"] == "public/catalog.json":
                entry.update(bytes=4, sha256=sha256(b"[1]\n"))
        with open(self.path(output.HASH_RECORD), "wb") as handle:
            handle.write(output.json_bytes(record))
        self.assertEqual(["hash_record_mismatch"], self.codes())

    def test_record_without_the_hash_of_the_list_does_not_verify(self):
        folder = output.OutputFolder.create_exclusive(self.out)
        folder.write_started({"status": "STARTED"})
        folder.write("review/a.json", b"1")
        folder.write_hash_record()
        folder.finish(self.record("PREPARED_FOR_REVIEW"))
        self.assertEqual(["hash_record_mismatch"], self.codes())

    def hostile_hash_record(self, files):
        """A finished folder whose hash record is replaced, with the final record naming the new one."""
        folder = output.OutputFolder.create_exclusive(self.out)
        folder.write_started({"status": "STARTED"})
        folder.write("review/a.json", b"1")
        folder.write_hash_record()
        data = output.json_bytes(files)
        with open(self.path(output.HASH_RECORD), "wb") as handle:
            handle.write(data)
        folder.finish(dict(self.record("PREPARED_FOR_REVIEW"), outputHashesSha256=sha256(data)))

    def test_hostile_hash_records_are_refused(self):
        outside = os.path.join(self.root, "outside.txt")
        with open(outside, "wb") as handle:
            handle.write(b"1")
        good = {"path": "review/a.json", "bytes": 1, "sha256": sha256(b"1")}
        cases = {
            "traversal": {"files": [dict(good, path="../outside.txt")]},
            "absolute": {"files": [dict(good, path=outside)]},
            "backslash": {"files": [dict(good, path="review\\a.json")]},
            "dot": {"files": [dict(good, path="review/./a.json")]},
            "duplicate": {"files": [good, good]},
            "case duplicate": {"files": [good, dict(good, path="Review/A.json")]},
            "the record itself": {"files": [good, dict(good, path=output.RECORD)]},
            "the list itself": {"files": [good, dict(good, path=output.HASH_RECORD)]},
            "extra key": {"files": [dict(good, note="x")]},
            "missing key": {"files": [{"path": "review/a.json", "bytes": 1}]},
            "bool size": {"files": [dict(good, bytes=True)]},
            "negative size": {"files": [dict(good, bytes=-1)]},
            "upper hash": {"files": [dict(good, sha256=good["sha256"].upper())]},
            "path not text": {"files": [dict(good, path=["review", "a.json"])]},
            "entry not object": {"files": ["review/a.json"]},
            "files not list": {"files": {"review/a.json": good}},
            "extra top key": {"files": [good], "also": 1},
            "not an object": [good],
        }
        for name, record in cases.items():
            with self.subTest(case=name):
                shutil.rmtree(self.out, ignore_errors=True)
                self.hostile_hash_record(record)
                result = output.verify_output(self.out)
                self.assertFalse(result["ok"])
                self.assertEqual(["hash_record_unreadable"], self.codes(result))

    def test_unreadable_records(self):
        self.finished()
        with open(self.path(output.RECORD), "wb") as handle:
            handle.write(b"{not json")
        self.assertEqual(["record_unreadable"], self.codes())
        with open(self.path(output.RECORD), "wb") as handle:
            handle.write(b"[]")
        self.assertEqual(["record_unreadable"], self.codes())
        os.remove(self.path(output.RECORD))
        self.assertEqual(["record_unreadable"], self.codes())
        os.symlink(self.path("public/catalog.json"), self.path(output.RECORD))
        self.assertEqual(["record_unreadable"], self.codes())

    def test_oversized_record_is_not_read(self):
        self.finished()
        with open(self.path(output.RECORD), "wb") as handle:
            handle.write(b'{"status": "PREPARED_FOR_REVIEW", "pad": "' + b"x" * (4 * 2**20) + b'"}')
        self.assertEqual(["record_unreadable"], self.codes())

    def test_status_text_from_a_hostile_record_is_not_echoed(self):
        self.finished(status=SECRET + "\n<script>")
        result = output.verify_output(self.out)
        self.assertIsNone(result["status"])
        self.assertNotIn(SECRET, json.dumps(result))

    def test_only_a_status_this_tool_writes_is_reported_back(self):
        # After review: any plain string found in the unhashed record used to be handed back as the status.
        for status in ("APPROVED FOR RELEASE (minted, verified)", "APPROVED", "prepared_for_review", "READY", "Verified"):
            with self.subTest(status=status):
                shutil.rmtree(self.out, ignore_errors=True)
                self.finished(status=status)
                result = output.verify_output(self.out)
                self.assertEqual((False, None), (result["ok"], result["status"]))
                self.assertNotIn(status, json.dumps(result))
        for status in ("STARTED", "FAILED"):
            shutil.rmtree(self.out, ignore_errors=True)
            self.finished(status=status)
            self.assertEqual((False, status), (output.verify_output(self.out)["ok"], output.verify_output(self.out)["status"]))
        self.assertEqual(("STARTED", "FAILED", "PREPARED_FOR_REVIEW", "INCOMPLETE_MASTERS_NOT_VERIFIED"),
                         output.KNOWN_STATUSES)

    def issues(self, *severities) -> bytes:
        return output.json_bytes({"schema": "cozmc-issues/1", "issues": [
            {"code": "some_code", "severity": severity, "subject": "x", "detail": {}} for severity in severities]})

    def test_complete_status_beside_a_blocking_issue_does_not_verify(self):
        # After review: the record is covered by no hash, so one edit of it (FAILED to PREPARED_FOR_REVIEW)
        # used to verify. The issue list IS hashed, and a blocking issue in it means the run failed.
        for status in ("PREPARED_FOR_REVIEW", "INCOMPLETE_MASTERS_NOT_VERIFIED"):
            with self.subTest(status=status):
                shutil.rmtree(self.out, ignore_errors=True)
                self.finished(status=status, issues=self.issues("info", "block", "warn"))
                result = output.verify_output(self.out)
                self.assertFalse(result["ok"])
                self.assertIn({"code": "record_contradicts_issues", "path": "review/issues.json"}, result["problems"])
        shutil.rmtree(self.out)
        self.finished(issues=self.issues("info", "warn", "warn"))
        self.assertEqual([], self.codes())

    def test_prepared_status_beside_a_master_that_was_not_verified_does_not_verify(self):
        not_all = output.json_bytes({"artworks": [{"id": "a", "verified": True}, {"id": "b", "verified": False}]})
        self.finished(source_hashes=not_all)
        result = output.verify_output(self.out)
        self.assertEqual((False, [{"code": "record_contradicts_source_hashes", "path": "review/source-hashes.json"}]),
                         (result["ok"], result["problems"]))
        # The status such a run really has is consistent with it.
        shutil.rmtree(self.out)
        self.finished(status="INCOMPLETE_MASTERS_NOT_VERIFIED", source_hashes=not_all)
        self.assertEqual([], self.codes())
        for odd in ({"id": "b"}, {"id": "b", "verified": None}, {"id": "b", "verified": "true"}, {"id": "b", "verified": 1}):
            with self.subTest(entry=odd):
                shutil.rmtree(self.out)
                self.finished(source_hashes=output.json_bytes({"artworks": [odd]}))
                self.assertEqual(["record_contradicts_source_hashes"], self.codes())

    def test_review_files_that_cannot_be_compared_do_not_verify(self):
        cases = {
            "issues": (None, b"[]\n", b"{not json", output.json_bytes({"issues": {"a": 1}}),
                       output.json_bytes({"issues": ["block"]}), output.json_bytes({"schema": "cozmc-issues/1"})),
            "source_hashes": (None, b"[]\n", b"\xff", output.json_bytes({"artworks": "none"}),
                              output.json_bytes({"artworks": [True]}), output.json_bytes({})),
        }
        for name, contents in cases.items():
            for content in contents:
                with self.subTest(file=name, content=content):
                    shutil.rmtree(self.out, ignore_errors=True)
                    self.finished(**{name: content})
                    self.assertEqual(["review_file_unreadable"], self.codes())

    def edit_record(self, **changes):
        path = self.path("PREPARATION.json")
        with open(path, encoding="utf-8") as handle:
            record = json.load(handle)
        for name, value in changes.items():
            if value is None:
                record.pop(name, None)
            else:
                record[name] = value
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(record, handle)

    def test_a_complete_status_must_agree_with_the_record_it_stands_in(self):
        # Independent review, R2: a final scan finding was only in the unhashed record, and a changed
        # status beside it verified.
        finding = {"path": "public/catalog.json", "kind": "text", "pattern": "email"}
        for changes in ({"privacyScan": {"findings": 1, "items": [finding]}}, {"privacyScan": None},
                        {"privacyScan": {"findings": 0, "items": [finding]}}, {"privacyScan": {"findings": False, "items": []}},
                        {"issues": {"block": 1, "warn": 0, "info": 0}}, {"issues": None}, {"issues": {"block": 0}},
                        {"issues": {"block": "0", "warn": 0, "info": 0}}, {"internalError": {"code": "internal_error"}}):
            with self.subTest(changes=changes):
                shutil.rmtree(self.out, ignore_errors=True)
                self.finished()
                self.assertEqual([], self.codes())
                self.edit_record(**changes)
                self.assertIn("record_contradicts_itself", self.codes())

    def test_a_complete_status_must_agree_with_the_hashed_outcome(self):
        # The same failure with every trace of it also edited out of the record: the outcome file is hashed.
        finding = {"path": "public/catalog.json", "kind": "text", "pattern": "email"}
        counts = {"block": 0, "warn": 0, "info": 0}
        cases = {
            "failed": output.run_result("FAILED", dict(counts, block=1), BLOCKERS, [finding]),
            "failed, no finding": output.run_result("FAILED", counts, BLOCKERS, []),
            "another status": output.run_result("INCOMPLETE_MASTERS_NOT_VERIFIED", counts, BLOCKERS, []),
            "a finding": output.run_result("PREPARED_FOR_REVIEW", counts, BLOCKERS, [finding]),
            "other blockers": output.run_result("PREPARED_FOR_REVIEW", counts, [], []),
        }
        for name, outcome in cases.items():
            with self.subTest(case=name):
                shutil.rmtree(self.out, ignore_errors=True)
                self.finished(run_result=output.json_bytes(outcome))
                self.assertEqual(["record_contradicts_run_result"], self.codes())
        for content in (None, b"[]\n", b"{not json"):
            with self.subTest(content=content):
                shutil.rmtree(self.out, ignore_errors=True)
                self.finished(run_result=content)
                self.assertEqual(["review_file_unreadable"], self.codes())

    def test_a_private_looking_file_name_is_not_printed(self):
        self.finished()
        name = "public/jane.private-1990-04-17.txt"
        with open(self.path(name), "w") as handle:
            handle.write("x")
        problem, = output.verify_output(self.out)["problems"]
        self.assertEqual("file_not_listed", problem["code"])
        self.assertRegex(problem["path"], r"^item_[0-9a-f]{16}\Z")

    def test_release_blockers_cannot_be_dropped_from_the_record(self):
        self.finished()
        self.edit_record(releaseBlockers=[])
        self.assertEqual(["record_contradicts_run_result"], self.codes())

    def test_folder_that_is_absent_a_file_or_a_link(self):
        self.assertEqual(["output_not_found"], self.codes())
        with open(self.out, "w") as handle:
            handle.write("x")
        self.assertEqual(["output_not_found"], self.codes())
        os.remove(self.out)
        real = os.path.join(self.root, "real")
        self.out = real
        self.finished()
        link = os.path.join(self.root, "link")
        os.symlink(real, link)
        self.assertEqual(["output_not_found"], self.codes(output.verify_output(link)))
        self.assertEqual(["output_not_found"], self.codes(output.verify_output(None)))


if __name__ == "__main__":
    unittest.main()
