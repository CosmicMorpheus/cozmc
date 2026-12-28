"""Unit tests for cozmc_prep.manifest. Synthetic manifests only, built here; no supplied artwork."""
import copy
import hashlib
import json
import os
import random
import shutil
import tempfile
import time
import unittest

from cozmc_prep import manifest as mf
from cozmc_prep.codes import IssueLog
from cozmc_prep.privacy import private_key_name

# A marker that must never reach a report, used as a hostile key or value. It holds no word that
# private_key_name knows, so a key built from it is "unknown", not "private".
SECRET = "Zq9CanaryMarker"


def sha(label: str) -> str:
    return hashlib.sha256(label.encode()).hexdigest()


def valid() -> dict:
    """A complete, valid zodiac-12 manifest with made-up titles and hashes."""
    artworks = []
    for number, sign in enumerate(mf.SIGNS, start=1):
        artworks.append({
            "id": f"sample-{sign}",
            "sign": sign,
            "title": f"Sample Guardian {number}",
            "cardLabel": None,
            "approvedVersion": f"Test {number:02d}",
            "alt": f"A generated test pattern of coloured bands, number {number}.",
            "faces": 1,
            "master": {"sha256": sha(f"master-{sign}"), "bytes": 1000 + number},
            "priorDerivatives": [
                {"width": 480, "file": f"sample-{sign}-480.webp", "sha256": sha(f"d480-{sign}"), "bytes": 100 + number},
                {"width": 960, "file": f"sample-{sign}-960.webp", "sha256": sha(f"d960-{sign}"), "bytes": 200 + number},
            ],
            "glow": {"points": [], "review": None},
            "symbolism": None,
        })
    return {
        "schema": "cozmc-collection-manifest/1",
        "collection": {
            "id": "sample-prints", "name": "Sample Prints", "series": "Sample Series", "version": "V1",
            "kind": "zodiac-12", "artist": {"id": "tester", "name": "TESTER"},
            "coverArtworkId": None,
        },
        "masters": {"mediaType": "image/png", "width": 4096, "height": 4096, "alpha": "opaque"},
        "derivatives": {"widths": [480, 960], "quality": 82},
        "signatures": [
            {"id": "mark-gold", "file": "mark-gold.webp", "sha256": sha("sig-gold"), "tone": "gold", "useOn": "dark",
             "vectorFile": "mark-gold.svg", "vectorSha256": sha("sig-gold-svg")},
            {"id": "mark-ink", "file": "mark-ink.webp", "sha256": sha("sig-ink"), "tone": "ink", "useOn": "light"},
        ],
        "selectedSignature": "mark-gold",
        "status": {
            "artworkApproval": {"state": "reported_approved", "evidence": "record A-1"},
            "signatureSelection": {"state": "pending", "evidence": None},
        },
        "artworks": artworks,
    }


def open_manifest(count: int = 2) -> dict:
    data = valid()
    data["collection"]["kind"] = "open"
    data["artworks"] = data["artworks"][:count]
    for artwork in data["artworks"]:
        del artwork["sign"]
    return data


def check(data):
    log = IssueLog()
    return mf.validate_manifest_data(data, log), log


def at(log, code):
    """Subjects (locations) of the issues with this code."""
    return [issue.subject for issue in log.issues if issue.code == code]


def dumped(log) -> str:
    return json.dumps(log.to_list(), ensure_ascii=False)


class ManifestCase(unittest.TestCase):
    def assertBlocked(self, data, code, where=None):
        result, log = check(data)
        self.assertIsNone(result, "a manifest with a blocking issue must not be returned")
        self.assertIn(code, log.codes())
        self.assertEqual("block", next(i.severity for i in log.issues if i.code == code))
        if where is not None:
            self.assertIn(where, at(log, code))
        return log

    def assertAccepted(self, data):
        result, log = check(data)
        self.assertEqual([], [(i.code, i.subject) for i in log.blocking()])
        self.assertIsNotNone(result)
        return result, log


class ValidManifest(ManifestCase):
    def test_fields_are_carried_exactly(self):
        m, log = self.assertAccepted(valid())
        self.assertEqual(("cozmc-collection-manifest/1", "sample-prints", "Sample Prints", "Sample Series", "V1",
                          "zodiac-12", "tester", "TESTER"),
                         (m.schema, m.collection_id, m.name, m.series, m.version, m.kind, m.artist_id, m.artist_name))
        self.assertIsNone(m.description)
        self.assertIsNone(m.cover_artwork_id)
        self.assertIsNone(m.gallery_order)
        self.assertEqual(("image/png", 4096, 4096, "opaque"),
                         (m.master_media_type, m.master_width, m.master_height, m.master_alpha))
        self.assertEqual(((480, 960), 82), (m.widths, m.quality))
        self.assertEqual(2, len(m.signatures))
        self.assertIs(m.signatures[0], m.selected_signature)
        self.assertEqual(("mark-gold", "mark-gold.webp", sha("sig-gold"), "gold", "dark", "mark-gold.svg",
                          sha("sig-gold-svg")),
                         (m.selected_signature.id, m.selected_signature.file, m.selected_signature.sha256,
                          m.selected_signature.tone, m.selected_signature.use_on, m.selected_signature.vector_file,
                          m.selected_signature.vector_sha256))
        self.assertIsNone(m.signatures[1].vector_file)
        self.assertEqual({"foil": 72, "stars": 68, "tilt": 12}, m.effects)
        self.assertEqual("", m.sha256)
        self.assertEqual(12, len(m.artworks))
        first = m.artworks[0]
        self.assertEqual(("sample-aries", "aries", "Sample Guardian 1", None, "Test 01", 1, sha("master-aries"), 1001),
                         (first.id, first.sign, first.title, first.card_label, first.approved_version, first.faces,
                          first.master_sha256, first.master_bytes))
        self.assertEqual((), first.glow_points)
        self.assertIsNone(first.glow_review)
        self.assertIsNone(first.symbolism)
        self.assertEqual(mf.PriorDerivative(480, "sample-aries-480.webp", sha("d480-aries"), 101),
                         first.prior_derivatives[0])
        self.assertEqual("Sample Guardian 1", first.card_text())

    def test_constants(self):
        self.assertEqual(12, len(mf.SIGNS))
        self.assertEqual(("artworkApproval", "signatureSelection", "signaturePlacement", "holoDerivativePermission",
                          "mintStatus", "releasePermission"), mf.STATUS_FIELDS)

    def test_dataclasses_are_frozen(self):
        m, _ = self.assertAccepted(valid())
        with self.assertRaises(AttributeError):
            m.name = "x"
        with self.assertRaises(AttributeError):
            m.artworks[0].title = "x"
        with self.assertRaises(AttributeError):
            m.status["mintStatus"].state = "minted"

    def test_expected_notices_on_a_valid_manifest(self):
        _, log = self.assertAccepted(valid())
        self.assertEqual(["collection/coverArtworkId"], at(log, "gallery_cover_not_chosen"))
        self.assertEqual(12, len(at(log, "symbolism_not_supplied")))
        self.assertEqual(["manifest"], at(log, "approval_reference_not_verified"))
        self.assertEqual({"warn", "info"}, {i.severity for i in log.issues})

    def test_no_schema_key_counts_as_private(self):
        self.assertEqual([], [key for key in mf._SCHEMA_KEYS if private_key_name(key)])

    def test_optional_sections_may_be_absent(self):
        data = valid()
        del data["status"]
        for artwork in data["artworks"]:
            for key in ("cardLabel", "faces", "priorDerivatives", "glow", "symbolism"):
                artwork.pop(key, None)
            del artwork["master"]["bytes"]
        m, log = self.assertAccepted(data)
        self.assertEqual(1, m.artworks[0].faces)
        self.assertIsNone(m.artworks[0].master_bytes)
        self.assertEqual((), m.artworks[0].prior_derivatives)
        self.assertEqual([], at(log, "approval_reference_not_verified"))


class LoadFromFile(ManifestCase):
    def setUp(self):
        self.folder = tempfile.mkdtemp(prefix="cozmc-manifest-test-")
        self.addCleanup(shutil.rmtree, self.folder, ignore_errors=True)

    def write(self, content) -> str:
        path = os.path.join(self.folder, "manifest.json")
        with open(path, "wb") as handle:
            handle.write(content if isinstance(content, bytes) else content.encode("utf-8"))
        return path

    def load(self, content):
        log = IssueLog()
        return mf.load_manifest(self.write(content), log), log

    def assertLoadBlocked(self, content, code):
        result, log = self.load(content)
        self.assertIsNone(result)
        self.assertIn(code, [i.code for i in log.blocking()])
        return log

    def test_valid_file_loads_and_records_its_hash(self):
        raw = json.dumps(valid(), indent=2).encode()
        result, log = self.load(raw)
        self.assertEqual([], log.blocking())
        self.assertEqual(hashlib.sha256(raw).hexdigest(), result.sha256)
        self.assertEqual(12, len(result.artworks))

    def test_accepts_a_path_object(self):
        import pathlib
        path = pathlib.Path(self.write(json.dumps(valid())))
        self.assertIsNotNone(mf.load_manifest(path, IssueLog()))

    def test_missing_file(self):
        log = IssueLog()
        self.assertIsNone(mf.load_manifest(os.path.join(self.folder, "absent.json"), log))
        self.assertEqual(["manifest_unreadable"], log.codes())

    def test_a_folder_is_not_a_manifest(self):
        log = IssueLog()
        self.assertIsNone(mf.load_manifest(self.folder, log))
        self.assertEqual(["manifest_unreadable"], log.codes())

    @unittest.skipUnless(hasattr(os, "mkfifo"), "needs named pipes")
    def test_a_named_pipe_is_refused_without_waiting(self):
        path = os.path.join(self.folder, "pipe.json")
        os.mkfifo(path)
        log = IssueLog()
        started = time.monotonic()
        self.assertIsNone(mf.load_manifest(path, log))
        self.assertLess(time.monotonic() - started, 5)
        self.assertEqual(["manifest_unreadable"], log.codes())

    def test_five_mebibyte_file_is_too_large(self):
        raw = json.dumps(valid()).encode()
        self.assertLoadBlocked(raw + b" " * (5 * 2**20 - len(raw)), "manifest_too_large")

    def test_size_limit_is_exact(self):
        raw = json.dumps(valid()).encode()
        at_limit = raw + b" " * (mf.MAX_BYTES - len(raw))
        result, log = self.load(at_limit)
        self.assertEqual([], log.blocking())
        self.assertIsNotNone(result)
        self.assertLoadBlocked(at_limit + b" ", "manifest_too_large")

    def test_not_utf8(self):
        self.assertLoadBlocked(b'{"schema": "\xff\xfe"}', "manifest_not_utf8")
        self.assertLoadBlocked(json.dumps(valid()).encode("utf-16"), "manifest_not_utf8")

    def test_byte_order_mark_is_refused(self):
        self.assertLoadBlocked(b"\xef\xbb\xbf" + json.dumps(valid()).encode(), "manifest_invalid_json")

    def test_invalid_json(self):
        for text in ("", "{", '{"schema": }', "{'schema': 1}", '{"a": 1,}', "[1, 2", '{"a": 1} trailing'):
            with self.subTest(text=text):
                self.assertLoadBlocked(text, "manifest_invalid_json")

    def test_invalid_json_reports_a_position_not_the_text(self):
        log = self.assertLoadBlocked('{"x": "%s", oops}' % SECRET, "manifest_invalid_json")
        self.assertIsInstance(log.issues[0].detail["line"], int)
        self.assertNotIn(SECRET, dumped(log))

    def test_nan_and_infinity_are_refused(self):
        for constant in ("NaN", "Infinity", "-Infinity"):
            with self.subTest(constant=constant):
                text = json.dumps(valid()).replace('"quality": 82', '"quality": ' + constant)
                self.assertIn(constant, text)
                self.assertLoadBlocked(text, "manifest_invalid_number")

    def test_overflowing_float_is_refused(self):
        text = json.dumps(valid()).replace('"quality": 82', '"quality": 1e999')
        self.assertLoadBlocked(text, "manifest_invalid_number")

    def test_overlong_integer_is_refused(self):
        text = json.dumps(valid()).replace('"quality": 82', '"quality": ' + "9" * 5000)
        self.assertLoadBlocked(text, "manifest_invalid_json")

    def test_root_must_be_an_object(self):
        for text in ("[]", '"text"', "12", "null", "true", "[{}]"):
            with self.subTest(text=text):
                log = self.assertLoadBlocked(text, "manifest_not_object")
                self.assertEqual(["manifest"], at(log, "manifest_not_object"))

    def test_duplicate_key_at_the_root(self):
        text = json.dumps(valid())[:-1] + ', "schema": "cozmc-collection-manifest/1"}'
        log = self.assertLoadBlocked(text, "manifest_duplicate_key")
        self.assertEqual(["manifest"], at(log, "manifest_duplicate_key"))

    def test_duplicate_key_in_a_nested_object(self):
        # The hostile shape: a first value a reviewer sees, a second one the parser keeps.
        text = json.dumps(valid()).replace('"title": "Sample Guardian 3"',
                                           '"title": "Shown", "title": "Sample Guardian 3"')
        log = self.assertLoadBlocked(text, "manifest_duplicate_key")
        self.assertEqual(["artworks/2"], at(log, "manifest_duplicate_key"))

    def test_duplicate_key_inside_an_unknown_object(self):
        text = json.dumps(valid())[:-1] + ', "extra": {"deep": [{"k": 1, "k": 2}]}}'
        log = self.assertLoadBlocked(text, "manifest_duplicate_key")
        self.assertEqual(["unknown-key/unknown-key/0"], at(log, "manifest_duplicate_key"))

    def test_duplicate_keys_that_differ_only_by_escape(self):
        text = json.dumps(valid()).replace('"quality": 82', '"quality": 82, "qualit\\u0079": 1')
        self.assertLoadBlocked(text, "manifest_duplicate_key")

    def test_depth_limit(self):
        deep = "[" * (mf.MAX_DEPTH + 1) + "]" * (mf.MAX_DEPTH + 1)
        self.assertLoadBlocked('{"schema": %s}' % deep, "manifest_too_deep")

    def test_depth_just_inside_the_limit_is_parsed(self):
        nested = "[" * (mf.MAX_DEPTH - 1) + "]" * (mf.MAX_DEPTH - 1)
        _, log = self.load('{"extra": %s}' % nested)
        self.assertNotIn("manifest_too_deep", log.codes())
        self.assertIn("manifest_unknown_key", log.codes())

    def test_hundred_thousand_open_brackets_are_refused_quickly(self):
        started = time.monotonic()
        self.assertLoadBlocked("[" * 100_000, "manifest_too_deep")
        self.assertLoadBlocked('{"a":' * 100_000, "manifest_too_deep")
        self.assertLess(time.monotonic() - started, 5)

    def test_brackets_inside_strings_do_not_count_as_depth(self):
        data = valid()
        data["artworks"][0]["alt"] = "[" * 40 + ' \\ " ' + "{" * 40
        result, log = self.load(json.dumps(data))
        self.assertEqual([], log.blocking())
        self.assertIsNotNone(result)

    def test_megabytes_of_escaped_quotes_do_not_stall_the_depth_check(self):
        text = '{"a": "' + '\\"' * 1_500_000
        started = time.monotonic()
        self.assertLoadBlocked(text, "manifest_invalid_json")
        self.assertLess(time.monotonic() - started, 10)

    def test_lone_surrogate_escape_is_refused(self):
        text = json.dumps(valid()).replace("Sample Guardian 1\"", "Sample \\ud800 Guardian\"")
        log = self.assertLoadBlocked(text, "manifest_control_character")
        self.assertEqual(["artworks/0/title"], at(log, "manifest_control_character"))

    def test_a_blocked_file_returns_none_even_if_the_log_already_had_issues(self):
        log = IssueLog()
        log.warn("earlier_warning")
        self.assertIsNotNone(mf.load_manifest(self.write(json.dumps(valid())), log))


class Strictness(ManifestCase):
    def test_non_object_data(self):
        for data in ([], "text", 5, None):
            with self.subTest(data=data):
                self.assertBlocked(data, "manifest_not_object", "manifest")

    def test_unknown_key_at_every_level(self):
        places = {
            "manifest": lambda d: d,
            "collection": lambda d: d["collection"],
            "collection/artist": lambda d: d["collection"]["artist"],
            "masters": lambda d: d["masters"],
            "derivatives": lambda d: d["derivatives"],
            "signatures/1": lambda d: d["signatures"][1],
            "holo": lambda d: d.setdefault("holo", {}),
            "holo/effects": lambda d: d.setdefault("holo", {}).setdefault("effects", {}),
            "status": lambda d: d["status"],
            "status/artworkApproval": lambda d: d["status"]["artworkApproval"],
            "artworks/4": lambda d: d["artworks"][4],
            "artworks/4/master": lambda d: d["artworks"][4]["master"],
            "artworks/4/priorDerivatives/1": lambda d: d["artworks"][4]["priorDerivatives"][1],
            "artworks/4/glow": lambda d: d["artworks"][4]["glow"],
            "artworks/4/status": lambda d: d["artworks"][4].setdefault("status", {}),
        }
        for where, find in places.items():
            with self.subTest(where=where):
                data = valid()
                find(data)["extraThing" + SECRET] = 1
                log = self.assertBlocked(data, "manifest_unknown_key", where)
                self.assertNotIn(SECRET, dumped(log))

    def test_unknown_key_in_review_and_point(self):
        data = valid()
        data["artworks"][0]["glow"] = {
            "points": [{"x": 0.5, "y": 0.5, "color": "#aabbcc", "radius": 0.1, "extraThing": 1}],
            "review": {"state": "approved", "evidence": "record G-1", "facesReviewed": 1, "extraThing": 1}}
        log = self.assertBlocked(data, "manifest_unknown_key")
        self.assertEqual({"artworks/0/glow/points/0", "artworks/0/glow/review"}, set(at(log, "manifest_unknown_key")))

    def test_private_field_names_anywhere(self):
        places = {
            "manifest": lambda d: d,
            "collection": lambda d: d["collection"],
            "collection/artist": lambda d: d["collection"]["artist"],
            "signatures/0": lambda d: d["signatures"][0],
            "status/artworkApproval": lambda d: d["status"]["artworkApproval"],
            "artworks/7": lambda d: d["artworks"][7],
            "artworks/7/master": lambda d: d["artworks"][7]["master"],
            "artworks/7/glow": lambda d: d["artworks"][7]["glow"],
        }
        for key in ("customerName", "wallet", "birthDate", "date_of_birth", "ownerEmail", "seed phrase",
                    "PrivateKey", "Latitude", "timeZone", "natalChart"):
            for where, find in places.items():
                with self.subTest(key=key, where=where):
                    data = valid()
                    find(data)[key] = SECRET
                    log = self.assertBlocked(data, "manifest_private_field", where)
                    self.assertNotIn("manifest_unknown_key", log.codes())
                    text = dumped(log)
                    self.assertNotIn(key, text)
                    self.assertNotIn(SECRET, text)

    def test_private_field_nested_under_unknown_keys(self):
        data = valid()
        data["artworks"][2]["notes" + SECRET] = [{"inner": {"walletAddress": SECRET}}]
        log = self.assertBlocked(data, "manifest_private_field", "artworks/2/unknown-key/0/unknown-key")
        self.assertIn("artworks/2", at(log, "manifest_unknown_key"))
        self.assertNotIn(SECRET, dumped(log))
        self.assertNotIn("walletAddress", dumped(log))

    def test_private_field_as_a_status_name(self):
        data = valid()
        data["status"]["holderApproval"] = {"state": "pending", "evidence": None}
        self.assertBlocked(data, "manifest_private_field", "status")

    def test_hostile_key_is_reported_by_digest_only(self):
        data = valid()
        hostile = "x\n\x1b[31m<script>" + SECRET
        data["collection"][hostile] = 1
        log = self.assertBlocked(data, "manifest_unknown_key", "collection")
        issue = next(i for i in log.issues if i.code == "manifest_unknown_key")
        self.assertRegex(issue.detail["key_digest"], r"^[0-9a-f]{16}$")
        self.assertEqual(len(hostile), issue.detail["key_length"])
        self.assertNotIn(SECRET, dumped(log))
        self.assertNotIn("script", dumped(log))

    def test_non_string_key_from_a_python_caller(self):
        data = valid()
        data["collection"][5] = "x"
        self.assertBlocked(data, "manifest_unknown_key", "collection")

    def test_missing_required_fields(self):
        cases = [
            ("schema", lambda d: d.pop("schema")),
            ("collection", lambda d: d.pop("collection")),
            ("masters", lambda d: d.pop("masters")),
            ("derivatives", lambda d: d.pop("derivatives")),
            ("signatures", lambda d: d.pop("signatures")),
            ("selectedSignature", lambda d: d.pop("selectedSignature")),
            ("artworks", lambda d: d.pop("artworks")),
            ("collection/id", lambda d: d["collection"].pop("id")),
            ("collection/name", lambda d: d["collection"].pop("name")),
            ("collection/series", lambda d: d["collection"].pop("series")),
            ("collection/version", lambda d: d["collection"].pop("version")),
            ("collection/kind", lambda d: d["collection"].pop("kind")),
            ("collection/artist", lambda d: d["collection"].pop("artist")),
            ("collection/artist/id", lambda d: d["collection"]["artist"].pop("id")),
            ("collection/artist/name", lambda d: d["collection"]["artist"].pop("name")),
            ("masters/mediaType", lambda d: d["masters"].pop("mediaType")),
            ("masters/width", lambda d: d["masters"].pop("width")),
            ("masters/height", lambda d: d["masters"].pop("height")),
            ("masters/alpha", lambda d: d["masters"].pop("alpha")),
            ("derivatives/widths", lambda d: d["derivatives"].pop("widths")),
            ("derivatives/quality", lambda d: d["derivatives"].pop("quality")),
            ("signatures/0/id", lambda d: d["signatures"][0].pop("id")),
            ("signatures/0/file", lambda d: d["signatures"][0].pop("file")),
            ("signatures/0/sha256", lambda d: d["signatures"][0].pop("sha256")),
            ("signatures/1/tone", lambda d: d["signatures"][1].pop("tone")),
            ("signatures/1/useOn", lambda d: d["signatures"][1].pop("useOn")),
            ("signatures/0/vectorSha256", lambda d: d["signatures"][0].pop("vectorSha256")),
            ("signatures/0/vectorFile", lambda d: d["signatures"][0].pop("vectorFile")),
            ("status/artworkApproval/state", lambda d: d["status"]["artworkApproval"].pop("state")),
            ("artworks/5/id", lambda d: d["artworks"][5].pop("id")),
            ("artworks/5/sign", lambda d: d["artworks"][5].pop("sign")),
            ("artworks/5/title", lambda d: d["artworks"][5].pop("title")),
            ("artworks/5/approvedVersion", lambda d: d["artworks"][5].pop("approvedVersion")),
            ("artworks/5/alt", lambda d: d["artworks"][5].pop("alt")),
            ("artworks/5/master", lambda d: d["artworks"][5].pop("master")),
            ("artworks/5/master/sha256", lambda d: d["artworks"][5]["master"].pop("sha256")),
            ("artworks/5/priorDerivatives/0/width", lambda d: d["artworks"][5]["priorDerivatives"][0].pop("width")),
            ("artworks/5/priorDerivatives/0/file", lambda d: d["artworks"][5]["priorDerivatives"][0].pop("file")),
            ("artworks/5/priorDerivatives/0/sha256", lambda d: d["artworks"][5]["priorDerivatives"][0].pop("sha256")),
            ("artworks/5/priorDerivatives/0/bytes", lambda d: d["artworks"][5]["priorDerivatives"][0].pop("bytes")),
        ]
        for where, remove in cases:
            with self.subTest(where=where):
                data = valid()
                remove(data)
                self.assertBlocked(data, "manifest_missing_field", where)

    def test_null_for_a_required_field_is_missing_not_guessed(self):
        for where, setter in [
            ("collection/name", lambda d: d["collection"].update(name=None)),
            ("artworks/0/title", lambda d: d["artworks"][0].update(title=None)),
            ("artworks/0/master/sha256", lambda d: d["artworks"][0]["master"].update(sha256=None)),
            ("derivatives/quality", lambda d: d["derivatives"].update(quality=None)),
        ]:
            with self.subTest(where=where):
                data = valid()
                setter(data)
                self.assertBlocked(data, "manifest_missing_field", where)

    def test_wrong_types(self):
        cases = [
            ("collection", lambda d: d.update(collection=[])),
            ("collection/name", lambda d: d["collection"].update(name=5)),
            ("collection/id", lambda d: d["collection"].update(id=["a"])),
            ("collection/kind", lambda d: d["collection"].update(kind=12)),
            ("collection/artist", lambda d: d["collection"].update(artist="TESTER")),
            ("collection/galleryOrder", lambda d: d["collection"].update(galleryOrder="3")),
            ("collection/galleryOrder", lambda d: d["collection"].update(galleryOrder=True)),
            ("masters", lambda d: d.update(masters="image/png")),
            ("masters/width", lambda d: d["masters"].update(width="4096")),
            ("masters/width", lambda d: d["masters"].update(width=4096.0)),
            ("masters/height", lambda d: d["masters"].update(height=True)),
            ("derivatives/widths", lambda d: d["derivatives"].update(widths="480")),
            ("derivatives/quality", lambda d: d["derivatives"].update(quality=82.5)),
            ("signatures", lambda d: d.update(signatures={})),
            ("signatures/0", lambda d: d["signatures"].__setitem__(0, "mark")),
            ("signatures/0/sha256", lambda d: d["signatures"][0].update(sha256=5)),
            ("signatures/0/file", lambda d: d["signatures"][0].update(file=["a.webp"])),
            ("selectedSignature", lambda d: d.update(selectedSignature=1)),
            ("holo", lambda d: d.update(holo=[])),
            ("holo/effects", lambda d: d.update(holo={"effects": 72})),
            ("holo/effects/foil", lambda d: d.update(holo={"effects": {"foil": 72.0}})),
            ("holo/effects/tilt", lambda d: d.update(holo={"effects": {"tilt": True}})),
            ("status", lambda d: d.update(status=[])),
            ("status/mintStatus", lambda d: d["status"].update(mintStatus="unknown")),
            ("status/mintStatus/state", lambda d: d["status"].update(mintStatus={"state": 1})),
            ("status/mintStatus/evidence", lambda d: d["status"].update(mintStatus={"state": "unknown", "evidence": 5})),
            ("artworks", lambda d: d.update(artworks={})),
            ("artworks/0", lambda d: d["artworks"].__setitem__(0, "art")),
            ("artworks/0/title", lambda d: d["artworks"][0].update(title=["a"])),
            ("artworks/0/faces", lambda d: d["artworks"][0].update(faces=1.0)),
            ("artworks/0/faces", lambda d: d["artworks"][0].update(faces=True)),
            ("artworks/0/master", lambda d: d["artworks"][0].update(master="hash")),
            ("artworks/0/master/bytes", lambda d: d["artworks"][0]["master"].update(bytes="10")),
            ("artworks/0/priorDerivatives", lambda d: d["artworks"][0].update(priorDerivatives={})),
            ("artworks/0/glow", lambda d: d["artworks"][0].update(glow=[])),
            ("artworks/0/glow/points", lambda d: d["artworks"][0].update(glow={"points": {}})),
            ("artworks/0/glow/review", lambda d: d["artworks"][0].update(glow={"review": "approved"})),
            ("artworks/0/symbolism", lambda d: d["artworks"][0].update(symbolism=3)),
            ("artworks/0/status", lambda d: d["artworks"][0].update(status="minted")),
        ]
        for where, change in cases:
            with self.subTest(where=where):
                data = valid()
                change(data)
                self.assertBlocked(data, "manifest_wrong_type", where)

    def test_schema_must_match(self):
        for schema in ("cozmc-collection-manifest/2", "cozmc-collection-manifest/1 ", "", 1, ["x"]):
            with self.subTest(schema=schema):
                data = valid()
                data["schema"] = schema
                self.assertBlocked(data, "manifest_schema_unsupported", "schema")

    def test_issue_flood_is_capped(self):
        data = valid()
        for number in range(5000):
            data["collection"][f"junk{number}"] = number
        log = self.assertBlocked(data, "manifest_too_many_issues", "manifest")
        self.assertEqual(mf.MAX_ISSUES + 1, len(log.blocking()))

    def test_python_structure_deeper_than_the_limit(self):
        data = valid()
        loop = {}
        loop["again"] = loop                      # a cycle, as a hostile caller could pass
        data["extra"] = loop
        self.assertBlocked(data, "manifest_too_deep")

    def test_non_finite_number_from_a_python_caller(self):
        for value in (float("nan"), float("inf"), float("-inf")):
            with self.subTest(value=value):
                data = valid()
                data["collection"]["galleryOrder"] = value
                self.assertBlocked(data, "manifest_invalid_number", "collection/galleryOrder")

    def test_integer_too_large_for_a_float_is_refused_not_crashed_on(self):
        data = valid()
        data["collection"]["galleryOrder"] = 10 ** 400
        self.assertBlocked(data, "manifest_invalid_value", "collection/galleryOrder")
        data = valid()
        data["artworks"][0]["glow"] = {
            "points": [{"x": 10 ** 400, "y": 0.5, "color": "#aabbcc", "radius": 0.1}],
            "review": {"state": "approved", "evidence": "record G-1", "facesReviewed": 1}}
        self.assertBlocked(data, "glow_point_invalid", "artworks/0/glow/points/0/x")


class Strings(ManifestCase):
    def set_title(self, value):
        data = valid()
        data["artworks"][0]["title"] = value
        return data

    def test_not_nfc(self):
        self.assertBlocked(self.set_title("Cafe\u0301 Guardian"), "manifest_string_not_nfc", "artworks/0/title")
        self.assertAccepted(self.set_title("Caf\u00e9 Guardian"))

    def test_control_and_invisible_characters(self):
        for name, char in [("newline", "\n"), ("tab", "\t"), ("nul", "\x00"), ("escape", "\x1b"), ("delete", "\x7f"),
                           ("c1", "\x85"), ("zero width space", "\u200b"), ("right-to-left override", "\u202e"),
                           ("zero width joiner", "\u200d"), ("line separator", "\u2028"),
                           ("paragraph separator", "\u2029"), ("byte order mark", "\ufeff"),
                           ("lone surrogate", "\ud800")]:
            with self.subTest(character=name):
                self.assertBlocked(self.set_title(f"Sample{char}Guardian"), "manifest_control_character",
                                   "artworks/0/title")

    def test_leading_or_trailing_whitespace(self):
        for value in (" Sample", "Sample ", "Sample\u00a0", "\u3000Sample"):
            with self.subTest(value=value):
                self.assertBlocked(self.set_title(value), "manifest_string_whitespace", "artworks/0/title")

    def test_empty_and_blank(self):
        self.assertBlocked(self.set_title(""), "manifest_empty_string", "artworks/0/title")
        data = valid()
        data["artworks"][0]["alt"] = ""
        self.assertBlocked(data, "manifest_empty_string", "artworks/0/alt")
        data["artworks"][0]["alt"] = "   "
        self.assertBlocked(data, "manifest_string_whitespace", "artworks/0/alt")

    def test_too_long(self):
        data = valid()
        # Words of 49 letters: an unbroken run of 58 letters would also trip the address screen.
        longest = ("z" * 49 + " ") * (mf.MAX_STRING // 50 - 1) + "z" * 50
        self.assertEqual(mf.MAX_STRING, len(longest))
        data["artworks"][0]["alt"] = longest + "z"
        self.assertBlocked(data, "manifest_string_too_long", "artworks/0/alt")
        data["artworks"][0]["alt"] = longest
        self.assertAccepted(data)

    def test_megabyte_string_is_refused_quickly(self):
        data = valid()
        data["artworks"][0]["alt"] = "a.b@" * 500_000
        started = time.monotonic()
        self.assertBlocked(data, "manifest_string_too_long", "artworks/0/alt")
        self.assertLess(time.monotonic() - started, 5)

    def test_every_string_field_is_checked(self):
        cases = [
            ("collection/name", lambda d, v: d["collection"].update(name=v)),
            ("collection/series", lambda d, v: d["collection"].update(series=v)),
            ("collection/version", lambda d, v: d["collection"].update(version=v)),
            ("collection/description", lambda d, v: d["collection"].update(description=v)),
            ("collection/artist/name", lambda d, v: d["collection"]["artist"].update(name=v)),
            ("status/artworkApproval/evidence", lambda d, v: d["status"]["artworkApproval"].update(evidence=v)),
            ("artworks/1/title", lambda d, v: d["artworks"][1].update(title=v)),
            ("artworks/1/cardLabel", lambda d, v: d["artworks"][1].update(cardLabel=v)),
            ("artworks/1/approvedVersion", lambda d, v: d["artworks"][1].update(approvedVersion=v)),
            ("artworks/1/alt", lambda d, v: d["artworks"][1].update(alt=v)),
        ]
        for where, setter in cases:
            with self.subTest(where=where):
                data = valid()
                setter(data, "Sample\u202eGuardian" + SECRET)
                log = self.assertBlocked(data, "manifest_control_character", where)
                self.assertNotIn(SECRET, dumped(log))

    def test_ids(self):
        bad = ["Sample", "sample_art", "sample-", "-sample", "sample--art", "sample art", "sample.art", "s" * 65,
               "sample\n", "", "s\u00e9ance", "con", "nul", "com1", "sample/art", "..", "\uff53ample"]
        places = [
            ("collection/id", lambda d, v: d["collection"].update(id=v)),
            ("collection/artist/id", lambda d, v: d["collection"]["artist"].update(id=v)),
            ("collection/coverArtworkId", lambda d, v: d["collection"].update(coverArtworkId=v)),
            ("signatures/0/id", lambda d, v: d["signatures"][0].update(id=v)),
            ("signatures/0/tone", lambda d, v: d["signatures"][0].update(tone=v)),
            ("selectedSignature", lambda d, v: d.update(selectedSignature=v)),
            ("artworks/3/id", lambda d, v: d["artworks"][3].update(id=v)),
        ]
        for where, setter in places:
            for value in bad:
                with self.subTest(where=where, value=value):
                    data = valid()
                    setter(data, value)
                    self.assertBlocked(data, "manifest_invalid_id", where)

    def test_longest_id_is_accepted(self):
        data = valid()
        longest = "-".join(["sample"] * 9) + "-x"          # hyphenated: 58 letters in a row read as an address
        self.assertEqual(64, len(longest))
        data["artworks"][3]["id"] = longest
        self.assertAccepted(data)

    def test_hashes(self):
        good = sha("x")
        bad = [good.upper(), good[:63], good + "0", good[:63] + "g", good + "\n", " " + good[1:], ""]
        places = [
            ("signatures/0/sha256", lambda d, v: d["signatures"][0].update(sha256=v)),
            ("signatures/0/vectorSha256", lambda d, v: d["signatures"][0].update(vectorSha256=v)),
            ("artworks/3/master/sha256", lambda d, v: d["artworks"][3]["master"].update(sha256=v)),
            ("artworks/3/priorDerivatives/0/sha256", lambda d, v: d["artworks"][3]["priorDerivatives"][0].update(sha256=v)),
        ]
        for where, setter in places:
            for value in bad:
                with self.subTest(where=where, value=value):
                    data = valid()
                    setter(data, value)
                    self.assertBlocked(data, "manifest_invalid_hash", where)

    def test_unsafe_file_names(self):
        bad = ["../mark.webp", "a/mark.webp", "a\\mark.webp", "/mark.webp", "C:mark.webp", ".mark.webp", "-mark.webp",
               "mark.webp ", "mark .webp", "mark\x00.webp", "mark.webp\n", "mark", "mark.webp.exe", "mark.WEBP",
               "m" * 116 + ".webp", "con.webp", "NUL.webp", "lpt1.x.webp", "m\u00e4rk.webp", "mark.webp/", "", "..",
               "mark%2f.webp", "mark;.webp"]
        places = [
            ("signatures/0/file", lambda d, v: d["signatures"][0].update(file=v)),
            ("artworks/2/priorDerivatives/1/file", lambda d, v: d["artworks"][2]["priorDerivatives"][1].update(file=v)),
        ]
        for where, setter in places:
            for value in bad:
                with self.subTest(where=where, value=value):
                    data = valid()
                    setter(data, value + SECRET if value == "mark" else value)
                    log = self.assertBlocked(data, "manifest_unsafe_file_name", where)
                    self.assertNotIn(SECRET, dumped(log))

    def test_file_extensions_by_role(self):
        for where, setter in [
            ("signatures/0/file", lambda d: d["signatures"][0].update(file="mark.svg")),
            ("signatures/0/file", lambda d: d["signatures"][0].update(file="mark.jpg")),
            ("signatures/0/vectorFile", lambda d: d["signatures"][0].update(vectorFile="mark.webp")),
            ("signatures/0/vectorFile", lambda d: d["signatures"][0].update(vectorFile="../mark.svg")),
            ("artworks/0/priorDerivatives/0/file", lambda d: d["artworks"][0]["priorDerivatives"][0].update(file="a.png")),
        ]:
            with self.subTest(where=where):
                data = valid()
                setter(data)
                self.assertBlocked(data, "manifest_unsafe_file_name", where)

    def test_safe_file_names(self):
        data = valid()
        data["signatures"][1]["file"] = "Mark_2.final-v3.png"
        longest = "-".join(["m" * 28] * 4) + ".webp"       # 120 characters, the most a file name may have
        self.assertEqual(120, len(longest))
        data["artworks"][0]["priorDerivatives"][0]["file"] = longest
        self.assertAccepted(data)


class Sections(ManifestCase):
    def test_kind(self):
        data = valid()
        data["collection"]["kind"] = "zodiac-13"
        self.assertBlocked(data, "manifest_invalid_value", "collection/kind")

    def test_masters_values(self):
        for where, change in [
            ("masters/mediaType", lambda d: d["masters"].update(mediaType="image/gif")),
            ("masters/mediaType", lambda d: d["masters"].update(mediaType="image/svg+xml")),
            ("masters/width", lambda d: d["masters"].update(width=0)),
            ("masters/width", lambda d: d["masters"].update(width=-4096)),
            ("masters/height", lambda d: d["masters"].update(height=65536)),
            ("masters/alpha", lambda d: d["masters"].update(alpha="OPAQUE")),
        ]:
            with self.subTest(where=where):
                data = valid()
                change(data)
                self.assertBlocked(data, "manifest_invalid_value", where)
        for alpha in ("opaque", "transparent", "any"):
            data = valid()
            data["masters"]["alpha"] = alpha
            m, _ = self.assertAccepted(data)
            self.assertEqual(alpha, m.master_alpha)

    def test_derivative_widths(self):
        bad = {
            "count": [[], list(range(100, 1000, 100))],
            "integer_range": [[15], [8193], [480.0], ["480"], [True], [None], [480, -1], [[480]]],
            "ascending_unique": [[960, 480], [480, 480], [480, 960, 960], [480, 1600, 960]],
        }
        for rule, values in bad.items():
            for widths in values:
                with self.subTest(rule=rule, widths=widths):
                    data = valid()
                    data["derivatives"]["widths"] = widths
                    for artwork in data["artworks"]:
                        artwork["priorDerivatives"] = []
                    log = self.assertBlocked(data, "derivative_widths_invalid", "derivatives/widths")
                    issue = next(i for i in log.issues if i.code == "derivative_widths_invalid")
                    self.assertEqual(rule, issue.detail["rule"])

    def test_derivative_width_bounds_accepted(self):
        data = valid()
        data["derivatives"]["widths"] = [16, 480, 720, 960, 1600, 2048, 4096, 8192]
        m, _ = self.assertAccepted(data)
        self.assertEqual((16, 480, 720, 960, 1600, 2048, 4096, 8192), m.widths)

    def test_quality(self):
        for quality in (0, 101, -1):
            with self.subTest(quality=quality):
                data = valid()
                data["derivatives"]["quality"] = quality
                self.assertBlocked(data, "manifest_invalid_value", "derivatives/quality")
        for quality in (1, 100):
            data = valid()
            data["derivatives"]["quality"] = quality
            self.assertEqual(quality, self.assertAccepted(data)[0].quality)

    def test_signature_list_size(self):
        data = valid()
        data["signatures"] = []
        self.assertBlocked(data, "manifest_invalid_value", "signatures")
        data = valid()
        data["signatures"] = [
            {"id": f"mark-{n}", "file": f"mark-{n}.webp", "sha256": sha(f"s{n}"), "tone": "gold", "useOn": "dark"}
            for n in range(mf.MAX_SIGNATURES + 1)]
        data["selectedSignature"] = "mark-0"
        self.assertBlocked(data, "manifest_invalid_value", "signatures")

    def test_signature_id_duplicate(self):
        data = valid()
        data["signatures"][1]["id"] = "mark-gold"
        self.assertBlocked(data, "signature_id_duplicate", "signatures/1/id")

    def test_signature_file_duplicate_ignores_case(self):
        data = valid()
        data["signatures"][1]["file"] = "Mark-Gold.webp"
        self.assertBlocked(data, "signature_file_duplicate", "signatures/1/file")

    def test_signature_use_on(self):
        data = valid()
        data["signatures"][0]["useOn"] = "anything"
        self.assertBlocked(data, "manifest_invalid_value", "signatures/0/useOn")

    def test_selected_signature_must_exist(self):
        data = valid()
        data["selectedSignature"] = "mark-silver"
        self.assertBlocked(data, "selected_signature_unknown", "selectedSignature")

    def test_selected_signature_is_the_named_one(self):
        data = valid()
        data["selectedSignature"] = "mark-ink"
        m, _ = self.assertAccepted(data)
        self.assertEqual("mark-ink.webp", m.selected_signature.file)

    def test_effects_default_and_override(self):
        data = valid()
        data["holo"] = {"effects": {"foil": 0, "tilt": 18}}
        m, _ = self.assertAccepted(data)
        self.assertEqual({"foil": 0, "stars": 68, "tilt": 18}, m.effects)
        for holo in ({}, {"effects": {}}, {"effects": None}, None):
            data = valid()
            data["holo"] = holo
            self.assertEqual({"foil": 72, "stars": 68, "tilt": 12}, self.assertAccepted(data)[0].effects)

    def test_effect_ranges(self):
        for name, value in [("foil", 101), ("foil", -1), ("stars", 101), ("stars", -1), ("tilt", 19), ("tilt", -1)]:
            with self.subTest(name=name, value=value):
                data = valid()
                data["holo"] = {"effects": {name: value}}
                self.assertBlocked(data, "manifest_invalid_value", f"holo/effects/{name}")

    def test_unsupported_effect_is_an_unknown_key(self):
        data = valid()
        data["holo"] = {"effects": {"nebula": 50}}
        self.assertBlocked(data, "manifest_unknown_key", "holo/effects")

    def test_description_needs_approval(self):
        data = valid()
        data["collection"]["description"] = "Twelve generated test patterns."
        m, log = self.assertAccepted(data)
        self.assertEqual("Twelve generated test patterns.", m.description)
        issue = next(i for i in log.issues if i.code == "copy_needs_approval")
        self.assertEqual(("warn", "collection/description"), (issue.severity, issue.subject))

    def test_no_description_no_copy_notice(self):
        _, log = self.assertAccepted(valid())
        self.assertNotIn("copy_needs_approval", log.codes())

    def test_cover(self):
        for cover in ("absent", None):
            data = valid()
            if cover == "absent":
                del data["collection"]["coverArtworkId"]
            _, log = self.assertAccepted(data)
            issue = next(i for i in log.issues if i.code == "gallery_cover_not_chosen")
            self.assertEqual("warn", issue.severity)
        data = valid()
        data["collection"]["coverArtworkId"] = "sample-leo"
        m, log = self.assertAccepted(data)
        self.assertEqual("sample-leo", m.cover_artwork_id)
        self.assertNotIn("gallery_cover_not_chosen", log.codes())

    def test_cover_must_be_an_artwork(self):
        data = valid()
        data["collection"]["coverArtworkId"] = "sample-ophiuchus"
        self.assertBlocked(data, "cover_artwork_unknown", "collection/coverArtworkId")

    def test_gallery_order(self):
        for order in (3, 2.5, 0, -1):
            data = valid()
            data["collection"]["galleryOrder"] = order
            self.assertEqual(order, self.assertAccepted(data)[0].gallery_order)
        data["collection"]["galleryOrder"] = 10 ** 7
        self.assertBlocked(data, "manifest_invalid_value", "collection/galleryOrder")


class StatusRules(ManifestCase):
    APPROVALS = [name for name in mf.STATUS_FIELDS if name != "mintStatus"]

    def with_status(self, name, entry, data=None):
        data = data or valid()
        data["status"] = {name: entry}
        return data

    def test_missing_fields_default_to_unknown_and_all_six_are_present(self):
        data = valid()
        del data["status"]
        m, _ = self.assertAccepted(data)
        self.assertEqual(list(mf.STATUS_FIELDS), list(m.status))
        self.assertEqual({mf.Status("unknown", None)}, set(m.status.values()))
        for artwork in m.artworks:
            self.assertEqual(list(mf.STATUS_FIELDS), list(artwork.status))

    def test_null_status_field_is_unknown(self):
        m, _ = self.assertAccepted(self.with_status("releasePermission", None))
        self.assertEqual(mf.Status("unknown", None), m.status["releasePermission"])

    def test_fields_are_never_inferred_from_each_other(self):
        m, _ = self.assertAccepted(self.with_status("artworkApproval", {"state": "approved", "evidence": "record A-9"}))
        self.assertEqual(mf.Status("approved", "record A-9"), m.status["artworkApproval"])
        for name in mf.STATUS_FIELDS:
            if name != "artworkApproval":
                self.assertEqual(mf.Status("unknown", None), m.status[name], name)

    def test_approval_states(self):
        for name in self.APPROVALS:
            for state in ("unknown", "pending"):
                with self.subTest(name=name, state=state):
                    m, _ = self.assertAccepted(self.with_status(name, {"state": state}))
                    self.assertEqual(mf.Status(state, None), m.status[name])
            for state in ("reported_approved", "approved"):
                with self.subTest(name=name, state=state):
                    m, _ = self.assertAccepted(self.with_status(name, {"state": state, "evidence": "record R-2"}))
                    self.assertEqual(mf.Status(state, "record R-2"), m.status[name])

    def test_declined_blocks(self):
        # Rewritten for review-1 #6: "declined" used to load like "pending", and public files were
        # then prepared for something that had been declined.
        for name in self.APPROVALS:
            for entry in ({"state": "declined"}, {"state": "declined", "evidence": None},
                          {"state": "declined", "evidence": f"record D-1 {SECRET}"}):
                with self.subTest(name=name, entry=entry):
                    log = self.assertBlocked(self.with_status(name, entry), "status_declined", f"status/{name}")
                    self.assertEqual([f"status/{name}"], at(log, "status_declined"))
                    issue = next(i for i in log.issues if i.code == "status_declined")
                    self.assertEqual({}, issue.detail)
                    self.assertNotIn(SECRET, dumped(log))

    def test_every_declined_field_is_reported(self):
        data = valid()
        data["status"] = {name: {"state": "declined"} for name in self.APPROVALS}
        log = self.assertBlocked(data, "status_declined")
        self.assertEqual([f"status/{name}" for name in self.APPROVALS], at(log, "status_declined"))

    def test_declined_is_not_a_mint_state(self):
        log = self.assertBlocked(self.with_status("mintStatus", {"state": "declined", "evidence": "record M-1"}),
                                 "status_invalid_state", "status/mintStatus/state")
        self.assertNotIn("status_declined", log.codes())

    def test_invalid_states(self):
        for name in self.APPROVALS:
            for state in ("Approved", "yes", "minted", "not_minted", "ready", "released", ""):
                with self.subTest(name=name, state=state):
                    self.assertBlocked(self.with_status(name, {"state": state, "evidence": "record R-2"}),
                                       "status_invalid_state", f"status/{name}/state")
        for state in ("approved", "pending", "reported_approved", "declined", "Minted"):
            with self.subTest(name="mintStatus", state=state):
                self.assertBlocked(self.with_status("mintStatus", {"state": state, "evidence": "record M-1"}),
                                   "status_invalid_state", "status/mintStatus/state")

    def test_approval_without_evidence(self):
        for name in self.APPROVALS:
            for state in ("reported_approved", "approved"):
                for entry in ({"state": state}, {"state": state, "evidence": None}):
                    with self.subTest(name=name, entry=entry):
                        self.assertBlocked(self.with_status(name, entry), "status_without_evidence", f"status/{name}")

    def test_empty_evidence_is_not_evidence(self):
        log = self.assertBlocked(self.with_status("artworkApproval", {"state": "approved", "evidence": ""}),
                                 "status_without_evidence", "status/artworkApproval")
        self.assertIn("manifest_empty_string", log.codes())

    def test_mint_status_needs_evidence_unless_unknown(self):
        m, _ = self.assertAccepted(self.with_status("mintStatus", {"state": "unknown", "evidence": None}))
        self.assertEqual(mf.Status("unknown", None), m.status["mintStatus"])
        for state in ("not_minted", "minted"):
            with self.subTest(state=state):
                self.assertBlocked(self.with_status("mintStatus", {"state": state}), "status_without_evidence",
                                   "status/mintStatus")
                m, _ = self.assertAccepted(self.with_status("mintStatus", {"state": state, "evidence": "record M-1"}))
                self.assertEqual(mf.Status(state, "record M-1", None), m.status["mintStatus"])

    def test_asset_id_only_on_minted(self):
        entry = {"state": "minted", "evidence": "record M-1", "assetId": 3210987654}
        m, _ = self.assertAccepted(self.with_status("mintStatus", entry))
        self.assertEqual(3210987654, m.status["mintStatus"].asset_id)
        self.assertEqual(3210987654, m.artworks[0].status["mintStatus"].asset_id)

    def test_asset_id_refused_elsewhere(self):
        cases = [
            ("mintStatus", {"state": "unknown", "assetId": 5}),
            ("mintStatus", {"state": "not_minted", "evidence": "record M-1", "assetId": 5}),
            ("mintStatus", {"state": "unknown", "assetId": None}),
            ("mintStatus", {"state": "burned", "evidence": "record M-1", "assetId": 5}),
            ("artworkApproval", {"state": "approved", "evidence": "record A-1", "assetId": 5}),
            ("releasePermission", {"state": "pending", "assetId": 5}),
        ]
        for name, entry in cases:
            with self.subTest(name=name, entry=entry):
                self.assertBlocked(self.with_status(name, entry), "status_asset_id_not_allowed",
                                   f"status/{name}/assetId")

    def test_asset_id_must_be_a_positive_safe_integer(self):
        for value in (0, -1, 2**53, 1.0, True, "3210987654", None, [1]):
            with self.subTest(value=value):
                entry = {"state": "minted", "evidence": "record M-1", "assetId": value}
                self.assertBlocked(self.with_status("mintStatus", entry), "status_asset_id_invalid",
                                   "status/mintStatus/assetId")
        entry = {"state": "minted", "evidence": "record M-1", "assetId": 2**53 - 1}
        self.assertAccepted(self.with_status("mintStatus", entry))

    def test_asset_id_at_other_levels_is_an_unknown_key(self):
        for where, find in [("artworks/0", lambda d: d["artworks"][0]), ("status", lambda d: d["status"]),
                            ("manifest", lambda d: d)]:
            with self.subTest(where=where):
                data = valid()
                find(data)["assetId"] = 5
                self.assertBlocked(data, "manifest_unknown_key", where)

    def test_evidence_is_private_and_not_screened_as_public_text(self):
        entry = {"state": "approved", "evidence": "message of 2026-12-01 09:30, record A-1"}
        m, log = self.assertAccepted(self.with_status("artworkApproval", entry))
        self.assertNotIn("public_text_private_pattern", log.codes())
        self.assertNotIn("2026-12-01", dumped(log))
        self.assertEqual(entry["evidence"], m.status["artworkApproval"].evidence)

    def test_reference_not_verified_is_said_once(self):
        data = valid()
        data["status"] = {name: {"state": "approved", "evidence": "record"} for name in self.APPROVALS}
        data["artworks"][0]["status"] = {"mintStatus": {"state": "not_minted", "evidence": "record M-2"}}
        _, log = self.assertAccepted(data)
        self.assertEqual(1, log.codes().count("approval_reference_not_verified"))
        self.assertEqual("info", next(i.severity for i in log.issues if i.code == "approval_reference_not_verified"))


class Overrides(ManifestCase):
    def test_override_changes_one_field_of_one_artwork(self):
        data = valid()
        data["artworks"][3]["status"] = {"mintStatus": {"state": "minted", "evidence": "record M-7", "assetId": 77}}
        m, _ = self.assertAccepted(data)
        changed = m.artworks[3].status
        self.assertEqual(mf.Status("minted", "record M-7", 77), changed["mintStatus"])
        self.assertEqual(mf.Status("reported_approved", "record A-1"), changed["artworkApproval"])
        self.assertEqual(mf.Status("pending", None), changed["signatureSelection"])
        self.assertEqual(list(mf.STATUS_FIELDS), list(changed))
        # The collection and the other artworks keep theirs.
        self.assertEqual(mf.Status("unknown", None), m.status["mintStatus"])
        self.assertEqual(mf.Status("unknown", None), m.artworks[2].status["mintStatus"])
        self.assertIsNot(m.artworks[2].status, m.status)

    def test_override_can_lower_a_collection_status(self):
        data = valid()
        # Rewritten for review-1 #6: this used "declined", which now blocks (next test).
        data["artworks"][0]["status"] = {"artworkApproval": {"state": "pending", "evidence": None}}
        m, _ = self.assertAccepted(data)
        self.assertEqual("pending", m.artworks[0].status["artworkApproval"].state)
        self.assertEqual("reported_approved", m.artworks[1].status["artworkApproval"].state)

    def test_declined_in_an_override_blocks(self):
        for name in StatusRules.APPROVALS:
            with self.subTest(name=name):
                data = valid()
                data["status"] = {field: {"state": "approved", "evidence": "record"} for field in StatusRules.APPROVALS}
                data["artworks"][4]["status"] = {name: {"state": "declined", "evidence": None}}
                log = self.assertBlocked(data, "status_declined", f"artworks/4/status/{name}")
                self.assertEqual([f"artworks/4/status/{name}"], at(log, "status_declined"))

    def test_override_follows_the_same_rules(self):
        cases = [
            ({"mintStatus": {"state": "minted"}}, "status_without_evidence", "artworks/0/status/mintStatus"),
            ({"releasePermission": {"state": "approved"}}, "status_without_evidence",
             "artworks/0/status/releasePermission"),
            ({"mintStatus": {"state": "sold"}}, "status_invalid_state", "artworks/0/status/mintStatus/state"),
            ({"mintStatus": {"state": "unknown", "assetId": 9}}, "status_asset_id_not_allowed",
             "artworks/0/status/mintStatus/assetId"),
            ({"artworkApproval": {"state": "pending", "assetId": 9}}, "status_asset_id_not_allowed",
             "artworks/0/status/artworkApproval/assetId"),
            ({"editionSize": {"state": "unknown"}}, "manifest_unknown_key", "artworks/0/status"),
        ]
        for override, code, where in cases:
            with self.subTest(override=override):
                data = valid()
                data["artworks"][0]["status"] = override
                self.assertBlocked(data, code, where)


class ZodiacRules(ManifestCase):
    def test_eleven_artworks(self):
        data = valid()
        del data["artworks"][11]
        log = self.assertBlocked(data, "artwork_count_invalid", "artworks")
        issue = next(i for i in log.issues if i.code == "sign_missing")
        self.assertEqual({"sign": "pisces"}, issue.detail)

    def test_thirteen_artworks(self):
        data = valid()
        extra = copy.deepcopy(data["artworks"][0])
        extra.update(id="sample-extra", master={"sha256": sha("extra")}, priorDerivatives=[])
        data["artworks"].append(extra)
        log = self.assertBlocked(data, "artwork_count_invalid", "artworks")
        self.assertIn("artworks/12/sign", at(log, "sign_duplicate"))

    def test_invalid_sign(self):
        for sign in ("Aries", "ARIES", "ophiuchus", "aries ", "", 1, ["aries"], "1990-04-17", "april"):
            with self.subTest(sign=sign):
                data = valid()
                data["artworks"][0]["sign"] = sign
                log = self.assertBlocked(data, "sign_invalid", "artworks/0/sign")
                self.assertIn("sign_missing", log.codes())
                self.assertNotIn("1990", dumped(log))

    def test_duplicate_sign(self):
        data = valid()
        data["artworks"][5]["sign"] = "aries"
        log = self.assertBlocked(data, "sign_duplicate", "artworks/5/sign")
        self.assertEqual([{"sign": "virgo"}], [i.detail for i in log.issues if i.code == "sign_missing"])

    def test_sign_is_never_derived_from_anything_else(self):
        # An id and title that name a sign do not supply one.
        data = valid()
        del data["artworks"][0]["sign"]
        log = self.assertBlocked(data, "manifest_missing_field", "artworks/0/sign")
        self.assertIn({"sign": "aries"}, [i.detail for i in log.issues if i.code == "sign_missing"])

    def test_artwork_order_is_kept(self):
        data = valid()
        data["artworks"].reverse()
        m, _ = self.assertAccepted(data)
        self.assertEqual(list(reversed(mf.SIGNS)), [artwork.sign for artwork in m.artworks])

    def test_open_collection(self):
        for count in (1, 2, 5):
            with self.subTest(count=count):
                m, _ = self.assertAccepted(open_manifest(count))
                self.assertEqual("open", m.kind)
                self.assertEqual([None] * count, [artwork.sign for artwork in m.artworks])

    def test_open_collection_must_not_carry_signs(self):
        for sign in ("aries", None, "anything"):
            with self.subTest(sign=sign):
                data = open_manifest()
                data["artworks"][1]["sign"] = sign
                self.assertBlocked(data, "sign_not_allowed", "artworks/1/sign")

    def test_open_collection_size(self):
        data = open_manifest()
        data["artworks"] = []
        self.assertBlocked(data, "artwork_count_invalid", "artworks")
        data = open_manifest(1)
        template = data["artworks"][0]
        data["artworks"] = [dict(template, id=f"sample-{n}", master={"sha256": sha(f"m{n}")}, priorDerivatives=[])
                            for n in range(mf.MAX_ARTWORKS + 1)]
        self.assertBlocked(data, "artwork_count_invalid", "artworks")
        data["artworks"].pop()
        self.assertEqual(mf.MAX_ARTWORKS, len(self.assertAccepted(data)[0].artworks))

    def test_artwork_id_duplicate(self):
        data = valid()
        data["artworks"][4]["id"] = "sample-aries"
        self.assertBlocked(data, "artwork_id_duplicate", "artworks/4/id")

    def test_master_hash_duplicate(self):
        data = valid()
        data["artworks"][4]["master"]["sha256"] = sha("master-aries")
        self.assertBlocked(data, "master_hash_duplicate", "artworks/4/master/sha256")

    def test_master_bytes(self):
        for value in (0, -5, 2**53):
            with self.subTest(value=value):
                data = valid()
                data["artworks"][0]["master"]["bytes"] = value
                self.assertBlocked(data, "manifest_invalid_value", "artworks/0/master/bytes")


class TitleAndLabel(ManifestCase):
    ASTRAL = "\U0001F315"            # one character, two UTF-16 units

    def with_title(self, title, label="absent"):
        data = valid()
        data["artworks"][0]["title"] = title
        if label != "absent":
            data["artworks"][0]["cardLabel"] = label
        return data

    def test_utf16_units(self):
        self.assertEqual(5, mf.utf16_units("abcde"))
        self.assertEqual(2, mf.utf16_units(self.ASTRAL))
        self.assertEqual(1, mf.utf16_units("\u00e9"))

    def test_title_of_48_units_needs_no_label(self):
        m, log = self.assertAccepted(self.with_title("T" * 48))
        self.assertEqual("T" * 48, m.artworks[0].card_text())
        self.assertNotIn("card_label_needs_approval", log.codes())

    def test_title_of_49_units_without_label_is_blocked(self):
        for label in ("absent", None):
            with self.subTest(label=label):
                self.assertBlocked(self.with_title("T" * 49, label), "title_exceeds_renderer_limit", "artworks/0/title")

    def test_long_title_with_label_is_kept_whole(self):
        title = "The Very Long Title Of A Generated Test Pattern With Many Words"
        m, log = self.assertAccepted(self.with_title(title, "Long Title"))
        self.assertEqual(title, m.artworks[0].title)
        self.assertEqual("Long Title", m.artworks[0].card_label)
        self.assertEqual("Long Title", m.artworks[0].card_text())
        issue = next(i for i in log.issues if i.code == "card_label_needs_approval")
        self.assertEqual(("warn", "artworks/0/cardLabel"), (issue.severity, issue.subject))

    def test_astral_characters_count_as_two_units(self):
        fits = self.ASTRAL * 24                   # 24 characters, 48 units
        over = self.ASTRAL * 24 + "a"             # 25 characters, 49 units
        self.assertEqual(25, len(over))
        self.assertAccepted(self.with_title(fits))
        self.assertBlocked(self.with_title(over), "title_exceeds_renderer_limit", "artworks/0/title")
        self.assertAccepted(self.with_title(over, "Short"))

    def test_label_counts_in_units_too(self):
        self.assertAccepted(self.with_title("Sample", self.ASTRAL * 24))
        log = self.assertBlocked(self.with_title("Sample", self.ASTRAL * 24 + "a"),
                                 "card_label_exceeds_renderer_limit", "artworks/0/cardLabel")
        self.assertNotIn("title_exceeds_renderer_limit", log.codes())

    def test_an_overlong_label_does_not_rescue_a_long_title(self):
        title, label = "t" * 30 + " " + "t" * 29, "l" * 24 + " " + "l" * 24
        self.assertEqual((60, 49), (len(title), len(label)))
        log = self.assertBlocked(self.with_title(title, label), "title_exceeds_renderer_limit",
                                 "artworks/0/title")
        self.assertIn("card_label_exceeds_renderer_limit", log.codes())

    def test_empty_label(self):
        self.assertBlocked(self.with_title("Sample", ""), "manifest_empty_string", "artworks/0/cardLabel")

    def test_label_on_a_short_title_still_needs_approval(self):
        m, log = self.assertAccepted(self.with_title("Sample", "Smp"))
        self.assertIn("card_label_needs_approval", log.codes())
        self.assertEqual("Smp", m.artworks[0].card_text())

    def test_no_label_no_notice(self):
        _, log = self.assertAccepted(valid())
        self.assertNotIn("card_label_needs_approval", log.codes())


class FacesAndGlow(ManifestCase):
    POINT = {"x": 0.5, "y": 0.25, "color": "#aabbcc", "radius": 0.1}

    def with_glow(self, points, review, faces=1):
        data = valid()
        data["artworks"][0]["faces"] = faces
        data["artworks"][0]["glow"] = {"points": points, "review": review}
        return data

    def approved(self, faces_reviewed=1):
        return {"state": "approved", "evidence": "record G-1", "facesReviewed": faces_reviewed}

    def test_faces_range(self):
        for faces in (0, 5, -1):
            with self.subTest(faces=faces):
                data = valid()
                data["artworks"][0]["faces"] = faces
                self.assertBlocked(data, "manifest_invalid_value", "artworks/0/faces")

    def test_faces_default(self):
        data = valid()
        data["artworks"][0]["faces"] = None
        self.assertEqual(1, self.assertAccepted(data)[0].artworks[0].faces)

    def test_faces_not_declared_is_said_once_with_a_count(self):
        data = valid()
        _, log = self.assertAccepted(data)
        self.assertNotIn("faces_not_declared", log.codes())
        data["artworks"][0]["faces"] = None
        del data["artworks"][2]["faces"]
        del data["artworks"][7]["faces"]
        m, log = self.assertAccepted(data)
        self.assertEqual([1, 1, 1], [m.artworks[index].faces for index in (0, 2, 7)])
        issues = [issue for issue in log.issues if issue.code == "faces_not_declared"]
        self.assertEqual([("warn", "artworks", {"count": 3})],
                         [(issue.severity, issue.subject, issue.detail) for issue in issues])
        self.assertNotIn("multi_face_review_required", log.codes())

    def test_faces_not_declared_counts_every_artwork(self):
        data = valid()
        for artwork in data["artworks"]:
            del artwork["faces"]
        _, log = self.assertAccepted(data)
        issues = [issue for issue in log.issues if issue.code == "faces_not_declared"]
        self.assertEqual([{"count": 12}], [issue.detail for issue in issues])

    def test_a_declared_face_count_is_not_a_missing_one(self):
        data = valid()
        data["artworks"][0]["faces"] = 2
        _, log = self.assertAccepted(data)
        self.assertNotIn("faces_not_declared", log.codes())
        data["artworks"][0]["faces"] = 0            # wrong, and reported as wrong: not as missing
        log = self.assertBlocked(data, "manifest_invalid_value", "artworks/0/faces")
        self.assertNotIn("faces_not_declared", log.codes())

    def test_multi_face_needs_review(self):
        for faces in (2, 3, 4):
            with self.subTest(faces=faces):
                m, log = self.assertAccepted(self.with_glow([], None, faces))
                self.assertEqual(faces, m.artworks[0].faces)
                issue = next(i for i in log.issues if i.code == "multi_face_review_required")
                self.assertEqual(("warn", "artworks/0/faces"), (issue.severity, issue.subject))

    def test_single_face_needs_no_review(self):
        _, log = self.assertAccepted(valid())
        self.assertNotIn("multi_face_review_required", log.codes())

    def test_multi_face_warning_stays_until_every_face_is_reviewed(self):
        not_enough = [
            {"state": "pending", "evidence": None, "facesReviewed": 2},
            {"state": "reported_approved", "evidence": "record G-1", "facesReviewed": 2},
            {"state": "declined", "evidence": None, "facesReviewed": 2},
            self.approved(1),
            {"state": "approved", "evidence": "record G-1"},
        ]
        for review in not_enough:
            with self.subTest(review=review):
                _, log = self.assertAccepted(self.with_glow([], review, 2))
                self.assertIn("multi_face_review_required", log.codes())
        m, log = self.assertAccepted(self.with_glow([], self.approved(2), 2))
        self.assertNotIn("multi_face_review_required", log.codes())
        self.assertEqual(self.approved(2), m.artworks[0].glow_review)

    def test_points_without_review(self):
        refused = [None, {"state": "pending", "evidence": None, "facesReviewed": 1},
                   {"state": "reported_approved", "evidence": "record G-1", "facesReviewed": 1},
                   {"state": "declined", "evidence": "record G-1", "facesReviewed": 1},
                   {"state": "approved", "evidence": "record G-1"},
                   {"state": "approved", "evidence": "record G-1", "facesReviewed": 2}]
        for review in refused:
            with self.subTest(review=review):
                self.assertBlocked(self.with_glow([dict(self.POINT)], review), "glow_points_without_review",
                                   "artworks/0/glow/points")

    def test_points_with_approved_review_but_no_evidence(self):
        review = {"state": "approved", "evidence": None, "facesReviewed": 1}
        log = self.assertBlocked(self.with_glow([dict(self.POINT)], review), "glow_points_without_review",
                                 "artworks/0/glow/points")
        self.assertIn("artworks/0/glow/review", at(log, "status_without_evidence"))

    def test_multi_face_points_need_every_face_reviewed(self):
        self.assertBlocked(self.with_glow([dict(self.POINT)], self.approved(1), faces=2),
                           "glow_points_without_review", "artworks/0/glow/points")
        self.assertBlocked(self.with_glow([dict(self.POINT)], self.approved(3), faces=2),
                           "glow_points_without_review", "artworks/0/glow/points")
        m, log = self.assertAccepted(self.with_glow([dict(self.POINT)], self.approved(2), faces=2))
        self.assertEqual((self.POINT,), m.artworks[0].glow_points)
        self.assertNotIn("multi_face_review_required", log.codes())

    def test_reviewed_points_are_kept(self):
        points = [dict(self.POINT), {"x": 0, "y": 1, "color": "#000000", "radius": 0.005},
                  {"x": 1, "y": 0, "color": "#ffffff", "radius": 0.25}]
        m, _ = self.assertAccepted(self.with_glow(points, self.approved()))
        self.assertEqual(tuple(points), m.artworks[0].glow_points)

    def test_review_state_and_faces_reviewed_are_checked(self):
        self.assertBlocked(self.with_glow([], {"state": "fine"}), "status_invalid_state",
                           "artworks/0/glow/review/state")
        self.assertBlocked(self.with_glow([], {"evidence": "record G-1"}), "manifest_missing_field",
                           "artworks/0/glow/review/state")
        for value in (0, 5):
            self.assertBlocked(self.with_glow([], {"state": "pending", "facesReviewed": value}),
                               "manifest_invalid_value", "artworks/0/glow/review/facesReviewed")
        self.assertBlocked(self.with_glow([], {"state": "reported_approved"}), "status_without_evidence",
                           "artworks/0/glow/review")

    def test_too_many_points(self):
        self.assertAccepted(self.with_glow([dict(self.POINT)] * 32, self.approved()))
        self.assertBlocked(self.with_glow([dict(self.POINT)] * 33, self.approved()), "glow_too_many_points",
                           "artworks/0/glow/points")

    def test_invalid_points(self):
        out_of_range = "glow_point_invalid"
        wrong_type = "manifest_wrong_type"
        cases = [("x", -0.01, out_of_range), ("x", 1.01, out_of_range), ("x", "0.5", wrong_type),
                 ("x", True, wrong_type), ("y", -1, out_of_range), ("y", 2, out_of_range),
                 ("y", None, "manifest_missing_field"), ("radius", 0.004, out_of_range),
                 ("radius", 0.26, out_of_range), ("radius", 0, out_of_range), ("radius", "0.1", wrong_type),
                 ("color", "#abc", out_of_range), ("color", "aabbcc", out_of_range),
                 ("color", "#AABBCC", out_of_range), ("color", "#gggggg", out_of_range),
                 ("color", "#aabbcc\n", out_of_range), ("color", "red", out_of_range), ("color", 5, out_of_range),
                 ("color", "#aabbccdd", out_of_range)]
        for key, value, code in cases:
            with self.subTest(key=key, value=value):
                point = dict(self.POINT)
                point[key] = value
                self.assertBlocked(self.with_glow([point], self.approved()), code, f"artworks/0/glow/points/0/{key}")

    def test_point_must_be_complete_and_an_object(self):
        point = dict(self.POINT)
        del point["radius"]
        self.assertBlocked(self.with_glow([point], self.approved()), "manifest_missing_field",
                           "artworks/0/glow/points/0/radius")
        self.assertBlocked(self.with_glow([[0.5, 0.5]], self.approved()), "manifest_wrong_type",
                           "artworks/0/glow/points/0")

    def test_no_glow_section(self):
        for glow in (None, {}, {"points": None, "review": None}, {"points": []}):
            with self.subTest(glow=glow):
                data = valid()
                data["artworks"][0]["glow"] = glow
                m, _ = self.assertAccepted(data)
                self.assertEqual((), m.artworks[0].glow_points)


class PriorDerivatives(ManifestCase):
    def test_width_must_be_a_listed_width(self):
        data = valid()
        data["artworks"][0]["priorDerivatives"][0]["width"] = 720
        self.assertBlocked(data, "prior_derivative_width_unknown", "artworks/0/priorDerivatives/0/width")

    def test_width_unique_per_artwork(self):
        data = valid()
        data["artworks"][0]["priorDerivatives"][1]["width"] = 480
        self.assertBlocked(data, "prior_derivative_width_duplicate", "artworks/0/priorDerivatives/1/width")

    def test_same_width_on_different_artworks_is_fine(self):
        m, _ = self.assertAccepted(valid())
        self.assertEqual([480, 960], [prior.width for prior in m.artworks[1].prior_derivatives])

    def test_width_range_and_type(self):
        for value, code in ((8, "manifest_invalid_value"), (9000, "manifest_invalid_value"),
                            ("480", "manifest_wrong_type"), (480.0, "manifest_wrong_type")):
            with self.subTest(value=value):
                data = valid()
                data["artworks"][0]["priorDerivatives"][0]["width"] = value
                self.assertBlocked(data, code, "artworks/0/priorDerivatives/0/width")

    def test_file_named_twice(self):
        data = valid()
        data["artworks"][3]["priorDerivatives"][0]["file"] = "SAMPLE-aries-480.webp"
        self.assertBlocked(data, "prior_derivative_file_duplicate", "artworks/3/priorDerivatives/0/file")

    def test_hash_listed_twice(self):
        data = valid()
        data["artworks"][3]["priorDerivatives"][0]["sha256"] = sha("d480-aries")
        self.assertBlocked(data, "prior_derivative_hash_duplicate", "artworks/3/priorDerivatives/0/sha256")

    def test_bytes(self):
        for value in (0, -1):
            data = valid()
            data["artworks"][0]["priorDerivatives"][0]["bytes"] = value
            self.assertBlocked(data, "manifest_invalid_value", "artworks/0/priorDerivatives/0/bytes")

    def test_more_entries_than_widths_can_exist(self):
        data = valid()
        data["artworks"][0]["priorDerivatives"] = [
            {"width": 480, "file": f"extra-{n}.webp", "sha256": sha(f"extra-{n}"), "bytes": 5} for n in range(9)]
        self.assertBlocked(data, "manifest_invalid_value", "artworks/0/priorDerivatives")


class PublicText(ManifestCase):
    FIELDS = [
        ("collection/name", lambda d, v: d["collection"].update(name=v)),
        ("collection/series", lambda d, v: d["collection"].update(series=v)),
        ("collection/version", lambda d, v: d["collection"].update(version=v)),
        ("collection/description", lambda d, v: d["collection"].update(description=v)),
        ("collection/artist/name", lambda d, v: d["collection"]["artist"].update(name=v)),
        ("artworks/6/title", lambda d, v: d["artworks"][6].update(title=v)),
        ("artworks/6/cardLabel", lambda d, v: d["artworks"][6].update(cardLabel=v)),
        ("artworks/6/alt", lambda d, v: d["artworks"][6].update(alt=v)),
        ("artworks/6/approvedVersion", lambda d, v: d["artworks"][6].update(approvedVersion=v)),
    ]
    PRIVATE = [
        ("iso_date", "Made for 1990-04-17"),
        ("email", "ask someone@example.org"),
        ("url", "see https://example.org/x"),
        ("private_word", "for her birthday"),
        ("clock_time", "at 07:45"),
        ("coordinates", "42.3314, -83.0458"),
        ("long_number", "call 3135550199"),
        ("algorand_address", "A" * 58),
        ("algorand_address", "a" * 58),
        ("hex_key", "a1b2c3d4e5f60718" * 4),
        ("month_date", "Made on 17 April 1990"),
        ("month_date", "April 17, 1990"),
        ("clock_time", "at 7.45pm"),
        ("phone", "call 555-123-4567"),
        ("phone", "+44 20 7946 0958"),
        ("coordinates", "lat 40.7128 lon -74.0060"),
        ("file_path", "/home/jane/Desktop/final-FINAL.png"),
        ("file_path", "C:\\Users\\Jane\\final.png"),
        ("street_address", "For Jane Q Customer of 12 Elm Street"),
    ]

    def test_private_patterns_block_every_public_field(self):
        for where, setter in self.FIELDS:
            for pattern, text in self.PRIVATE:
                with self.subTest(where=where, pattern=pattern):
                    data = valid()
                    setter(data, text)
                    log = self.assertBlocked(data, "public_text_private_pattern", where)
                    issue = next(i for i in log.issues if i.code == "public_text_private_pattern"
                                 and i.subject == where)
                    self.assertEqual({"pattern": pattern}, issue.detail)
                    self.assertNotIn(text, dumped(log))

    def test_issue_never_carries_the_text(self):
        data = valid()
        data["artworks"][0]["alt"] = f"{SECRET} was born on 1990-04-17 at 07:45, wallet {'B' * 58}"
        log = self.assertBlocked(data, "public_text_private_pattern", "artworks/0/alt")
        self.assertEqual({"algorand_address", "iso_date", "clock_time", "private_word"},
                         {i.detail["pattern"] for i in log.issues if i.code == "public_text_private_pattern"})
        text = dumped(log)
        for fragment in (SECRET, "1990", "07:45", "BBBB", "born"):
            self.assertNotIn(fragment, text)

    # Realistic public texts and ids for a twelve-sign collection (invented, not a real collection's).
    REAL_ALTS = (
        "A horned stone sentinel with amber eyes, a grey cloak and a brass dial against a stormy sky.",
        "A broad-shouldered sentinel with amber eyes, leaf-pattern armor, blossoms in braided hair and a silver locket in a meadow.",
        "Two amber-eyed stone sentinels facing opposite directions, wearing white and grey cloaks and feather ornaments.",
        "An amber-eyed sentinel in ridged armor with seaweed, a jade clasp and a small lamp beside a calm harbour.",
        "A bright-maned sentinel with a tall crown, crimson cloak, sun medallion and dark locket beneath a full moon.",
        "An amber-eyed sentinel with spectacles, a brown cloak, barley motifs, a copper locket and a drawn clockwork flower.",
        "A sentinel with black hair and a starry cloak beneath a level beam, with pale stones on the brow and clasp.",
        "A hooded sentinel beneath a curved thorn, wearing a square pale stone and a separate round chest glass.",
        "A grey-feathered archer sentinel with bow, quiver, white cloak and brass locket before distant hills.",
        "A curl-horned sentinel with brown cloak, slate shoulder plates, patterned brass armor and a pale stone before hill towers.",
        "A white-haired sentinel pouring a bright stream from a brass jar, with grey fabric and a dark stone.",
        "An amber-eyed sentinel surrounded by two facing eels, thin fins, beads, flowing ribbons and a pale teardrop.",
    )
    REAL_TITLES = ("The Lamplighter", "The Gardener", "The Courier", "The Harbourer", "The Bright Crown", "The Tinkerer",
                   "The Balancer", "The Diver", "The Rambler", "The Mason", "The Stargazer", "The Drifter")

    def test_realistic_collection_texts_and_ids_pass(self):
        data = valid()
        data["collection"].update(
            id="sample-zodiac-prints", name="Sample Zodiac Prints", series="Sample Sentinels", version="V31",
            artist={"id": "sam", "name": "SAM"},
            description="The Sample Sentinels series by SAM: one artwork for each sign of the zodiac.")
        data["derivatives"]["widths"] = [480, 720, 960, 1600]
        data["signatures"] = [
            {"id": "sam-mark-gold", "file": "sam-mark-gold.webp", "sha256": sha("sig-gold"), "tone": "gold",
             "useOn": "dark", "vectorFile": "sam-mark-gold.svg", "vectorSha256": sha("sig-gold-svg")},
            {"id": "sam-mark-ink", "file": "sam-mark-ink.webp", "sha256": sha("sig-ink"), "tone": "ink",
             "useOn": "light"}]
        data["selectedSignature"] = "sam-mark-gold"
        for number, (artwork, sign) in enumerate(zip(data["artworks"], mf.SIGNS)):
            artwork.update(
                id=f"sam-v1-{sign}", title=self.REAL_TITLES[number], alt=self.REAL_ALTS[number],
                approvedVersion="Proof 06 Revised" if number == 5 else f"Test {number + 1:02d}",
                priorDerivatives=[{"width": width, "file": f"sam-v1-{sign}-{width}.webp",
                                   "sha256": sha(f"d{width}-{sign}"), "bytes": 1000 + width}
                                  for width in (480, 720, 960, 1600)])
        m, log = self.assertAccepted(data)
        self.assertEqual("sam-v1-aries", m.artworks[0].id)
        self.assertNotIn("public_text_private_pattern", log.codes())

    def test_sentences_that_only_look_private_pass(self):
        for text in ("two fish", "Proof 06 Revised", "V31", "a bronze compass against a volcanic sky", "12 artworks",
                     "the 1600 pixel image", "May the road rise", "March of the Reapers", "a 4096 by 4096 picture",
                     "5 of 12"):
            for where, setter in self.FIELDS:
                with self.subTest(text=text, where=where):
                    data = valid()
                    setter(data, text)
                    self.assertAccepted(data)

    def test_ordinary_art_text_passes(self):
        data = valid()
        data["collection"].update(name="Zodiac Prints", series="Zodiac Sentinels", version="V31",
                                  description="Twelve sentinels, one for each sign, painted in oil and gold.")
        data["artworks"][0].update(
            title="The Bright Crown", approvedVersion="Proof 06 Revised",
            alt="A horned sentinel with amber eyes, a grey cloak and a brass dial against a stormy sky.")
        self.assertAccepted(data)

    def test_symbolism_notice(self):
        data = valid()
        data["artworks"][0]["symbolism"] = {"documentSha256": sha("guide"), "page": 3}
        del data["artworks"][1]["symbolism"]
        m, log = self.assertAccepted(data)
        self.assertEqual(mf.Symbolism(sha("guide"), 3), m.artworks[0].symbolism)
        self.assertIsNone(m.artworks[1].symbolism)
        subjects = at(log, "symbolism_not_supplied")
        self.assertNotIn("artworks/0/symbolism", subjects)
        self.assertIn("artworks/1/symbolism", subjects)
        self.assertEqual(11, len(subjects))
        self.assertEqual("info", next(i.severity for i in log.issues if i.code == "symbolism_not_supplied"))


class PublicIdsAndFileNames(ManifestCase):
    """Ids and file names become URLs and file names in the public folder, so the loader holds them
    to the same screens as public text: `inspect` then blocks where `prepare` would have failed late."""
    PLACES = [
        ("collection/id", lambda d, v: d["collection"].update(id=v), ""),
        ("collection/artist/id", lambda d, v: d["collection"]["artist"].update(id=v), ""),
        ("artworks/3/id", lambda d, v: d["artworks"][3].update(id=v), ""),
        ("signatures/1/id", lambda d, v: d["signatures"][1].update(id=v), ""),
        ("signatures/0/file", lambda d, v: d["signatures"][0].update(file=v), ".webp"),
        ("signatures/1/file", lambda d, v: d["signatures"][1].update(file=v), ".png"),
        ("signatures/0/vectorFile", lambda d, v: d["signatures"][0].update(vectorFile=v), ".svg"),
        ("artworks/2/priorDerivatives/1/file", lambda d, v: d["artworks"][2]["priorDerivatives"][1].update(file=v),
         ".webp"),
    ]
    PRIVATE = [
        ("long_number", "print-123456789"),
        ("iso_date", "drop-2026-12-28"),
        ("slash_date", "drop-28-12-2026"),
        ("month_date", "born-17-apr-1990"),
        ("phone", "tel-555-123-4567"),
        ("private_word", "my-wallet"),
        ("private_word", "dob"),
        ("hex_key", "a1b2c3d4e5f60718" * 4),
        ("algorand_address", "a" * 58),
    ]

    def test_private_patterns_block_every_id_and_file_name(self):
        for where, setter, extension in self.PLACES:
            for pattern, text in self.PRIVATE:
                with self.subTest(where=where, pattern=pattern):
                    data = valid()
                    setter(data, text + extension)
                    log = self.assertBlocked(data, "public_text_private_pattern", where)
                    details = [i.detail for i in log.issues
                               if i.code == "public_text_private_pattern" and i.subject == where]
                    self.assertEqual([{"pattern": pattern}], details)
                    self.assertNotIn(text, dumped(log))
                    self.assertNotIn("manifest_invalid_id", log.codes())
                    self.assertNotIn("manifest_unsafe_file_name", log.codes())

    def test_references_to_ids_are_screened_too(self):
        data = valid()
        data["selectedSignature"] = "my-wallet"
        self.assertBlocked(data, "public_text_private_pattern", "selectedSignature")
        data = valid()
        data["collection"]["coverArtworkId"] = "drop-2026-12-28"
        self.assertBlocked(data, "public_text_private_pattern", "collection/coverArtworkId")

    def test_ordinary_ids_and_file_names_pass(self):
        ids = ("sam-v1-aries", "sample-zodiac-prints", "sam-mark-gold", "sam", "v31", "sample-01", "print-12345678",
               "a-1600", "x9")
        for where, setter, extension in self.PLACES:
            for value in ids + ("sam-v1-aries-1600", "sam-v1-aries-480"):
                with self.subTest(where=where, value=value):
                    data = valid()
                    data["derivatives"]["widths"] = [480, 720, 960, 1600]
                    setter(data, value + extension)
                    self.assertAccepted(data)

    def test_a_width_joined_to_an_id_can_make_a_pattern(self):
        # "set-12-25" is clean; "set-12-25-1600.webp", the file the id and the width make, reads as a date.
        data = valid()
        data["artworks"][3]["id"] = "set-12-25"
        self.assertAccepted(data)                       # widths 480 and 960 make no date
        data["derivatives"]["widths"] = [480, 960, 1600]
        log = self.assertBlocked(data, "public_text_private_pattern", "artworks/3/id")
        issues = [i for i in log.issues if i.code == "public_text_private_pattern"]
        self.assertEqual([("artworks/3/id", {"pattern": "slash_date", "joined_with": "collection_id_and_width"})],
                         [(i.subject, i.detail) for i in issues])
        self.assertNotIn("set-12-25", dumped(log))

    def test_a_collection_id_joined_to_an_artwork_id_can_make_a_pattern(self):
        data = valid()
        data["collection"]["id"] = "drop-1990"
        self.assertAccepted(data)
        data["artworks"][5]["id"] = "04-17-set"
        log = self.assertBlocked(data, "public_text_private_pattern", "artworks/5/id")
        issues = [i for i in log.issues if i.code == "public_text_private_pattern"]
        self.assertEqual([("artworks/5/id", {"pattern": "iso_date", "joined_with": "collection_id_and_width"})],
                         [(i.subject, i.detail) for i in issues])

    def test_an_artist_id_joined_to_a_signature_file_can_make_a_pattern(self):
        data = valid()
        data["collection"]["artist"]["id"] = "studio-1990"
        self.assertAccepted(data)
        data["signatures"][1]["file"] = "04-17.webp"
        log = self.assertBlocked(data, "public_text_private_pattern", "signatures/1/file")
        issues = [i for i in log.issues if i.code == "public_text_private_pattern"]
        self.assertEqual([("signatures/1/file", {"pattern": "iso_date", "joined_with": "artist_id"})],
                         [(i.subject, i.detail) for i in issues])

    def test_malformed_ids_are_still_refused_as_malformed(self):
        data = valid()
        data["artworks"][3]["id"] = "Drop 2026-12-28"
        log = self.assertBlocked(data, "manifest_invalid_id", "artworks/3/id")
        self.assertNotIn("public_text_private_pattern", log.codes())


class Amendments(ManifestCase):
    """Spec section 10: symbolism as a document reference, reference images, and the card text limit
    on the collection name and artist name."""

    def test_symbolism_is_a_reference_and_never_text(self):
        data = valid()
        data["artworks"][0]["symbolism"] = "The compass stands for direction. " + SECRET
        log = self.assertBlocked(data, "manifest_wrong_type", "artworks/0/symbolism")
        self.assertNotIn(SECRET, dumped(log))

    def test_symbolism_reference_is_strict(self):
        good = {"documentSha256": sha("guide"), "page": 3}
        cases = [
            ("manifest_missing_field", "artworks/0/symbolism/page", {"documentSha256": sha("guide")}),
            ("manifest_missing_field", "artworks/0/symbolism/documentSha256", {"page": 3}),
            ("manifest_invalid_hash", "artworks/0/symbolism/documentSha256", dict(good, documentSha256="AB" * 32)),
            ("manifest_invalid_value", "artworks/0/symbolism/page", dict(good, page=0)),
            ("manifest_invalid_value", "artworks/0/symbolism/page", dict(good, page=mf.MAX_PAGE + 1)),
            ("manifest_wrong_type", "artworks/0/symbolism/page", dict(good, page=3.0)),
            ("manifest_wrong_type", "artworks/0/symbolism/page", dict(good, page=True)),
            ("manifest_unknown_key", "artworks/0/symbolism", dict(good, text="x")),
        ]
        for code, where, value in cases:
            with self.subTest(code=code, where=where):
                data = valid()
                data["artworks"][0]["symbolism"] = value
                self.assertBlocked(data, code, where)

    def test_source_references_are_carried(self):
        data = valid()
        data["sourceReferences"] = [{"sha256": sha("overview"), "role": "overview"},
                                    {"sha256": sha("ref"), "role": "reference"}]
        m, _ = self.assertAccepted(data)
        self.assertEqual((mf.SourceReference(sha("overview"), "overview"), mf.SourceReference(sha("ref"), "reference")),
                         m.source_references)

    def test_source_references_default_to_none_listed(self):
        for change in (lambda d: None, lambda d: d.update(sourceReferences=None), lambda d: d.update(sourceReferences=[])):
            data = valid()
            change(data)
            m, _ = self.assertAccepted(data)
            self.assertEqual((), m.source_references)

    def test_source_references_are_strict(self):
        entry = {"sha256": sha("overview"), "role": "overview"}
        cases = [
            ("manifest_wrong_type", "sourceReferences", {"a": 1}),
            ("manifest_wrong_type", "sourceReferences/0", ["x"]),
            ("manifest_invalid_value", "sourceReferences/0/role", [dict(entry, role="master")]),
            ("manifest_invalid_hash", "sourceReferences/0/sha256", [dict(entry, sha256="xyz")]),
            ("manifest_missing_field", "sourceReferences/0/role", [{"sha256": sha("overview")}]),
            ("manifest_unknown_key", "sourceReferences/0", [dict(entry, file="overview.png")]),
            ("source_reference_duplicate", "sourceReferences/1/sha256", [entry, dict(entry, role="reference")]),
            ("source_reference_is_master", "sourceReferences/0/sha256", [dict(entry, sha256=sha("master-leo"))]),
            ("manifest_invalid_value", "sourceReferences",
             [{"sha256": sha(f"r{n}"), "role": "reference"} for n in range(mf.MAX_REFERENCES + 1)]),
        ]
        for code, where, value in cases:
            with self.subTest(code=code, where=where):
                data = valid()
                data["sourceReferences"] = value
                self.assertBlocked(data, code, where)

    def test_collection_and_artist_names_must_fit_the_card(self):
        fits = "N" * mf.CARD_TEXT_UNITS
        data = valid()
        data["collection"]["name"] = fits
        data["collection"]["artist"]["name"] = fits
        self.assertAccepted(data)
        for where, setter in (("collection/name", lambda d, v: d["collection"].update(name=v)),
                              ("collection/artist/name", lambda d, v: d["collection"]["artist"].update(name=v))):
            with self.subTest(where=where):
                data = valid()
                setter(data, fits + "N")
                self.assertBlocked(data, "collection_text_exceeds_renderer_limit", where)
                data = valid()
                setter(data, "N" * 46 + "\U0001F311")        # 46 + a two-unit character = 48 units
                self.assertAccepted(data)
                data = valid()
                setter(data, "N" * 47 + "\U0001F311")        # 49 units though 48 characters
                self.assertBlocked(data, "collection_text_exceeds_renderer_limit", where)

    def test_new_key_names_are_not_private(self):
        for key in ("sourceReferences", "role", "documentSha256", "page"):
            self.assertFalse(private_key_name(key), key)


class NothingLeaks(ManifestCase):
    """Whatever is wrong with a manifest, the report must not repeat what the manifest said."""

    def test_values_of_every_kind_stay_out_of_the_log(self):
        hostile = SECRET + " <b>\n\x1b[0m 1990-04-17 someone@example.org"
        changes = [
            lambda d: d.update(schema=hostile),
            lambda d: d["collection"].update(id=hostile, name=hostile, series=hostile, version=hostile, kind=hostile,
                                             description=hostile, coverArtworkId=hostile, galleryOrder=hostile),
            lambda d: d["collection"]["artist"].update(id=hostile, name=hostile),
            lambda d: d["masters"].update(mediaType=hostile, width=hostile, height=hostile, alpha=hostile),
            lambda d: d["derivatives"].update(widths=[hostile], quality=hostile),
            lambda d: d["signatures"][0].update(id=hostile, file=hostile, sha256=hostile, tone=hostile, useOn=hostile,
                                                vectorFile=hostile, vectorSha256=hostile),
            lambda d: d.update(selectedSignature=hostile),
            lambda d: d.update(holo={"effects": {"foil": hostile, hostile: 1}}),
            lambda d: d.update(status={"mintStatus": {"state": hostile, "evidence": hostile, "assetId": hostile},
                                       hostile: {"state": "unknown"}}),
            lambda d: d["artworks"][0].update(id=hostile, sign=hostile, title=hostile, cardLabel=hostile,
                                              approvedVersion=hostile, alt=hostile, faces=hostile, symbolism=hostile),
            lambda d: d["artworks"][0]["master"].update(sha256=hostile, bytes=hostile),
            lambda d: d["artworks"][0]["priorDerivatives"][0].update(width=hostile, file=hostile, sha256=hostile,
                                                                     bytes=hostile),
            lambda d: d["artworks"][0].update(glow={"points": [{"x": hostile, "y": hostile, "color": hostile,
                                                                "radius": hostile, hostile: hostile}],
                                                    "review": {"state": hostile, "evidence": hostile,
                                                               "facesReviewed": hostile}}),
            lambda d: d.update({hostile: {hostile: [hostile]}}),
        ]
        for number, change in enumerate(changes):
            with self.subTest(change=number):
                data = valid()
                change(data)
                result, log = check(data)
                self.assertIsNone(result)
                self.assertTrue(log.blocking())
                text = dumped(log)
                for fragment in (SECRET, "1990", "example.org", "<b>", "\\u001b"):
                    self.assertNotIn(fragment, text)
                for issue in log.issues:
                    self.assertRegex(issue.subject, r"^[A-Za-z0-9/-]+$")


class NeverRaises(ManifestCase):
    """Seeded random damage to a valid manifest: the validator must answer, never raise, and must
    return a manifest only when it logged nothing blocking."""

    VALUES = [None, True, False, 0, 1, -1, 12, 2**53, 10**400, 0.5, -0.0, float("nan"), float("inf"), "", " ", "x",
              SECRET, "aries", "minted", "approved", "\ud800", "a" * 5000, [], {}, [[]], [None], [SECRET],
              {SECRET: SECRET}, {"state": "minted"}, {"state": "approved", "evidence": SECRET, "assetId": 1}]

    def nodes(self, data):
        """Every (container, key) pair in the document."""
        found, stack = [], [data]
        while stack:
            node = stack.pop()
            keys = list(node) if isinstance(node, dict) else list(range(len(node)))
            for key in keys:
                found.append((node, key))
                if isinstance(node[key], (dict, list)):
                    stack.append(node[key])
        return found

    def test_random_damage(self):
        rng = random.Random(20261228)
        returned = 0
        for _ in range(1500):
            data = valid()
            for _ in range(rng.randint(1, 4)):
                container, key = rng.choice(self.nodes(data))
                action = rng.random()
                if action < 0.6:
                    container[key] = copy.deepcopy(rng.choice(self.VALUES))
                elif action < 0.8:
                    del container[key]
                elif isinstance(container, dict):
                    container[rng.choice([SECRET, "sign", "assetId", "state", "status", "points", "x"])] = \
                        copy.deepcopy(rng.choice(self.VALUES))
                else:
                    container.append(copy.deepcopy(rng.choice(self.VALUES)))
            result, log = check(data)
            if result is None:
                self.assertTrue(log.blocking())
            else:
                returned += 1
                self.assertEqual([], log.blocking())
                self.assertEqual(list(mf.STATUS_FIELDS), list(result.status))
            self.assertNotIn(SECRET, dumped(log))
        # Most damage must be caught; some changes are harmless (an optional field set to null).
        self.assertLess(returned, 400)


if __name__ == "__main__":
    unittest.main()
