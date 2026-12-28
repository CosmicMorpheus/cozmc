"""Unit tests for the shared issue log and safe labels (cozmc_prep/codes.py)."""
import json
import unittest

from cozmc_prep.codes import IssueLog, PrepError, digest, safe_label


class SafeLabel(unittest.TestCase):
    def test_plain_names_pass(self):
        for value in ("masters/Sample-Aries-4K.png", "Proof 06 Revised", "a", "A (1), b+c"):
            self.assertEqual(value, safe_label(value))

    def test_a_trailing_newline_is_not_safe(self):
        # "$" in a regular expression also matches just before a final newline.
        for value in ("abc\n", "masters/a.png\n", "a\n\n"):
            self.assertIsNone(safe_label(value), repr(value))

    def test_unsafe_values(self):
        for value in ("", " lead", "../x", "a/../b", "a//b", "a/./b", "a\\b", "C:x", "<b>", "a\tb", "a\x00b",
                      "é", "a" * 161, "x\r", 5, None, b"abc"):
            self.assertIsNone(safe_label(value), repr(value))


class Log(unittest.TestCase):
    def test_unsafe_detail_is_replaced_by_a_digest(self):
        hostile = "<script>alert(1)</script>\n"
        log = IssueLog()
        log.block("member_traversal", hostile, name=hostile, nested={"k": [hostile]}, size=3, ok=True)
        text = json.dumps(log.to_list())
        self.assertNotIn("script", text)
        issue = log.issues[0]
        self.assertEqual("item_" + digest(hostile), issue.subject)
        self.assertEqual({"withheld": True, "digest": digest(hostile), "length": len(hostile)}, issue.detail["name"])
        self.assertEqual((3, True), (issue.detail["size"], issue.detail["ok"]))

    def test_a_hash_with_a_trailing_newline_is_not_passed_through(self):
        log = IssueLog()
        log.info("some_code", "run", value="a" * 64 + "\n")
        self.assertIs(True, log.issues[0].detail["value"]["withheld"])

    def test_codes_and_severities_are_checked(self):
        log = IssueLog()
        for bad in ("Bad", "x", "has space", "trailing_newline\n"):
            with self.assertRaises(ValueError):
                log.add(bad, "info")
        with self.assertRaises(ValueError):
            log.add("fine_code", "fatal")

    def test_blocking_and_error_detail(self):
        log = IssueLog()
        log.warn("one_warning")
        self.assertEqual([], log.blocking())
        log.block("one_block")
        self.assertEqual(["one_block"], [issue.code for issue in log.blocking()])
        self.assertIs(True, PrepError("some_code", raw="a\nb").detail["raw"]["withheld"])


if __name__ == "__main__":
    unittest.main()
