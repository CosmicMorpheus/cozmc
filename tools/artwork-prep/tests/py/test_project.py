"""Unit tests for cozmc_prep.project: the pure builders of the catalog, presets, gallery additions,
status, provenance and issue list. Manifests are built in memory with made-up hashes; no image and no
file is involved.
"""
import hashlib
import json
import re
import unittest

from cozmc_prep import project
from cozmc_prep.codes import IssueLog
from cozmc_prep.manifest import SIGNS, STATUS_FIELDS, Status, validate_manifest_data
from cozmc_prep.privacy import screen_public_text

SECRET = "Zq9CanaryMarker"
# 55 characters: too long for the card, so it needs a card label. (A run of capitals would look like an address.)
LONG_TITLE = "The Guardian Who Walks Between Every Star And Each Tide"
PRESET_CARD_KEYS = ["character", "collection", "artist", "art", "signature", "foil", "stars", "tilt", "nebula",
                    "twinkle", "energy", "flow", "pulse", "seed", "paused", "points"]


def sha(label: str) -> str:
    return hashlib.sha256(label.encode()).hexdigest()


def manifest_data(kind: str = "zodiac-12", count: int = 12) -> dict:
    ids = [f"sample-{sign}" for sign in SIGNS] if kind == "zodiac-12" else [f"sample-{n:02d}" for n in range(1, count + 1)]
    artworks = []
    for index, artwork_id in enumerate(ids):
        entry = {"id": artwork_id, "title": f"Sample Guardian {index + 1}", "approvedVersion": f"Test {index + 1:02d}",
                 "alt": f"A generated test pattern, number {index + 1}.", "master": {"sha256": sha("m" + artwork_id)}}
        if kind == "zodiac-12":
            entry["sign"] = SIGNS[index]
        artworks.append(entry)
    return {
        "schema": "cozmc-collection-manifest/1",
        "collection": {"id": "sample-prints", "name": "Sample Prints", "series": "Sample Series", "version": "V1",
                       "kind": kind, "artist": {"id": "tester", "name": "TESTER"}},
        "masters": {"mediaType": "image/png", "width": 256, "height": 256, "alpha": "opaque"},
        "derivatives": {"widths": [48, 96], "quality": 82},
        "signatures": [{"id": "mark-gold", "file": "mark-gold.png", "sha256": sha("sig"), "tone": "gold", "useOn": "dark"}],
        "selectedSignature": "mark-gold",
        "artworks": artworks,
    }


def load(data):
    log = IssueLog()
    manifest = validate_manifest_data(data, log)
    assert manifest is not None, [(issue.code, issue.subject) for issue in log.blocking()]
    return manifest


def variants_for(manifest) -> dict:
    return {artwork.id: [project.Variant(width, width, 100 + width, sha(f"{artwork.id}-{width}"))
                         for width in manifest.widths] for artwork in manifest.artworks}


SIGNATURE = project.SignatureFile("mark-gold", "mark-gold.png", "image/png", 96, 48, 481, sha("sig"))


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


class Catalog(unittest.TestCase):
    def test_exact_shape_and_key_order(self):
        manifest = load(manifest_data())
        catalog = project.build_catalog(manifest, variants_for(manifest), SIGNATURE)
        self.assertEqual(["schema", "schemaVersion", "collection", "signature", "holo", "artworks"], list(catalog))
        self.assertEqual(("cozmc-public-catalog/1", 1), (catalog["schema"], catalog["schemaVersion"]))
        self.assertEqual({"id": "sample-prints", "name": "Sample Prints", "series": "Sample Series", "version": "V1",
                          "kind": "zodiac-12", "artist": "TESTER", "artistId": "tester"}, catalog["collection"])
        self.assertEqual(["id", "name", "series", "version", "kind", "artist", "artistId"], list(catalog["collection"]))
        self.assertEqual({"id": "mark-gold", "src": "/artists/tester/mark-gold.png", "mediaType": "image/png",
                          "width": 96, "height": 48, "bytes": 481, "sha256": sha("sig")}, catalog["signature"])
        self.assertEqual({"format": "cozmc-galaxy-v1", "effects": {"foil": 72, "stars": 68, "tilt": 12}}, catalog["holo"])
        first = catalog["artworks"][0]
        self.assertEqual(["id", "sign", "title", "artist", "masterSha256", "approvedVersion", "mintStatus", "faces",
                          "image", "variants"], list(first))
        self.assertEqual({
            "id": "sample-aries", "sign": "aries", "title": "Sample Guardian 1", "artist": "TESTER",
            "masterSha256": sha("msample-aries"), "approvedVersion": "Test 01", "mintStatus": "unknown", "faces": 1,
            "image": {"src": "/gallery/sample-prints/sample-aries-96.webp", "width": 96,
                      "alt": "A generated test pattern, number 1.",
                      "smaller": [{"src": "/gallery/sample-prints/sample-aries-48.webp", "width": 48}]},
            "variants": [
                {"src": "/gallery/sample-prints/sample-aries-48.webp", "width": 48, "height": 48, "bytes": 148,
                 "sha256": sha("sample-aries-48")},
                {"src": "/gallery/sample-prints/sample-aries-96.webp", "width": 96, "height": 96, "bytes": 196,
                 "sha256": sha("sample-aries-96")}],
        }, first)
        self.assertEqual([f"sample-{sign}" for sign in SIGNS], [artwork["id"] for artwork in catalog["artworks"]])

    def test_card_label_only_when_given_and_placed_after_the_title(self):
        data = manifest_data()
        data["artworks"][3]["title"] = LONG_TITLE
        data["artworks"][3]["cardLabel"] = "Short Label"
        manifest = load(data)
        catalog = project.build_catalog(manifest, variants_for(manifest), SIGNATURE)
        self.assertNotIn("cardLabel", catalog["artworks"][0])
        self.assertEqual(["id", "sign", "title", "cardLabel"], list(catalog["artworks"][3])[:4])
        self.assertEqual((LONG_TITLE, "Short Label"), (catalog["artworks"][3]["title"], catalog["artworks"][3]["cardLabel"]))

    def test_open_collection_has_no_sign(self):
        manifest = load(manifest_data("open", 3))
        catalog = project.build_catalog(manifest, variants_for(manifest), SIGNATURE)
        self.assertEqual(3, len(catalog["artworks"]))
        self.assertNotIn("sign", keys_everywhere(catalog))

    def test_no_approval_state_evidence_or_private_field_reaches_the_catalog(self):
        data = manifest_data()
        data["status"] = {name: {"state": "approved", "evidence": SECRET} for name in STATUS_FIELDS if name != "mintStatus"}
        data["status"]["mintStatus"] = {"state": "minted", "evidence": SECRET, "assetId": 3135550199}
        data["collection"]["description"] = "A description for the gallery only."
        data["artworks"][0]["symbolism"] = {"documentSha256": sha("guide"), "page": 3}
        manifest = load(data)
        catalog = project.build_catalog(manifest, variants_for(manifest), SIGNATURE)
        text = json.dumps(catalog)
        for fragment in (SECRET, "3135550199", "approved\"", "evidence", "description", sha("guide"), "assetId", "asaId"):
            self.assertNotIn(fragment, text)
        self.assertEqual({"schema", "schemaVersion", "collection", "signature", "holo", "artworks", "id", "name",
                          "series", "version", "kind", "artist", "artistId", "src", "mediaType", "width", "height",
                          "bytes", "sha256", "format", "effects", "foil", "stars", "tilt", "sign", "title",
                          "masterSha256", "approvedVersion", "mintStatus", "faces", "image", "alt", "smaller",
                          "variants"}, keys_everywhere(catalog))
        self.assertEqual("minted", catalog["artworks"][0]["mintStatus"])

    def test_mint_status_is_each_artworks_own(self):
        data = manifest_data()
        data["artworks"][1]["status"] = {"mintStatus": {"state": "not_minted", "evidence": "record M-2"}}
        manifest = load(data)
        catalog = project.build_catalog(manifest, variants_for(manifest), SIGNATURE)
        self.assertEqual(["unknown", "not_minted", "unknown"], [a["mintStatus"] for a in catalog["artworks"][:3]])


class Presets(unittest.TestCase):
    def test_website_preset_exact_keys_order_and_values(self):
        manifest = load(manifest_data())
        artwork = manifest.artworks[4]
        preset = project.build_website_preset(manifest, artwork)
        self.assertEqual(["format", "card"], list(preset))
        self.assertEqual(PRESET_CARD_KEYS, list(preset["card"]))
        self.assertEqual({
            "format": "cozmc-galaxy-v1",
            "card": {"character": "Sample Guardian 5", "collection": "Sample Prints", "artist": "TESTER",
                     "art": "/gallery/sample-prints/sample-leo-96.webp", "signature": "/artists/tester/mark-gold.png",
                     "foil": 72, "stars": 68, "tilt": 12, "nebula": 0, "twinkle": 0, "energy": 0, "flow": 0,
                     "pulse": 0, "seed": int(sha("msample-leo")[:8], 16), "paused": False, "points": []},
        }, preset)
        self.assertIs(False, preset["card"]["paused"])

    def test_seed_rule(self):
        data = manifest_data()
        data["artworks"][0]["master"]["sha256"] = "00000000" + "a" * 56
        data["artworks"][1]["master"]["sha256"] = "ffffffff" + "b" * 56
        data["artworks"][2]["master"]["sha256"] = "0000002a" + "c" * 56
        manifest = load(data)
        seeds = [project.build_website_preset(manifest, artwork)["card"]["seed"] for artwork in manifest.artworks[:3]]
        self.assertEqual([0, 4294967295, 42], seeds)

    def test_card_label_is_the_card_text(self):
        data = manifest_data()
        data["artworks"][0].update(title=LONG_TITLE, cardLabel="Short Label")
        manifest = load(data)
        self.assertEqual("Short Label", project.build_website_preset(manifest, manifest.artworks[0])["card"]["character"])

    def test_effects_come_from_the_manifest(self):
        data = manifest_data()
        data["holo"] = {"effects": {"foil": 0, "stars": 100, "tilt": 18}}
        manifest = load(data)
        card = project.build_website_preset(manifest, manifest.artworks[0])["card"]
        self.assertEqual((0, 100, 18), (card["foil"], card["stars"], card["tilt"]))

    def test_studio_preset_differs_only_in_the_two_images(self):
        manifest = load(manifest_data())
        artwork = manifest.artworks[0]
        website = project.build_website_preset(manifest, artwork)
        studio = project.build_studio_preset(manifest, artwork, "data:image/webp;base64,AAAA", "data:image/png;base64,BBBB")
        self.assertEqual(PRESET_CARD_KEYS, list(studio["card"]))
        self.assertEqual("data:image/webp;base64,AAAA", studio["card"]["art"])
        self.assertEqual("data:image/png;base64,BBBB", studio["card"]["signature"])
        for key in PRESET_CARD_KEYS:
            if key not in ("art", "signature"):
                self.assertEqual(website["card"][key], studio["card"][key], key)

    def test_reviewed_glow_points_are_still_not_in_a_preset(self):
        data = manifest_data()
        data["artworks"][0]["glow"] = {
            "points": [{"x": 0.5, "y": 0.5, "color": "#ffcc00", "radius": 0.1}],
            "review": {"state": "approved", "evidence": "record G-1", "facesReviewed": 1}}
        manifest = load(data)
        self.assertEqual([], project.build_website_preset(manifest, manifest.artworks[0])["card"]["points"])


class GalleryAdditions(unittest.TestCase):
    def additions(self, data):
        manifest = load(data)
        return project.build_gallery_additions(manifest, variants_for(manifest)), manifest

    def test_shape_and_defaults(self):
        additions, manifest = self.additions(manifest_data())
        self.assertEqual(["collection", "artwork"], list(additions))
        self.assertEqual({
            "id": "sample-prints", "name": "Sample Prints", "description": "Sample Prints by TESTER.",
            "cover": {"src": "/gallery/sample-prints/sample-aries-96.webp", "alt": "A generated test pattern, number 1.",
                      "width": 96, "smaller": [{"src": "/gallery/sample-prints/sample-aries-48.webp", "width": 48}]},
            "visible": True, "order": 1,
        }, additions["collection"])
        self.assertEqual(["id", "name", "description", "cover", "visible", "order"], list(additions["collection"]))
        self.assertEqual(["src", "alt", "width", "smaller"], list(additions["collection"]["cover"]))
        self.assertEqual(12, len(additions["artwork"]))
        self.assertEqual({
            "id": "sample-taurus", "collection": "sample-prints", "title": "Sample Guardian 2",
            "image": {"src": "/gallery/sample-prints/sample-taurus-96.webp", "width": 96,
                      "alt": "A generated test pattern, number 2.",
                      "smaller": [{"src": "/gallery/sample-prints/sample-taurus-48.webp", "width": 48}]},
            "description": "Art by TESTER.", "visible": True, "order": 2,
        }, additions["artwork"][1])
        self.assertEqual(["id", "collection", "title", "image", "description", "visible", "order"],
                         list(additions["artwork"][1]))
        self.assertEqual(list(range(1, 13)), [entry["order"] for entry in additions["artwork"]])
        self.assertEqual(("Sample Prints by TESTER.", True), project.gallery_description(manifest))

    def test_description_cover_and_order_from_the_manifest(self):
        data = manifest_data()
        data["collection"].update(description="Twelve test patterns.", coverArtworkId="sample-leo", galleryOrder=3.5)
        additions, manifest = self.additions(data)
        self.assertEqual("Twelve test patterns.", additions["collection"]["description"])
        self.assertEqual(("Twelve test patterns.", False), project.gallery_description(manifest))
        self.assertEqual("/gallery/sample-prints/sample-leo-96.webp", additions["collection"]["cover"]["src"])
        self.assertEqual("A generated test pattern, number 5.", additions["collection"]["cover"]["alt"])
        self.assertEqual(3.5, additions["collection"]["order"])

    def test_copy_needing_approval_counts_the_description_and_every_alt_text(self):
        # After review: only the description used to be marked; the alt texts are draft copy too.
        data = manifest_data()
        self.assertEqual({"description": False, "altTexts": 12}, project.copy_needing_approval(load(data)))
        data["collection"]["description"] = "Twelve test patterns."
        self.assertEqual({"description": True, "altTexts": 12}, project.copy_needing_approval(load(data)))
        self.assertEqual({"description": False, "altTexts": 3},
                         project.copy_needing_approval(load(manifest_data(kind="open", count=3))))

    def test_gallery_order_zero_is_kept(self):
        data = manifest_data()
        data["collection"]["galleryOrder"] = 0
        self.assertEqual(0, self.additions(data)[0]["collection"]["order"])

    def test_full_title_is_used_not_the_card_label(self):
        data = manifest_data()
        data["artworks"][0].update(title=LONG_TITLE, cardLabel="Short Label")
        additions, _ = self.additions(data)
        self.assertEqual(LONG_TITLE, additions["artwork"][0]["title"])
        self.assertNotIn("Short Label", json.dumps(additions))

    def test_no_asset_id_or_explorer_link_while_mint_status_is_not_minted(self):
        for mint in (None, {"state": "unknown", "evidence": None}, {"state": "not_minted", "evidence": "record M-1"}):
            data = manifest_data()
            if mint is not None:
                data["status"] = {"mintStatus": mint}
            additions, _ = self.additions(data)
            self.assertTrue({"asaId", "explorerUrl"}.isdisjoint(keys_everywhere(additions)))

    def test_minted_without_an_asset_id_gives_no_asset_id(self):
        data = manifest_data()
        data["status"] = {"mintStatus": {"state": "minted", "evidence": "record M-1"}}
        additions, _ = self.additions(data)
        self.assertNotIn("asaId", keys_everywhere(additions))

    def test_asset_id_needs_the_minted_state_and_evidence_even_if_the_loader_were_bypassed(self):
        manifest = load(manifest_data())
        for status in (Status("not_minted", "record M-1", 77), Status("unknown", None, 77), Status("minted", None, 77),
                       Status("minted", "", 77)):
            manifest.artworks[0].status["mintStatus"] = status
            additions = project.build_gallery_additions(manifest, variants_for(manifest))
            self.assertNotIn("asaId", keys_everywhere(additions), status)
        manifest.artworks[0].status["mintStatus"] = Status("minted", "record M-1", 77)
        self.assertEqual(77, project.build_gallery_additions(manifest, variants_for(manifest))["artwork"][0]["asaId"])

    def test_asset_id_only_for_the_artwork_that_carries_it(self):
        data = manifest_data()
        data["artworks"][2]["status"] = {"mintStatus": {"state": "minted", "evidence": "record M-3", "assetId": 3135550199}}
        additions, _ = self.additions(data)
        self.assertEqual([2], [index for index, entry in enumerate(additions["artwork"]) if "asaId" in entry])
        self.assertEqual(3135550199, additions["artwork"][2]["asaId"])
        self.assertEqual(["id", "collection", "title", "image", "description", "asaId", "visible", "order"],
                         list(additions["artwork"][2]))
        self.assertNotIn("explorerUrl", keys_everywhere(additions))


class GalleryTypeScript(unittest.TestCase):
    CONSTANT = re.compile(r"^export const ([A-Z0-9_]+): (GalleryCollection|GalleryArtwork\[\]) = ", re.MULTILINE)

    def parse(self, text: str) -> dict:
        """Read the two constants back as JSON: each value runs from its '=' to the next blank line."""
        found = {}
        for match in self.CONSTANT.finditer(text):
            value, _ = json.JSONDecoder().raw_decode(text, match.end())
            found[match.group(1)] = (match.group(2), value)
        return found

    def test_module_holds_exactly_the_json_data(self):
        manifest = load(manifest_data())
        additions = project.build_gallery_additions(manifest, variants_for(manifest))
        text = project.render_gallery_ts(additions, manifest.collection_id)
        lines = text.split("\n")
        self.assertTrue(lines[0].startswith("// "))
        self.assertEqual("import type { GalleryArtwork, GalleryCollection } from '../types'", lines[1])
        self.assertTrue(text.endswith("]\n"))
        found = self.parse(text)
        self.assertEqual({"SAMPLE_PRINTS_COLLECTION": ("GalleryCollection", additions["collection"]),
                          "SAMPLE_PRINTS_ARTWORK": ("GalleryArtwork[]", additions["artwork"])}, found)
        self.assertEqual(2, text.count("export const "))
        self.assertNotIn("export default", text)

    def test_hostile_text_stays_inside_its_string(self):
        hostile = 'A "quoted" \\ back\\slash </script> ${process.exit(1)} `tick` \'single\' é 🜂 */ // end'
        data = manifest_data()
        data["collection"]["description"] = hostile
        data["artworks"][0]["title"] = LONG_TITLE + ' "; export const X = 1 //'
        data["artworks"][0]["cardLabel"] = "Short"
        data["artworks"][1]["alt"] = hostile
        manifest = load(data)
        additions = project.build_gallery_additions(manifest, variants_for(manifest))
        text = project.render_gallery_ts(additions, manifest.collection_id)
        found = self.parse(text)
        self.assertEqual(additions["collection"], found["SAMPLE_PRINTS_COLLECTION"][1])
        self.assertEqual(additions["artwork"], found["SAMPLE_PRINTS_ARTWORK"][1])
        self.assertEqual(2, len(self.CONSTANT.findall(text)), "text from the manifest must not add a statement")
        self.assertEqual(hostile, found["SAMPLE_PRINTS_COLLECTION"][1]["description"])
        # Outside the two JSON values the module holds only its three fixed lines.
        outside = [line for line in text.split("\n") if line and not line.startswith((" ", "}", "]", "export const "))]
        self.assertEqual(2, len(outside))

    def test_constant_names(self):
        self.assertEqual("SAMPLE_ZODIAC_PRINTS", project.constant_prefix("sample-zodiac-prints"))
        self.assertEqual("A", project.constant_prefix("a"))
        self.assertEqual("GALLERY_3D_ART_2", project.constant_prefix("3d-art-2"))
        for collection_id in ("sample-zodiac-prints", "3d-art-2", "a", "x9"):
            self.assertRegex(project.constant_prefix(collection_id), r"^[A-Z][A-Z0-9_]*$")


class StatusAndBlockers(unittest.TestCase):
    def test_all_six_fields_are_written_separately_for_collection_and_artworks(self):
        data = manifest_data()
        data["status"] = {"artworkApproval": {"state": "reported_approved", "evidence": "record A-1"}}
        data["artworks"][5]["status"] = {"mintStatus": {"state": "minted", "evidence": "record M-6", "assetId": 77}}
        status = project.build_status(load(data))
        self.assertEqual(["schema", "note", "collection", "artworks"], list(status))
        self.assertEqual(list(STATUS_FIELDS), list(status["collection"]))
        self.assertEqual({"state": "reported_approved", "evidence": "record A-1"}, status["collection"]["artworkApproval"])
        for name in STATUS_FIELDS[1:]:
            self.assertEqual({"state": "unknown", "evidence": None}, status["collection"][name])
        self.assertEqual(12, len(status["artworks"]))
        for entry in status["artworks"]:
            self.assertEqual(list(STATUS_FIELDS), list(entry["status"]))
        self.assertEqual({"state": "minted", "evidence": "record M-6", "assetId": 77},
                         status["artworks"][5]["status"]["mintStatus"])
        self.assertEqual({"state": "unknown", "evidence": None}, status["artworks"][4]["status"]["mintStatus"])
        self.assertEqual({"state": "reported_approved", "evidence": "record A-1"},
                         status["artworks"][5]["status"]["artworkApproval"])

    def test_one_approval_changes_no_other_field(self):
        base = project.build_status(load(manifest_data()))
        for approved in STATUS_FIELDS:
            if approved == "mintStatus":
                continue
            data = manifest_data()
            data["status"] = {approved: {"state": "approved", "evidence": "record X-1"}}
            manifest = load(data)
            status = project.build_status(manifest)
            for name in STATUS_FIELDS:
                if name != approved:
                    self.assertEqual(base["collection"][name], status["collection"][name], (approved, name))
                    for entry in status["artworks"]:
                        self.assertEqual({"state": "unknown", "evidence": None}, entry["status"][name])
            blockers = project.release_blockers(manifest, [])
            self.assertEqual([name for name in STATUS_FIELDS if name != approved],
                             [blocker["field"] for blocker in blockers])
            self.assertTrue(all(blocker == {"kind": "status", "scope": "collection", "field": blocker["field"],
                                            "state": "unknown"} for blocker in blockers))

    def test_mint_status_always_blocks_because_it_is_never_an_approval(self):
        data = manifest_data()
        data["status"] = {name: {"state": "approved", "evidence": "record X-1"} for name in STATUS_FIELDS if name != "mintStatus"}
        for mint in ({"state": "unknown", "evidence": None}, {"state": "not_minted", "evidence": "record M-1"},
                     {"state": "minted", "evidence": "record M-1", "assetId": 5}):
            data["status"]["mintStatus"] = mint
            blockers = project.release_blockers(load(data), [])
            self.assertEqual([{"kind": "status", "scope": "collection", "field": "mintStatus", "state": mint["state"]}],
                             blockers)

    def test_artwork_override_that_is_not_approved_is_listed(self):
        data = manifest_data()
        data["status"] = {"releasePermission": {"state": "approved", "evidence": "record R-1"}}
        # ("pending", not "declined": since the review a declined status stops the manifest from loading.)
        data["artworks"][3]["status"] = {"releasePermission": {"state": "pending", "evidence": None}}
        data["artworks"][4]["status"] = {"signaturePlacement": {"state": "approved", "evidence": "record P-5"}}
        blockers = project.release_blockers(load(data), [])
        self.assertIn({"kind": "status", "scope": "artwork", "artworkId": "sample-cancer", "field": "releasePermission",
                       "state": "pending"}, blockers)
        # An artwork's own approval does not lift the collection's blocker, and adds none.
        self.assertIn({"kind": "status", "scope": "collection", "field": "signaturePlacement", "state": "unknown"}, blockers)
        self.assertEqual(1, sum(blocker.get("scope") == "artwork" for blocker in blockers))

    def test_issue_blockers_count_blocking_and_warning_codes_only(self):
        log = IssueLog()
        log.warn("b_warning", "x")
        log.warn("a_warning", "x")
        log.warn("a_warning", "y")
        log.block("a_block", "z")
        log.info("an_info", "z")
        blockers = project.release_blockers(None, log.issues)
        self.assertEqual([
            {"kind": "issue", "severity": "block", "code": "a_block", "count": 1},
            {"kind": "issue", "severity": "warn", "code": "a_warning", "count": 2},
            {"kind": "issue", "severity": "warn", "code": "b_warning", "count": 1},
        ], blockers)

    def test_no_status_word_claims_readiness(self):
        text = json.dumps([project.NOTES, project.NOTE_INCOMPLETE, project.NOTE_COPIED_NOT_EXAMINED,
                           project.NOTE_FAILED]).lower()
        for word in ("ready", "released", "live", "minted", "is approved"):
            self.assertNotIn(word, text)
        self.assertIn("not approved for release", text)


class Provenance(unittest.TestCase):
    def build(self, data, **changes):
        manifest = load(data)
        artwork = manifest.artworks[0]
        options = dict(
            master={"verified": True, "bytes": 3173, "width": 256, "height": 256, "mode": "RGB", "fullyOpaque": True},
            derivatives=[{"width": 48, "height": 48, "bytes": 148, "sha256": sha("d48"), "origin": project.GENERATED},
                         {"width": 96, "height": 96, "bytes": 196, "sha256": sha("d96"), "origin": project.GENERATED}],
            prior_checks=[{"width": 48, "sha256": sha("p48"), "sizeMatch": True, "psnr": 40.5, "edgePsnr": 39.25,
                           "bytes": 150, "use": "compared"}],
            signature=SIGNATURE, kit=[{"file": "galaxy.js", "bytes": 26, "sha256": sha("kit")}],
            website_preset_sha256=sha("web"), studio_preset_sha256=sha("studio"), symbolism_verified=None)
        options.update(changes)
        return project.build_provenance(manifest, artwork, **options)

    def test_binds_every_hash(self):
        record = self.build(manifest_data())
        self.assertEqual(["schema", "tool", "collectionId", "artworkId", "sign", "approvedVersion", "master",
                          "derivatives", "priorDerivativeChecks", "signature", "kit", "presets", "symbolism", "status"],
                         list(record))
        self.assertEqual({"declaredSha256": sha("msample-aries"), "verified": True, "bytes": 3173, "width": 256,
                          "height": 256, "mode": "RGB", "fullyOpaque": True}, record["master"])
        self.assertEqual([{"path": "public/gallery/sample-prints/sample-aries-48.webp", "width": 48, "height": 48,
                           "bytes": 148, "sha256": sha("d48"), "origin": "generated_from_master"},
                          {"path": "public/gallery/sample-prints/sample-aries-96.webp", "width": 96, "height": 96,
                           "bytes": 196, "sha256": sha("d96"), "origin": "generated_from_master"}], record["derivatives"])
        self.assertEqual([{"width": 48, "sha256": sha("p48"), "sizeMatch": True, "psnr": 40.5, "edgePsnr": 39.25}],
                         record["priorDerivativeChecks"])
        self.assertEqual({"id": "mark-gold", "path": "public/artists/tester/mark-gold.png", "bytes": 481,
                          "sha256": sha("sig"), "drawnIntoArtwork": False}, record["signature"])
        self.assertEqual([{"file": "galaxy.js", "bytes": 26, "sha256": sha("kit")}], record["kit"])
        self.assertEqual({"website": {"path": "public/presets/sample-aries.json", "sha256": sha("web")},
                          "studio": {"path": "studio/presets/sample-aries.json", "sha256": sha("studio")}}, record["presets"])
        self.assertEqual({"name": "cozmc-artwork-prep", "version": "0.3.0"}, record["tool"])
        self.assertIsNone(record["symbolism"])

    def test_six_statuses_without_the_evidence_text(self):
        data = manifest_data()
        data["status"] = {"artworkApproval": {"state": "approved", "evidence": SECRET},
                          "mintStatus": {"state": "minted", "evidence": SECRET, "assetId": 9}}
        record = self.build(data)
        self.assertEqual(list(STATUS_FIELDS), list(record["status"]))
        self.assertEqual({"state": "approved", "evidenceRecorded": True}, record["status"]["artworkApproval"])
        self.assertEqual({"state": "minted", "evidenceRecorded": True, "assetId": 9}, record["status"]["mintStatus"])
        self.assertEqual({"state": "unknown", "evidenceRecorded": False}, record["status"]["releasePermission"])
        self.assertNotIn(SECRET, json.dumps(record))

    def test_symbolism_is_a_reference_only(self):
        data = manifest_data()
        data["artworks"][0]["symbolism"] = {"documentSha256": sha("guide"), "page": 3}
        for verified in (True, False, None):
            record = self.build(data, symbolism_verified=verified)
            self.assertEqual({"documentSha256": sha("guide"), "page": 3, "documentVerified": verified}, record["symbolism"])

    def test_missing_master_is_recorded_as_not_verified(self):
        record = self.build(manifest_data(), master={"verified": False, "bytes": None, "width": None, "height": None,
                                                     "mode": None, "fullyOpaque": None})
        self.assertEqual({"declaredSha256": sha("msample-aries"), "verified": False, "bytes": None, "width": None,
                          "height": None, "mode": None, "fullyOpaque": None}, record["master"])


class IssuesMarkdown(unittest.TestCase):
    def test_lists_code_and_place_by_severity(self):
        log = IssueLog()
        log.block("master_missing", "artworks/sample-leo")
        log.warn("gallery_cover_not_chosen", "collection/coverArtworkId")
        log.warn("master_exceeds_studio_upload", "artworks/sample-leo", bytes=21484331)
        log.warn("master_exceeds_studio_upload", "artworks/sample-leo", bytes=21484331)
        text = project.render_issues_md(log.issues, "sample-prints")
        self.assertIn("# Review issues for sample-prints", text)
        self.assertIn("## Blocking (1)\n\n- `master_missing` at artworks/sample-leo\n", text)
        self.assertIn("## Warnings (3)", text)
        self.assertIn("- `master_exceeds_studio_upload` at artworks/sample-leo (2 times)", text)
        self.assertIn("## Information (0)\n\nNone.\n", text)
        self.assertIn("Not approved for release", text)

    def test_without_a_manifest(self):
        text = project.render_issues_md([], None)
        self.assertTrue(text.startswith("# Review issues\n"))

    def test_no_detail_value_and_no_withheld_name_is_printed(self):
        log = IssueLog()
        log.block("limit_total_bytes", "source", declared=21474836480, limit=2147483648)
        log.block("signature_hash_mismatch", "signatures/mark-gold", actual_sha256="ab" * 32)
        log.block("member_traversal", "member_3", index=3, name_digest="1234567890123456")
        log.block("some_code", "../../" + SECRET + " 1990-04-17")           # becomes item_<digest>
        log.info("derivative_inconsistent", "artworks/x", psnr=12.25, edgePsnr=9.75)
        text = project.render_issues_md(log.issues, "sample-prints")
        for fragment in ("21474836480", "2147483648", "ab" * 32, "1234567890123456", SECRET, "item_", "12.25", "1990"):
            self.assertNotIn(fragment, text)
        self.assertIn("- `some_code` at a withheld name", text)
        self.assertEqual([], screen_public_text(text), "the issue list must pass the output scan's own screens")


if __name__ == "__main__":
    unittest.main()
