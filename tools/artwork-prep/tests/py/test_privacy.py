"""Unit tests for cozmc_prep.privacy. Every input is generated here in a temp folder.

``ScanOutput`` runs scan_output against a small stand-in for cozmc_prep.images (PNG chunks only), so
the scan's own logic is tested by itself. ``ScanOutputWithRealImages`` runs the same scan against the
real cozmc_prep.images with Pillow-made PNG and WebP files, and is skipped if that module cannot be
imported.
"""
import base64
import dataclasses
import hashlib
import importlib
import io
import json
import os
import shutil
import struct
import sys
import tempfile
import time
import types
import unittest
import zlib
from unittest import mock

from cozmc_prep import privacy, studio
from cozmc_prep.codes import PrepError

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
CANARY = "Quillon Vandersloot"            # a made-up private value that must never reach the output
ADDRESS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567" + "ABCDEFGHIJKLMNOPQRSTUVWXYZ"     # 58 characters


def sha(label: str) -> str:
    return hashlib.sha256(label.encode()).hexdigest()


def png_chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def make_png(text: dict | None = None, width: int = 4, height: int = 4) -> bytes:
    """A small valid RGB PNG; ``text`` adds tEXt chunks (keyword -> value)."""
    rows = b"".join(b"\x00" + bytes((40 + 20 * y, 90, 160)) * width for y in range(height))
    chunks = [png_chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))]
    for keyword, value in (text or {}).items():
        chunks.append(png_chunk(b"tEXt", keyword.encode("latin-1") + b"\x00" + value.encode("latin-1")))
    chunks.append(png_chunk(b"IDAT", zlib.compress(rows)))
    chunks.append(png_chunk(b"IEND", b""))
    return PNG_SIGNATURE + b"".join(chunks)


def standin_images() -> types.ModuleType:
    """The functions scan_output uses, for PNG only: enough to test the scan without Pillow."""
    module = types.ModuleType("cozmc_prep.images")

    class Info:
        def __init__(self, metadata):
            self.metadata = metadata

    def sniff_media_type(data):
        return "image/png" if bytes(data[:8]) == PNG_SIGNATURE else None

    def probe(data, *, max_pixels, decode=True):
        if sniff_media_type(data) is None:
            raise PrepError("image_unrecognized")
        text, icc, offset = 0, 0, 8
        while offset + 8 <= len(data):
            (size,), kind = struct.unpack(">I", data[offset:offset + 4]), data[offset + 4:offset + 8]
            if kind in (b"tEXt", b"zTXt", b"iTXt"):
                text += size
            if kind == b"iCCP":
                icc += size
            offset += 12 + size
        return Info({"text": text, "exif": 0, "icc": icc})

    def bare(info):
        return all(size == 0 for size in info.metadata.values())

    def color_profile_sha256(data):
        start = data.find(b"iCCP")
        size = struct.unpack(">I", data[start - 4:start])[0]
        return hashlib.sha256(data[start + 4:start + 4 + size]).hexdigest()

    module.sniff_media_type, module.probe, module.bare = sniff_media_type, probe, bare
    module.color_profile_sha256 = color_profile_sha256
    module.without_color_profile = lambda data: data
    module.extra_parts = lambda data, *, max_pixels: []      # judged with real images below
    return module


class PrivateKeyName(unittest.TestCase):
    def test_private_names(self):
        for key in ("birth", "birthDate", "birth_date", "dateOfBirth", "DOB", "dob", "born", "bornOn", "wallet",
                    "walletAddress", "WALLET", "address", "customer", "customerName", "owner", "ownerId", "holder",
                    "email", "contactEmail", "phone", "phoneNumber", "parent", "parentName", "chart", "natalChart",
                    "starprint", "starprintId", "companion", "mnemonic", "secret", "privateKey", "private_key",
                    "private-key", "PRIVATEKEY", "seedPhrase", "seed phrase", "seed_phrase", "latitude", "Longitude",
                    "timezone", "timeZone", "time_zone", "\uff57allet"):
            with self.subTest(key=key):
                self.assertTrue(privacy.private_key_name(key))

    def test_ordinary_names(self):
        for key in ("id", "title", "alt", "sign", "faces", "seed", "key", "private", "phrase", "name", "artist",
                    "schema", "sha256", "evidence", "mintStatus", "releasePermission", "glow", "symbolism", ""):
            with self.subTest(key=key):
                self.assertFalse(privacy.private_key_name(key))

    def test_substring_matching_is_deliberately_broad(self):
        # Documented price of substring matching: these innocent words hold a private one.
        for key in ("transparent", "adobe", "stubborn"):
            self.assertTrue(privacy.private_key_name(key))

    def test_non_strings(self):
        for key in (None, 5, 1.5, ("wallet",), b"wallet"):
            self.assertFalse(privacy.private_key_name(key))


class ScreenPublicText(unittest.TestCase):
    def assertFlags(self, text, pattern):
        self.assertIn(pattern, privacy.screen_public_text(text), text)

    def assertClean(self, text):
        self.assertEqual([], privacy.screen_public_text(text), text)

    def test_ordinary_art_text_is_clean(self):
        for text in (
            "The Bright Crown", "The Lamplighter", "Proof 06 Revised", "Test 01", "V31", "Zodiac Prints",
            "A horned stone sentinel with amber eyes, a grey cloak and a brass dial against a stormy sky.",
            "Two amber-eyed sentinels facing opposite directions, wearing white and grey cloaks and feather ornaments.",
            "A sentinel surrounded by two eels, thin fins, beads, flowing ribbons and a pale teardrop.",
            "A golden-maned guardian with a radiant crown, purple scarf and lion medallion beneath an eclipse.",
            "a bronze compass", "two fish", "Art by TESTER.", "Twelve sentinels, one for each sign.",
            "An archer with bow, quiver, blue scarf and golden pendant before distant mountains.",
            "A scale of 1 to 10, with 12 stars and 4 faces at 1600 pixels.",
            "Edition 3 of 25", "Caf\u00e9 guardian \u2014 na\u00efve style", "5 amethysts and 2 pearls",
            "Dobson the keeper", "A 45\u00b0 tilt", "ratio 4:3", "tool version 3.13.18", "Part 2.5",
            "The key to the private garden", "A seed and a phrase", "Phrases of recovery",
        ):
            with self.subTest(text=text):
                self.assertClean(text)

    def test_reborn_and_newborn_do_not_trip_private_word(self):
        # Decision: "born on" counts only when "born" starts a word.
        for text in ("reborn", "newborn", "A reborn sun", "a newborn star", "reborn on the horizon",
                     "stubborn on purpose", "Firstborn of the forge", "born under a bright moon"):
            with self.subTest(text=text):
                self.assertClean(text)

    def test_algorand_address(self):
        self.assertEqual(58, len(ADDRESS))
        self.assertFlags(ADDRESS, "algorand_address")
        self.assertFlags(f"send to {ADDRESS} please", "algorand_address")
        self.assertFlags("X" + ADDRESS + "Y", "algorand_address")
        self.assertNotIn("algorand_address", privacy.screen_public_text(ADDRESS[:57]))
        self.assertNotIn("algorand_address", privacy.screen_public_text(ADDRESS[:29] + " " + ADDRESS[29:]))

    def test_algorand_address_in_any_case(self):
        # Rewritten for review-1 #3: a lower-case address used to pass; it is an address all the same.
        self.assertFlags(ADDRESS.lower(), "algorand_address")
        self.assertFlags(ADDRESS[:20] + ADDRESS[20:].lower(), "algorand_address")
        self.assertFlags(f"{ADDRESS.lower()} owns this", "algorand_address")
        self.assertNotIn("algorand_address", privacy.screen_public_text(ADDRESS.lower()[:57]))
        # Letters and the digits 2 to 7 only: 0, 1, 8 and 9 are not in the alphabet.
        self.assertNotIn("algorand_address", privacy.screen_public_text("a1" * 29))

    def test_email(self):
        for text in ("someone@example.org", "write to a.b+c@mail.example.co.uk today", "<x@y.io>",
                     "\u00fc@b\u00fccher.example"):
            with self.subTest(text=text):
                self.assertFlags(text, "email")
        for text in ("@handle", "3 @ 5", "a@b", "at @ sign"):
            with self.subTest(text=text):
                self.assertNotIn("email", privacy.screen_public_text(text))

    def test_url(self):
        for text in ("http://example.org", "https://example.org/a?b=c", "HTTPS://EXAMPLE.ORG", "www.example.org",
                     "see WWW.example.org now", "ipfs://bafybeigdyr", "ftp://files.example.org",
                     "(https://example.org)"):
            with self.subTest(text=text):
                self.assertFlags(text, "url")
        for text in ("wwwonderful", "http header", "a // b", "awww.cute"):
            with self.subTest(text=text):
                self.assertNotIn("url", privacy.screen_public_text(text))

    def test_dates(self):
        for text in ("1990-04-17", "on 1990-04-17.", "1990/04/17", "1990.04.17", "1990-4-7", "2026\u201312\u201328"):
            with self.subTest(text=text):
                self.assertFlags(text, "iso_date")
        for text in ("4/17/1990", "04/17/1990", "17/4/90", "17.04.1990", "17-04-1990", "on 4/17/1990, late"):
            with self.subTest(text=text):
                self.assertFlags(text, "slash_date")
        for text in ("3.13.18", "1/2", "480/720/960 widths", "12-34", "Test 06", "1.5.0"):
            with self.subTest(text=text):
                hits = privacy.screen_public_text(text)
                self.assertNotIn("iso_date", hits)
                self.assertNotIn("slash_date", hits)

    def test_clock_time(self):
        for text in ("07:45", "at 7:45", "7:45 pm", "7:45PM", "19:45:10", "23:59", "7 pm", "7pm", "11 a.m.", "0:00"):
            with self.subTest(text=text):
                self.assertFlags(text, "clock_time")
        for text in ("4:3", "25:00", "7:60", "I am 7", "5 amethysts", "12 pm" + "x", "16:9"):
            with self.subTest(text=text):
                self.assertNotIn("clock_time", privacy.screen_public_text(text))

    def test_coordinates(self):
        for text in ("42.3314, -83.0458", "42.3314,-83.0458", "at -33.8688; 151.2093 exactly",
                     "42.33 , \u221283.04", "42\u00b0 N", "42.3\u00b0N 83\u00b0W", "42\u00b019\u203253\u2033N"):
            with self.subTest(text=text):
                self.assertFlags(text, "coordinates")
        for text in ("1, 2", "42, -83", "A 45\u00b0 tilt", "0.5 and 0.25"):
            with self.subTest(text=text):
                self.assertNotIn("coordinates", privacy.screen_public_text(text))

    def test_month_date(self):
        for text in ("17 April 1990", "Born 17 April 1990 in Springfield", "April 17, 1990", "17 Apr 90",
                     "17 Apr 1990 at dusk", "Apr 17 1990", "apr 17, '90", "17th of April 1990", "April 17th, 1990",
                     "1990 April 17", "17-Apr-1990", "17/Apr/1990", "Sept. 3, 2001", "3 september 2001",
                     "1 May 2020", "MAY 1, 2020", "December 31 1999", "on 5 Jan 24.",
                     "\uff11\uff17 April \uff11\uff19\uff19\uff10"):                      # full-width digits
            with self.subTest(text=text):
                self.assertFlags(text, "month_date")
        # A month name is a date only with a day AND a year.
        for text in ("May the road rise", "March of the Reapers", "April showers", "12 May flowers", "May 2020",
                     "April 1990", "17 April", "April 17", "the 12 of March", "Marching 12 1990", "Decor 5 2020",
                     "17 Aprils 1990", "5 of 12", "12 artworks", "Proof 06 Revised", "June and July",
                     "a march of 12 guardians", "August 480 720"):
            with self.subTest(text=text):
                self.assertNotIn("month_date", privacy.screen_public_text(text))

    def test_clock_time_dotted_or_spaced_with_am_pm(self):
        for text in ("7.45pm", "at 7.45 pm", "7 45 am", "11.05 a.m.", "12 30PM", "Born at 7.45pm"):
            with self.subTest(text=text):
                self.assertFlags(text, "clock_time")
        # Without am/pm a dotted or spaced pair of numbers is not a time.
        for text in ("Part 2.5", "7.45", "7 45", "version 7.45 preview", "7.75pm", "5 amethysts",
                     "2.5 amethysts", "3 12 amulets"):
            with self.subTest(text=text):
                self.assertNotIn("clock_time", privacy.screen_public_text(text))

    def test_phone(self):
        for text in ("555-123-4567", "Call 555-123-4567", "(555) 123-4567", "(555)123-4567", "(555) 123 4567",
                     "+1 555 123 4567", "+1 (555) 123 4567", "+1-555-123-4567", "+44 20 7946 0958", "+442079460958",
                     "555.123.4567", "555\u2013123\u20134567", "tel-555-123-4567"):
            with self.subTest(text=text):
                self.assertFlags(text, "phone")
        for text in ("480 720 1600", "widths 480, 720, 960, 1600", "1600 pixels", "12-34-5678", "1990-04-17",
                     "17-04-1990", "3.13.18", "555-1234", "sample-aries-1600.webp", "+5 stars", "foil +72",
                     "a 4096 by 4096 picture", "5 of 12", "1234-567-8901"):
            with self.subTest(text=text):
                self.assertNotIn("phone", privacy.screen_public_text(text))

    def test_coordinates_without_a_comma(self):
        for text in ("lat 40.7128 lon -74.0060", "Lat: 40.7128", "latitude 40", "LONGITUDE=-74", "long -74.0060",
                     "lng 151.2093", "40.7128 N 74.0060 W", "40.7128N", "N40.7128 W74.0060", "N 40.7128",
                     "N40 42 46 W74 00 21", "40.71\u00b0 -74.00\u00b0", "N 40\u00b0", "W74\u00b0"):
            with self.subTest(text=text):
                self.assertFlags(text, "coordinates")
        for text in ("a long 12 foot scarf", "long 5", "flat 40", "salon 12", "0.5 and 0.25", "A 45\u00b0 tilt",
                     "Part 2.5", "V31", "Proof 06 Revised", "N 4", "S 12", "40.7128 Nights", "a 4096 by 4096 picture",
                     "the lateral 12", "along 12.50"):
            with self.subTest(text=text):
                self.assertNotIn("coordinates", privacy.screen_public_text(text))

    def test_file_path(self):
        for text in ("/home/jane/Desktop/final-FINAL.png", "saved in /Users/jane/art", "~/art/final.png",
                     "C:\\Users\\Jane\\Desktop", "d:/art/final.png", "\\\\studio-nas\\share\\final.png",
                     "file:notes.txt", "see file:/tmp/x", "FILE:C:/x", "(/home/jane)"):
            with self.subTest(text=text):
                self.assertFlags(text, "file_path")
        # Site-relative addresses, as the catalog and presets carry them, are not machine paths.
        for text in ("/gallery/sample-prints/sample-aries-960.webp", "/artists/tester/mark-gold.png",
                     "public/gallery/home/users-960.webp", "/gallery/home/a-960.webp", "review/provenance/a.json",
                     "The File: A Story", "profile:x", "ratio 4:3", "a // b", "AC/DC", "home/alone", "a ~ b",
                     "Part 2: The Road"):
            with self.subTest(text=text):
                self.assertNotIn("file_path", privacy.screen_public_text(text))

    def test_street_address(self):
        for text in ("12 Elm Street", "For Jane Q Customer of 12 Elm Street", "221B Baker St.", "5 Old Mill Rd",
                     "1600 Pennsylvania Avenue", "9 Sunset Blvd", "3 Kings Court", "77 Old Mill Pond Way",
                     "12 ELM STREET", "4 Privet Drive", "10 Park Ave", "8 Mulberry Ln", "2 Ocean Dr",
                     "100 Grand Boulevard", "31 Spooner Lane", "6 Abbey Road"):
            with self.subTest(text=text):
                self.assertFlags(text, "street_address")
        for text in ("12 artworks", "the 1600 pixel image", "a 4096 by 4096 picture", "5 of 12", "Proof 06 Revised",
                     "The Long Road", "Elm Street", "12 elm street", "Sample Guardian 12", "2 fish on the way",
                     "12 Stars", "The Way of 12 Guardians", "1 Two Three Four Five Street", "12 Streetlights"):
            with self.subTest(text=text):
                self.assertNotIn("street_address", privacy.screen_public_text(text))

    # Realistic public texts (titles, alternative texts, description, version
    # labels) and the sentences the brief names: none may trip any screen, old or new.
    REAL_PUBLIC_TEXTS = (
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
        "The Lamplighter", "The Gardener", "The Courier", "The Harbourer", "The Bright Crown", "The Tinkerer",
        "The Balancer", "The Diver", "The Rambler", "The Mason", "The Stargazer", "The Drifter",
        "The Sample Sentinels series by SAM: one artwork for each sign of the zodiac.",
        "Sample Zodiac Prints", "Sample Sentinels", "SAM", "Art by SAM.",
        "two fish", "Proof 06 Revised", "V31", "a bronze compass against a volcanic sky", "12 artworks",
        "the 1600 pixel image", "May the road rise", "March of the Reapers", "a 4096 by 4096 picture", "5 of 12",
    ) + tuple(f"Test {number:02d}" for number in range(1, 13))

    def test_real_public_texts_are_clean(self):
        for text in self.REAL_PUBLIC_TEXTS:
            with self.subTest(text=text):
                self.assertClean(text)

    def test_ordinary_ids_and_file_names_are_clean(self):
        # Ids and file names become URLs, so the manifest loader screens them too.
        for text in ("sam-v1-aries", "sam-v1-sagittarius", "sample-zodiac-prints", "sam", "sam-mark-gold",
                     "sam-mark-ink", "sam-v1-aries-1600.webp", "sam-v1-aries-480.webp", "sam-mark-gold.webp",
                     "sam-mark-gold.svg", "sample-prints", "sample-01", "sample-12-96.webp", "mark-gold.png", "gold",
                     "gallery/sample-zodiac-prints/sam-v1-aries-1600.webp", "artists/sam/sam-mark-gold.webp",
                     "public/gallery/sample-zodiac-prints/sam-v1-capricorn-960.webp", "v31", "print-12345678"):
            with self.subTest(text=text):
                self.assertClean(text)
        for text, pattern in (("print-123456789", "long_number"), ("print-123456789-1600.webp", "long_number"),
                              ("drop-2026-12-28", "iso_date"), ("my-wallet", "private_word"), ("dob", "private_word"),
                              ("a" * 64, "hex_key"), ("tel-555-123-4567", "phone"), ("born-17-apr-1990", "month_date")):
            with self.subTest(text=text):
                self.assertFlags(text, pattern)

    def test_long_number(self):
        for text in ("3135550199", "call 123456789 now", "id3135550199x", "1" * 30):
            with self.subTest(text=text):
                self.assertFlags(text, "long_number")
        for text in ("12345678", "1234 5678 9012", "4096 by 4096"):
            with self.subTest(text=text):
                self.assertNotIn("long_number", privacy.screen_public_text(text))

    def test_private_words(self):
        for text in ("born on a Tuesday", "Born On the coast", "birthday", "her Birthday gift", "birth date",
                     "birthdate", "birth-day", "date of birth", "Date  of  Birth", "DOB", "dob", "D.O.B.",
                     "dob: unknown", "wallet", "her Wallet", "wallets", "walletAddress", "seed phrase",
                     "SeedPhrase", "seed-phrase", "mnemonic", "Mnemonics", "private key", "privateKey",
                     "private_key", "recovery phrase", "Recovery Phrases"):
            with self.subTest(text=text):
                self.assertFlags(text, "private_word")

    def test_hex_key(self):
        self.assertFlags("ab" * 32, "hex_key")
        self.assertFlags("AB" * 32, "hex_key")
        self.assertFlags("key " + sha("x") + " end", "hex_key")
        self.assertNotIn("hex_key", privacy.screen_public_text("ab" * 31 + "a"))

    def test_required_patterns_from_the_brief(self):
        required = {
            ADDRESS: "algorand_address", "someone@example.org": "email", "http://example.org": "url",
            "https://example.org": "url", "www.example.org": "url", "1990-04-17": "iso_date",
            "4/17/1990": "slash_date", "17.04.1990": "slash_date", "07:45": "clock_time", "7:45 pm": "clock_time",
            "42.3314, -83.0458": "coordinates", "3135550199": "long_number", "born on": "private_word",
            "birthday": "private_word", "date of birth": "private_word", "DOB": "private_word",
            "wallet": "private_word", "seed phrase": "private_word", "mnemonic": "private_word",
            "private key": "private_word", sha("k"): "hex_key",
            # Added for review-1 #3.
            "17 April 1990": "month_date", "April 17, 1990": "month_date", "17 Apr 90": "month_date",
            "7.45pm": "clock_time", "7 45 am": "clock_time", "555-123-4567": "phone", "(555) 123-4567": "phone",
            "+1 555 123 4567": "phone", "+44 20 7946 0958": "phone", "lat 40.7128 lon -74.0060": "coordinates",
            "40.7128 N 74.0060 W": "coordinates", ADDRESS.lower(): "algorand_address",
            "/home/jane/final.png": "file_path", "/Users/jane/final.png": "file_path", "~/final.png": "file_path",
            "C:\\art\\final.png": "file_path", "\\\\host\\share": "file_path", "file:final.png": "file_path",
            "12 Elm Street": "street_address",
        }
        for text, pattern in required.items():
            with self.subTest(pattern=pattern, length=len(text)):
                self.assertFlags(text, pattern)
                self.assertFlags(f"A guardian, {text}, with a scarf.", pattern)

    def test_disguises_are_seen_through(self):
        self.assertFlags("\uff11\uff19\uff19\uff10-\uff10\uff14-\uff11\uff17", "iso_date")       # full-width digits
        self.assertFlags("wal\u200blet", "private_word")                                       # zero-width space
        self.assertFlags("\uff57\uff41\uff4c\uff4c\uff45\uff54", "private_word")               # full-width letters
        self.assertFlags("someone\uff20example.org", "email")                                  # full-width @
        self.assertFlags("\u0663\u0661\u0663\u0665\u0665\u0665\u0660\u0661\u0669\u0669", "long_number")   # Arabic-Indic digits
        self.assertFlags("07\uff1a45", "clock_time")                                           # full-width colon

    def test_answers_with_ids_only(self):
        text = f"{CANARY} born on 1990-04-17 at 07:45, someone@example.org, {ADDRESS}"
        hits = privacy.screen_public_text(text)
        self.assertEqual(["algorand_address", "email", "iso_date", "clock_time", "private_word"], hits)
        self.assertTrue(set(hits) <= set(privacy.PATTERN_IDS))
        self.assertEqual(len(hits), len(set(hits)))

    def test_pattern_ids_are_the_specified_ones(self):
        # Rewritten for review-1 #3: month_date, phone, file_path and street_address were added.
        self.assertEqual(("algorand_address", "email", "url", "iso_date", "slash_date", "month_date", "clock_time",
                          "coordinates", "phone", "long_number", "private_word", "hex_key", "file_path",
                          "street_address"), privacy.PATTERN_IDS)

    def test_empty_text(self):
        self.assertClean("")

    def test_non_string_is_an_error(self):
        for value in (None, 5, b"wallet", ["wallet"]):
            with self.assertRaises(TypeError):
                privacy.screen_public_text(value)

    def test_long_hostile_text_is_screened_in_bounded_time(self):
        started = time.monotonic()
        for text in ("a" * 300_000, "a." * 150_000, "a@" * 150_000, "1:" * 150_000, "-1." * 100_000,
                     "birth" + " " * 300_000, "A2" * 150_000, "x@" + "y" * 300_000, "\u200b" * 300_000,
                     "9" * 8 + " " + "born " * 60_000,
                     "1 " * 150_000, "12 Ab " * 50_000, "+1 22 " * 50_000, "may 1 " * 50_000, "1 may " * 50_000,
                     "N 1 2 " * 50_000, "\\" * 300_000, "lat " * 75_000, "(555) " * 50_000, "/home" * 60_000):
            privacy.screen_public_text(text)
        self.assertLess(time.monotonic() - started, 20)


class OutputTree(unittest.TestCase):
    """Builds a small output folder shaped like the one ``prepare`` writes."""

    images_module = None          # set by subclasses: the module scan_output will import

    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="cozmc-privacy-test-")
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        patcher = mock.patch.dict(sys.modules, {"cozmc_prep.images": self.images_module})
        patcher.start()
        self.addCleanup(patcher.stop)

    def write(self, rel: str, content) -> str:
        path = os.path.join(self.root, *rel.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if isinstance(content, (dict, list)):
            content = json.dumps(content, indent=2, ensure_ascii=False) + "\n"
        with open(path, "wb") as handle:
            handle.write(content if isinstance(content, bytes) else content.encode("utf-8"))
        return path

    def public_image(self) -> bytes:
        return make_png()

    def signature_image(self) -> bytes:
        return make_png()

    def build_clean_tree(self):
        art, mark = self.public_image(), self.signature_image()
        art_uri = "data:image/png;base64," + base64.b64encode(art).decode()
        mark_uri = "data:image/png;base64," + base64.b64encode(mark).decode()
        self.write("PREPARATION.json", {
            "schema": "cozmc-preparation/1", "tool": {"name": "cozmc-artwork-prep", "version": "0.4.0"},
            "python": "3.13.18", "pillow": "13.0.0", "libwebp": "1.5.0", "status": "STARTED",
            "startedAtUtc": "2026-12-28T04:09:11Z", "finishedAtUtc": "2026-12-28T04:10:02.123456+00:00",
            "inputs": {"manifestSha256": sha("manifest"), "source": {"kind": "zip", "sha256": sha("zip"),
                                                                    "bytes": 257812345}},
            "counts": {"artworks": 12}, "outputHashesSha256": sha("hashes"),
            "notes": ["Prepared for review. Not approved for release."]})
        self.write("public/catalog.json", {
            "schema": "cozmc-public-catalog/1", "schemaVersion": 1,
            "collection": {"id": "sample-prints", "name": "Sample Prints", "artist": "TESTER", "artistId": "tester"},
            "signature": {"id": "mark-gold", "src": "/artists/tester/mark-gold.png", "bytes": len(mark),
                          "sha256": hashlib.sha256(mark).hexdigest()},
            "artworks": [{"id": "sample-aries", "sign": "aries", "title": "Sample Guardian 1",
                          "masterSha256": sha("master"), "approvedVersion": "Test 01", "mintStatus": "unknown",
                          "image": {"src": "/gallery/sample-prints/sample-aries-960.png", "width": 960,
                                    "alt": "A generated test pattern of coloured bands."},
                          "variants": [{"src": "/gallery/sample-prints/sample-aries-960.png", "width": 960,
                                        "height": 960, "bytes": 1234567890, "sha256": sha("variant")}]}]})
        self.write("public/gallery/sample-prints/sample-aries-960.png", art)
        self.write("public/artists/tester/mark-gold.png", mark)
        preset = {"format": "cozmc-galaxy-v1", "card": {
            "character": "Sample Guardian 1", "collection": "Sample Prints", "artist": "TESTER",
            "art": "/gallery/sample-prints/sample-aries-960.png", "signature": "/artists/tester/mark-gold.png",
            "foil": 72, "stars": 68, "tilt": 12, "seed": 4294967295, "paused": False, "points": []}}
        self.write("public/presets/sample-aries.json", preset)
        studio = json.loads(json.dumps(preset))
        studio["card"].update(art=art_uri, signature=mark_uri)
        self.write("studio/presets/sample-aries.json", studio)
        self.write("gallery-additions/sample-prints.ts",
                   "import type { GalleryArtwork, GalleryCollection } from '../types'\n"
                   "export const SAMPLE_PRINTS_ARTWORK: GalleryArtwork[] = [\n"
                   '  { id: "sample-aries", collection: "sample-prints", title: "Sample Guardian 1", '
                   'image: { src: "/gallery/sample-prints/sample-aries-960.png", width: 960, alt: "A test pattern." }, '
                   "description: 'Art by TESTER.', visible: true, order: 1 },\n]\n")
        self.write("gallery-additions/sample-prints.json", {"collection": {"id": "sample-prints", "order": 3}})
        self.write("review/issues.json", [
            {"code": "member_unsupported", "severity": "block", "subject": "item_0123456789abcdef",
             "detail": {"name": {"withheld": True, "digest": "9876543210fedcba", "length": 14}}},
            {"code": "signature_carries_metadata", "severity": "info", "subject": "mark-gold.png",
             "detail": {"sha256": hashlib.sha256(mark).hexdigest(), "containers": ["text"]}}])
        self.write("review/ISSUES.md", "# Issues\n\n- block `member_unsupported` item_0123456789abcdef\n"
                                       "- info `signature_carries_metadata` mark-gold.png\n")
        self.write("review/source-hashes.json", {
            "source": {"sha256": sha("zip"), "bytes": 257812345},
            "artworks": [{"id": "sample-aries", "masterSha256": sha("master"), "verified": True,
                          "bytes": 21484331, "width": 4096, "height": 4096}],
            "kit": [{"path": "cozmc-card.js", "sha256": sha("kit")}]})
        self.write("review/status.json", {"artworkApproval": {"state": "reported_approved", "evidence": "record A-1"},
                                          "mintStatus": {"state": "unknown", "evidence": None}})
        self.write("review/output-hashes.json", {"files": [
            {"path": "public/catalog.json", "bytes": 1234, "sha256": sha("catalog")}]})

    def scan(self, **options):
        return privacy.scan_output(self.root, **options)

    def assertFinding(self, findings, path, kind, pattern):
        self.assertIn({"path": path, "kind": kind, "pattern": pattern}, findings)


class ScanOutput(OutputTree):
    images_module = standin_images()

    def test_clean_tree_has_no_findings(self):
        self.build_clean_tree()
        self.assertEqual([], self.scan())
        self.assertEqual([], self.scan(canaries=[CANARY, "someone@example.org"]))

    def test_empty_folder(self):
        self.assertEqual([], self.scan())

    def test_finding_shape(self):
        self.write("review/notes.txt", "mail someone@example.org")
        findings = self.scan()
        self.assertEqual([{"path": "review/notes.txt", "kind": "text", "pattern": "email"}], findings)

    def test_canary_in_a_path(self):
        self.build_clean_tree()
        self.write("review/Quillon Vandersloot/notes.txt", "nothing here")
        findings = self.scan(canaries=[CANARY])
        self.assertEqual({"path", "kind", "pattern"}, set(findings[0]))
        self.assertEqual([("path", "canary"), ("path", "canary")], [(f["kind"], f["pattern"]) for f in findings])
        for finding in findings:
            self.assertRegex(finding["path"], r"^item_[0-9a-f]{16}$")

    def test_canary_in_a_file_name_is_matched_without_regard_to_case(self):
        # Moved out of public/ for review-1 #9: a .txt file there is now a finding of its own.
        self.write("review/QUILLON VANDERSLOOT.txt", "x")
        findings = self.scan(canaries=[CANARY])
        self.assertEqual([("path", "canary")], [(f["kind"], f["pattern"]) for f in findings])

    def test_canary_in_a_json_value(self):
        self.build_clean_tree()
        self.write("public/extra.json", {"collection": {"note": ["for quillon vandersloot, with thanks"]}})
        self.assertEqual([{"path": "public/extra.json", "kind": "bytes", "pattern": "canary"},
                          {"path": "public/extra.json", "kind": "text", "pattern": "canary"}],
                         self.scan(canaries=[CANARY]))

    def test_canary_in_a_json_key(self):
        self.write("review/extra.json", {CANARY.upper(): 1})
        self.assertFinding(self.scan(canaries=[CANARY]), "review/extra.json", "text", "canary")

    def test_canary_hidden_by_json_escapes(self):
        escaped = "".join(f"\\u{ord(ch):04x}" for ch in CANARY)
        self.write("review/extra.json", '{"note": "%s"}' % escaped)
        self.assertEqual([{"path": "review/extra.json", "kind": "text", "pattern": "canary"}],
                         self.scan(canaries=[CANARY]))

    def test_canary_as_a_json_number(self):
        self.write("review/extra.json", {"value": 3135550199})
        self.assertEqual([], self.scan())                      # outside public/, numbers are not pattern-screened
        self.assertEqual([{"path": "review/extra.json", "kind": "bytes", "pattern": "canary"}],
                         self.scan(canaries=["3135550199"]))

    def test_canary_in_a_ts_file(self):
        self.build_clean_tree()
        self.write("gallery-additions/sample-prints.ts", "export const X = { title: 'For Quillon VANDERSLOOT' }\n")
        self.assertEqual([{"path": "gallery-additions/sample-prints.ts", "kind": "bytes", "pattern": "canary"},
                          {"path": "gallery-additions/sample-prints.ts", "kind": "text", "pattern": "canary"}],
                         self.scan(canaries=[CANARY]))

    def test_canary_in_png_text_chunk_under_public(self):
        self.build_clean_tree()
        self.write("public/gallery/sample-prints/sample-aries-960.png", make_png({"Author": CANARY}))
        self.assertEqual(
            [{"path": "public/gallery/sample-prints/sample-aries-960.png", "kind": "bytes", "pattern": "canary"},
             {"path": "public/gallery/sample-prints/sample-aries-960.png", "kind": "image", "pattern": "not_bare"}],
            self.scan(canaries=[CANARY]))

    def test_canary_in_signature_metadata_is_still_caught(self):
        # Independent review, R1: signature files used to be excused from the bare check.
        self.build_clean_tree()
        self.write("public/artists/tester/mark-gold.png", make_png({"Author": CANARY.lower()}))
        self.assertEqual([{"path": "public/artists/tester/mark-gold.png", "kind": "bytes", "pattern": "canary"},
                          {"path": "public/artists/tester/mark-gold.png", "kind": "image", "pattern": "not_bare"}],
                         self.scan(canaries=[CANARY]))

    def test_canary_as_utf16_in_a_binary_file(self):
        for encoding in ("utf-16-le", "utf-16-be"):
            with self.subTest(encoding=encoding):
                self.write("review/blob.bin", b"\x00\x01" + CANARY.upper().encode(encoding) + b"\xff")
                self.assertEqual([{"path": "review/blob.bin", "kind": "bytes", "pattern": "canary"}],
                                 self.scan(canaries=[CANARY]))

    def test_canary_inside_an_embedded_image(self):
        uri = "data:image/png;base64," + base64.b64encode(make_png({"Author": CANARY})).decode()
        self.write("studio/presets/sample.json", {"card": {"art": uri}})
        self.assertNotIn(CANARY.encode(), uri.encode())         # invisible to a plain byte search
        self.assertEqual([{"path": "studio/presets/sample.json", "kind": "embedded", "pattern": "canary"},
                          {"path": "studio/presets/sample.json", "kind": "embedded", "pattern": "not_bare"}],
                         self.scan(canaries=[CANARY]))

    def test_embedded_data_must_be_the_image_it_claims(self):
        smuggled = base64.b64encode(b"born on 1990-04-17, someone@example.org").decode()
        self.write("studio/presets/sample.json", {"card": {"art": "data:image/png;base64," + smuggled}})
        self.assertEqual([{"path": "studio/presets/sample.json", "kind": "embedded", "pattern": "type_mismatch"}],
                         self.scan())

    def test_malformed_data_uri_is_screened_as_text(self):
        self.write("studio/presets/sample.json", {"card": {"art": "data:image/png;base64,1990-04-17"}})
        self.assertFinding(self.scan(), "studio/presets/sample.json", "text", "iso_date")
        self.write("studio/presets/sample.json", {"card": {"art": "data:text/plain;base64," + "QUJD" * 20,
                                                           "note": "data:image/png;base64,QUJ"}})
        self.assertEqual([], [f for f in self.scan() if f["kind"] == "embedded"])

    def test_findings_never_contain_the_matched_text(self):
        self.build_clean_tree()
        secrets = [CANARY, "someone@example.org", "1990-04-17", ADDRESS, "3135550199"]
        self.write("public/Quillon Vandersloot 1990-04-17.json", {"mail": "someone@example.org", "to": ADDRESS})
        self.write("review/notes 3135550199.md", f"{CANARY} born on 1990-04-17 at 07:45, wallet {ADDRESS}")
        self.write("gallery-additions/extra.ts", f"// {CANARY} someone@example.org 3135550199\n")
        findings = self.scan(canaries=secrets)
        self.assertGreater(len(findings), 10)
        text = json.dumps(findings).casefold()
        for secret in secrets + ["quillon", "vandersloot", "example.org", "07:45"]:
            self.assertNotIn(secret.casefold(), text)
        for finding in findings:
            self.assertEqual({"path", "kind", "pattern"}, set(finding))

    def test_path_patterns(self):
        cases = {"review/1990-04-17/notes.bin": "iso_date", "review/someone@example.org.bin": "email",
                 "public/wallet-export.bin": "private_word", "review/3135550199.bin": "long_number",
                 f"review/{ADDRESS}.bin": "algorand_address", f"review/{sha('x')}.bin": "hex_key"}
        for rel, pattern in cases.items():
            self.write(rel, b"x")
        found = {(f["kind"], f["pattern"]) for f in self.scan()}
        for pattern in cases.values():
            self.assertIn(("path", pattern), found)
        for finding in self.scan():
            self.assertRegex(finding["path"], r"^item_[0-9a-f]{16}$")

    def test_empty_folder_with_a_private_name_is_reported(self):
        os.makedirs(os.path.join(self.root, "review", "born on 1990-04-17"))
        self.assertEqual({("path", "iso_date"), ("path", "private_word")},
                         {(f["kind"], f["pattern"]) for f in self.scan()})

    def test_unprintable_path_is_named_by_digest(self):
        self.write("review/notes\n.txt", "nothing")
        self.write("review/caf\u00e9.txt", "nothing")
        self.write("review/both.txt", "mail someone@example.org")
        os.rename(os.path.join(self.root, "review", "both.txt"), os.path.join(self.root, "review", "bo\x1bth.txt"))
        # A trailing line break is the case a "$"-anchored safe-name pattern lets through.
        self.write("review/tail.txt", "mail someone@example.org")
        os.rename(os.path.join(self.root, "review", "tail.txt"), os.path.join(self.root, "review", "tail.txt\n"))
        findings = self.scan()
        self.assertEqual(2, len(findings))
        for finding in findings:
            self.assertRegex(finding["path"], r"^item_[0-9a-f]{16}$")

    def test_text_patterns_in_each_text_type(self):
        samples = {"a.json": '{"note": "mail someone@example.org"}', "a.ts": "// someone@example.org",
                   "a.md": "someone@example.org", "a.txt": "someone@example.org", "a.svg": "<svg>someone@example.org</svg>",
                   "a.html": "<p>someone@example.org</p>", "a.js": "// someone@example.org",
                   "a.mjs": "// someone@example.org", "a.css": "/* someone@example.org */",
                   "A.JSON": '{"note": "mail someone@example.org"}', "b.MD": "someone@example.org",
                   "c.txt.": "someone@example.org", "d.md ": "someone@example.org",
                   "e.json. .": '{"note": "mail someone@example.org"}'}
        for name, content in samples.items():
            self.write(f"review/{name}", content)
        findings = self.scan()
        self.assertEqual(len(samples), len(findings))
        self.assertEqual({("text", "email")}, {(f["kind"], f["pattern"]) for f in findings})
        self.assertLessEqual({"review/a.json", "review/a.css", "review/A.JSON", "review/c.txt."},
                             {f["path"] for f in findings})

    def test_every_pattern_is_applied_to_text(self):
        samples = {"algorand_address": ADDRESS, "email": "someone@example.org", "url": "https://example.org",
                   "iso_date": "1990-04-17", "slash_date": "4/17/1990", "clock_time": "07:45",
                   "coordinates": "42.3314, -83.0458", "long_number": "3135550199", "private_word": "seed phrase",
                   "hex_key": "g" + sha("x") + "g", "month_date": "17 April 1990", "phone": "(555) 123-4567",
                   "file_path": "/home/jane/final.png", "street_address": "12 Elm Street"}
        self.assertEqual(set(privacy.PATTERN_IDS), set(samples))
        for pattern, text in samples.items():
            self.write(f"review/{pattern}.md", f"note: {text}\n")
            self.write(f"review/{pattern}.json", {"note": text})
        found = {(f["path"], f["pattern"]) for f in self.scan()}
        for pattern in samples:
            self.assertIn((f"review/{pattern}.md", pattern), found)
            self.assertIn((f"review/{pattern}.json", pattern), found)

    def test_binary_files_are_not_screened_as_text(self):
        self.write("review/blob.bin", b"someone@example.org 1990-04-17")
        self.assertEqual([], self.scan())

    def test_hash_exemption_is_by_key_name_and_exact_shape(self):
        value = sha("x")
        self.write("review/a.json", {"sha256": value, "masterSha256": value, "vectorSha256": value,
                                     "files": [{"sha256": value}]})
        self.assertEqual([], self.scan())
        for name, document in {
            # Rewritten for review-1 #9e: an upper-case hash used to be exempt. The tool writes lower case.
            "upper-case": {"vectorSha256": value.upper()}, "mixed-case": {"sha256": value.replace("a", "A")},
            "wrong-key": {"note": value}, "list-under-key": {"sha256": [value]},
            "longer": {"sha256": value + "00"}, "padded": {"sha256": " " + value},
            "not-a-hash": {"sha256": "born on 1990-04-17"}, "key-prefix-only": {"sha256Note": value},
            "as-key": {value: 1},
        }.items():
            with self.subTest(case=name):
                self.write("review/a.json", document)
                self.assertTrue(self.scan(), name)

    def test_timestamp_exemption_is_by_key_name_and_exact_shape(self):
        self.write("PREPARATION.json", {"startedAtUtc": "2026-12-28T04:09:11Z",
                                        "finishedAtUtc": "2026-12-28T04:09:11.250+00:00"})
        self.assertEqual([], self.scan())
        for name, document in {
            "wrong-key": {"started": "2026-12-28T04:09:11Z"}, "local-time": {"startedAtUtc": "2026-12-28T04:09:11"},
            "other-zone": {"startedAtUtc": "2026-12-28T04:09:11+02:00"},
            "extra-text": {"startedAtUtc": "born 1990-04-17T07:45:00Z"},
            "date-only": {"startedAtUtc": "1990-04-17"},
        }.items():
            with self.subTest(case=name):
                self.write("PREPARATION.json", document)
                self.assertTrue(self.scan(), name)

    def test_digest_tokens_are_not_long_numbers_but_sixteen_digits_are(self):
        self.write("review/issues.json", {"subject": "item_0123456789abcdef", "digest": "123456789012345f"})
        self.write("review/ISSUES.md", "item_0123456789abcdef and key_123456789012345f\n")
        self.assertEqual([], self.scan())
        self.write("review/ISSUES.md", "card 4111111111111111\n")
        self.assertFinding(self.scan(), "review/ISSUES.md", "text", "long_number")
        self.write("review/ISSUES.md", "x0123456789abcdef and 0123456789abcdef0\n")       # not standing alone
        self.assertFinding(self.scan(), "review/ISSUES.md", "text", "long_number")

    def test_duplicate_json_keys_cannot_hide_a_value(self):
        self.write("review/a.json", '{"note": "mail someone@example.org", "note": "fine"}')
        self.assertEqual([{"path": "review/a.json", "kind": "text", "pattern": "email"}], self.scan())

    def test_invalid_json_is_reported_and_scanned_as_text(self):
        self.write("review/a.json", '{"sha256": "%s", "note": "someone@example.org"' % sha("x"))
        found = {(f["kind"], f["pattern"]) for f in self.scan()}
        self.assertEqual({("text", "invalid_json"), ("text", "email"), ("text", "hex_key")}, found - {("text", "long_number")})

    def test_deeply_nested_json_is_reported_not_crashed_on(self):
        self.write("review/a.json", "[" * 200_000 + "]" * 200_000)
        self.assertFinding(self.scan(), "review/a.json", "text", "invalid_json")

    def test_text_that_is_not_utf8(self):
        self.write("review/a.md", "mail someone@example.org".encode("utf-16"))
        self.assertFinding(self.scan(), "review/a.md", "text", "not_utf8")
        self.write("review/a.md", b"caf\xe9 someone@example.org")
        found = {(f["kind"], f["pattern"]) for f in self.scan()}
        self.assertEqual({("text", "not_utf8"), ("text", "email")}, found)

    def test_svg_namespace_is_not_a_link_but_other_addresses_are(self):
        # Moved out of public/ for review-1 #9d: an .svg file there is now a finding of its own.
        self.write("studio/mark.svg", '<svg xmlns="http://www.w3.org/2000/svg"></svg>')
        self.assertEqual([], self.scan())
        self.write("studio/mark.svg",
                   '<svg xmlns="http://www.w3.org/2000/svg"><a href="https://example.org"/></svg>')
        self.assertFinding(self.scan(), "studio/mark.svg", "text", "url")
        self.write("studio/mark.svg", '<svg xmlns="http://www.w3.org/2000/svg/evil"></svg>')
        self.assertFinding(self.scan(), "studio/mark.svg", "text", "url")
        # The exemption is for SVG files only.
        self.write("review/a.html", '<svg xmlns="http://www.w3.org/2000/svg"></svg>')
        self.assertFinding(self.scan(), "review/a.html", "text", "url")

    def test_public_image_must_be_bare(self):
        self.write("public/gallery/sample/a.png", make_png({"Comment": "made with a tool"}))
        self.assertEqual([{"path": "public/gallery/sample/a.png", "kind": "image", "pattern": "not_bare"}], self.scan())

    def test_bare_public_image_is_clean(self):
        self.write("public/gallery/sample/a.png", make_png())
        self.assertEqual([], self.scan())

    def test_bare_check_covers_all_of_public_signatures_included(self):
        marked = make_png({"Comment": "made with a tool"})
        for rel in ("public/a.png", "public/presets/a.png", "public/artistsx/a.png", "public/gallery/artists/a.png",
                    "PUBLIC/gallery/b.png"):
            self.write(rel, marked)
        self.write("public/artists/tester/mark.png", marked)       # a signature is published like the rest
        self.write("review/a.png", marked)                          # not public
        self.write("artists/a.png", marked)                         # not public
        flagged = sorted(f["path"] for f in self.scan() if f["pattern"] == "not_bare")
        self.assertEqual(sorted(["public/a.png", "public/presets/a.png", "public/artistsx/a.png",
                                 "public/gallery/artists/a.png", "PUBLIC/gallery/b.png",
                                 "public/artists/tester/mark.png"]), flagged)

    def test_image_is_recognised_by_content_not_extension(self):
        # Rewritten for review-1 #9d: a .bin file under public/ is also reported for its type.
        self.write("public/gallery/sample/a.bin", make_png({"Comment": "made with a tool"}))
        self.assertEqual([{"path": "public/gallery/sample/a.bin", "kind": "image", "pattern": "not_bare"},
                          {"path": "public/gallery/sample/a.bin", "kind": "unexpected_file_type", "pattern": "extension"}],
                         self.scan())

    def test_public_file_with_image_extension_that_is_not_an_image(self):
        self.write("public/gallery/sample/a.webp", b"not an image at all")
        self.assertEqual([{"path": "public/gallery/sample/a.webp", "kind": "image", "pattern": "image_unrecognized"}],
                         self.scan())

    def test_public_dir_option(self):
        self.write("site/gallery/a.png", make_png({"Comment": "made with a tool"}))
        self.assertEqual([], self.scan())
        self.assertEqual([{"path": "site/gallery/a.png", "kind": "image", "pattern": "not_bare"}],
                         self.scan(public_dir="site"))
        self.assertEqual(self.scan(public_dir="site"), self.scan(public_dir="site/"))

    @unittest.skipUnless(hasattr(os, "symlink"), "needs symbolic links")
    def test_links_are_reported_and_never_followed(self):
        outside = tempfile.mkdtemp(prefix="cozmc-privacy-outside-")
        self.addCleanup(shutil.rmtree, outside, ignore_errors=True)
        with open(os.path.join(outside, "secret.txt"), "w") as handle:
            handle.write(f"{CANARY} someone@example.org")
        os.makedirs(os.path.join(self.root, "review"))
        os.symlink(os.path.join(outside, "secret.txt"), os.path.join(self.root, "review", "link.txt"))
        os.symlink(outside, os.path.join(self.root, "review", "folder"))
        os.symlink(os.path.join(outside, "absent"), os.path.join(self.root, "review", "dangling.txt"))
        self.assertEqual([{"path": "review/dangling.txt", "kind": "file", "pattern": "symlink"},
                          {"path": "review/folder", "kind": "file", "pattern": "symlink"},
                          {"path": "review/link.txt", "kind": "file", "pattern": "symlink"}],
                         self.scan(canaries=[CANARY]))

    @unittest.skipUnless(hasattr(os, "mkfifo"), "needs named pipes")
    def test_special_file_is_reported_without_reading_it(self):
        os.makedirs(os.path.join(self.root, "review"))
        os.mkfifo(os.path.join(self.root, "review", "pipe.txt"))
        started = time.monotonic()
        self.assertEqual([{"path": "review/pipe.txt", "kind": "file", "pattern": "special_file"}], self.scan())
        self.assertLess(time.monotonic() - started, 5)

    def test_root_must_be_a_real_folder(self):
        with self.assertRaises(PrepError) as raised:
            privacy.scan_output(os.path.join(self.root, "absent"))
        self.assertEqual("scan_root_not_directory", raised.exception.code)
        path = self.write("file.txt", "x")
        with self.assertRaises(PrepError):
            privacy.scan_output(path)
        if hasattr(os, "symlink"):
            link = self.root + "-link"
            os.symlink(self.root, link)
            self.addCleanup(os.unlink, link)
            with self.assertRaises(PrepError):
                privacy.scan_output(link)

    def test_accepts_a_path_object(self):
        import pathlib
        self.build_clean_tree()
        self.assertEqual([], privacy.scan_output(pathlib.Path(self.root)))

    def test_canaries_must_be_real_strings(self):
        for bad in ([""], ["   "], [None], [b"bytes"], [5]):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    self.scan(canaries=bad)

    def test_non_ascii_canary(self):
        self.write("review/a.txt", "for ZO\u00cb \u00c5STR\u00d6M")
        self.write("review/b.bin", "zo\u00eb \u00e5str\u00f6m".encode("utf-8"))
        found = {(f["path"], f["kind"]) for f in self.scan(canaries=["Zo\u00eb \u00c5str\u00f6m"])}
        self.assertIn(("review/a.txt", "text"), found)
        self.assertIn(("review/b.bin", "bytes"), found)

    def test_findings_are_sorted_and_unique(self):
        self.write("review/b.md", "someone@example.org other@example.org 1990-04-17 1991-05-18")
        self.write("review/a.md", "someone@example.org")
        findings = self.scan()
        self.assertEqual([("review/a.md", "email"), ("review/b.md", "email"), ("review/b.md", "iso_date")],
                         [(f["path"], f["pattern"]) for f in findings])

    def test_scan_writes_nothing(self):
        self.build_clean_tree()
        before = sorted((folder, sorted(names)) for folder, _, names in os.walk(self.root))
        self.scan(canaries=[CANARY])
        self.assertEqual(before, sorted((folder, sorted(names)) for folder, _, names in os.walk(self.root)))

    def test_large_embedded_image_is_scanned_quickly(self):
        # A Studio preset carries megabytes of base64; the scan must not crawl over it pattern by pattern.
        payload = make_png() + os.urandom(3_000_000)
        uri = "data:image/png;base64," + base64.b64encode(payload).decode()
        self.write("studio/presets/big.json", {"card": {"art": uri, "signature": uri}})
        started = time.monotonic()
        self.assertEqual([], self.scan(canaries=[CANARY]))
        self.assertLess(time.monotonic() - started, 15)


class ScanExemptionsForPreparedOutput(OutputTree):
    """Exemptions the pipeline needs: private approval references, name digests, a verified asset id.
    Each is narrow; a canary is found under every one of them."""
    images_module = standin_images()

    EVIDENCE = ("Handoff README (SHA-256 " + "ab" * 32 + "), dated 2026-12-27 at 07:45, see "
                "https://example.org/record or someone@example.org")

    def test_evidence_is_not_pattern_screened_in_the_private_folder(self):
        self.write("review/status.json", {"collection": {"artworkApproval": {"state": "approved",
                                                                             "evidence": self.EVIDENCE}}})
        self.assertEqual([], self.scan())

    def test_evidence_is_screened_everywhere_else(self):
        for rel in ("public/catalog.json", "studio/presets/a.json", "gallery-additions/a.json", "status.json",
                    "reviews/status.json", "Review/status.json"):
            with self.subTest(rel=rel):
                shutil.rmtree(self.root)
                os.mkdir(self.root)
                self.write(rel, {"evidence": self.EVIDENCE})
                patterns = {finding["pattern"] for finding in self.scan()}
                self.assertLessEqual({"hex_key", "iso_date", "clock_time", "url", "email"}, patterns)

    def test_only_the_evidence_key_is_exempt(self):
        for key in ("Evidence", "evidenceNote", "note", "state"):
            with self.subTest(key=key):
                self.write("review/status.json", {key: self.EVIDENCE})
                self.assertIn("iso_date", {finding["pattern"] for finding in self.scan()})
                os.remove(os.path.join(self.root, "review", "status.json"))

    def test_evidence_list_items_are_screened(self):
        self.write("review/status.json", {"evidence": [self.EVIDENCE]})
        self.assertIn("iso_date", {finding["pattern"] for finding in self.scan()})

    def test_evidence_in_private_text_files_is_screened(self):
        self.write("review/ISSUES.md", "evidence: " + self.EVIDENCE)
        self.assertIn("iso_date", {finding["pattern"] for finding in self.scan()})

    def test_canary_inside_evidence_is_found(self):
        self.write("review/status.json", {"evidence": "approved by " + CANARY})
        self.assertEqual([{"path": "review/status.json", "kind": "bytes", "pattern": "canary"},
                          {"path": "review/status.json", "kind": "text", "pattern": "canary"}],
                         self.scan(canaries=[CANARY]))

    def test_private_folder_can_be_named(self):
        self.write("notes/status.json", {"evidence": self.EVIDENCE})
        self.assertEqual([], self.scan(private_dir="notes"))
        self.assertNotEqual([], self.scan())

    def test_all_digit_name_digest_is_exempt_only_under_a_digest_key(self):
        digits = "1234567890123456"
        self.write("review/a.json", {"nameDigest": digits, "name_digest": digits, "digest": digits})
        self.assertEqual([], self.scan())
        self.write("review/b.json", {"note": digits})
        self.assertEqual([{"path": "review/b.json", "kind": "text", "pattern": "long_number"}], self.scan())

    def test_digest_key_does_not_excuse_other_shapes(self):
        for value in ("12345678901234567", "123456789", "1234567890123456 and 3135550199", "ABCDEF0123456789" * 4):
            with self.subTest(value=value):
                self.write("review/a.json", {"nameDigest": value})
                self.assertNotEqual([], self.scan())

    def test_the_tools_own_fixed_texts_carry_nothing_the_scan_flags(self):
        # No exemption exists for the tool's own sentences: they must simply be clean, wherever written.
        for limits in (studio.DOCUMENTED, dataclasses.replace(studio.DOCUMENTED, note=studio._DETECTED_NOTE)):
            self.assertEqual([], privacy.screen_public_text(limits.note))
            self.write("PREPARATION.json", {"inputs": {"studioLimits": {"source": limits.source, "note": limits.note}}})
            self.write("review/source-hashes.json", {"studioLimits": {"note": limits.note}})
            self.assertEqual([], self.scan())
        self.write("review/a.json", {"note": "Read from the built Studio on 28 Dec 2026."})
        self.assertEqual([{"path": "review/a.json", "kind": "text", "pattern": "month_date"}], self.scan())

    def test_verified_asset_id_line_in_gallery_additions(self):
        body = '[\n  {\n    "id": "sample-aries",\n    "asaId": 3135550199,\n    "order": 1\n  }\n]\n'
        self.write("gallery-additions/sample-prints.ts", "export const A: GalleryArtwork[] = " + body)
        self.assertEqual([], self.scan())
        self.assertEqual([{"path": "gallery-additions/sample-prints.ts", "kind": "bytes", "pattern": "canary"}],
                         self.scan(canaries=["3135550199"]))

    def test_asset_id_exemption_is_one_exact_line_in_ts_files_only(self):
        cases = [
            ("gallery-additions/a.ts", '  "other": 3135550199,\n'),
            ("gallery-additions/a.ts", '  "asaId": 3135550199, "x": 3135550198\n'),
            ("gallery-additions/a.ts", '  "asaId": "3135550199",\n'),
            ("gallery-additions/a.ts", '  // "asaId": 3135550199,\n'),
            ("gallery-additions/a.ts", '  "asaId": 12345678901234567,\n'),
            ("review/ISSUES.md", '  "asaId": 3135550199,\n'),
            ("gallery-additions/a.txt", '  "asaId": 3135550199,\n'),
            # Added for review-1 #9c: the same line in a .ts file anywhere else is a long number.
            ("a.ts", '  "asaId": 3135550199,\n'),
            ("studio/a.ts", '  "asaId": 3135550199,\n'),
            ("review/a.ts", '  "asaId": 3135550199,\n'),
            ("Gallery-Additions/a.ts", '  "asaId": 3135550199,\n'),
            ("other/gallery-additions/a.ts", '  "asaId": 3135550199,\n'),
        ]
        for rel, text in cases:
            with self.subTest(rel=rel, text=text):
                shutil.rmtree(self.root)
                os.mkdir(self.root)
                self.write(rel, text)
                self.assertEqual([{"path": rel, "kind": "text", "pattern": "long_number"}], self.scan())


class PublicFolderRules(OutputTree):
    """What only the public folder is held to (review-1 #9): no private key names, no long numbers
    outside the fields that carry one by design, and no file type the tool does not write."""
    images_module = standin_images()

    def kinds(self, **options):
        return sorted((finding["kind"], finding["pattern"]) for finding in self.scan(**options))

    def test_private_key_name_in_public_json(self):
        for key in ("bornAtUtc", "privateKeySha256", "walletAddress", "owner", "birthDate", "email", "Latitude",
                    "time_zone"):
            with self.subTest(key=key):
                self.write("public/x.json", {"collection": [{key: None}]})
                self.assertIn(("private_key", "key_name"), self.kinds())
        # The exemptions by key shape do not excuse the key itself.
        self.write("public/x.json", {"bornAtUtc": "1990-04-17T07:45:00Z"})
        self.assertEqual([("private_key", "key_name")], self.kinds())
        self.write("public/x.json", {"ownerSha256": sha("x")})
        self.assertEqual([("private_key", "key_name")], self.kinds())
        self.assertEqual([{"path": "public/x.json", "kind": "private_key", "pattern": "key_name"}], self.scan())

    def test_private_key_name_is_a_public_folder_rule(self):
        for rel in ("review/status.json", "studio/presets/a.json", "gallery-additions/a.json", "PREPARATION.json"):
            with self.subTest(rel=rel):
                self.write(rel, {"owner": None, "holderCount": 2})
                self.assertEqual([], self.scan())
                os.remove(os.path.join(self.root, *rel.split("/")))
        self.write("PUBLIC/x.json", {"owner": None})         # case is ignored for "is it public"
        self.assertEqual([("private_key", "key_name")], self.kinds())
        os.remove(os.path.join(self.root, "PUBLIC", "x.json"))
        self.write("site/x.json", {"owner": None})
        self.assertEqual([], self.scan())
        self.assertEqual([("private_key", "key_name")], self.kinds(public_dir="site"))

    def test_ordinary_public_keys_are_not_private(self):
        keys = ("schema", "schemaVersion", "collection", "id", "name", "series", "version", "kind", "artist",
                "artistId", "signature", "src", "mediaType", "width", "height", "bytes", "sha256", "holo", "format",
                "effects", "foil", "stars", "tilt", "artworks", "sign", "title", "cardLabel", "masterSha256",
                "approvedVersion", "mintStatus", "faces", "image", "alt", "smaller", "variants", "card", "character",
                "art", "nebula", "twinkle", "energy", "flow", "pulse", "seed", "paused", "points")
        self.write("public/x.json", {key: None for key in keys})
        self.assertEqual([], self.scan())

    def test_long_number_in_public_json(self):
        for document in ({"n": 19900417074500}, {"n": 123456789}, {"n": -123456789}, {"list": [123456789]},
                         {"a": {"b": [{"c": 3135550199}]}}, [3135550199], 3135550199, {"n": 1990041707.45},
                         {"n": 19900417074500.0}, {"seed": 1990041707.45}):
            with self.subTest(document=document):
                self.write("public/x.json", json.dumps(document))
                self.assertEqual([{"path": "public/x.json", "kind": "text", "pattern": "long_number"}], self.scan())

    def test_shorter_numbers_and_other_values_in_public_json(self):
        self.write("public/x.json", {"n": 12345678, "m": -12345678, "f": 0.25, "g": 1234567.5, "t": True, "u": None,
                                     "e": 1e300, "list": [480, 720, 960, 1600]})
        self.assertEqual([], self.scan())

    def test_long_number_is_expected_under_exactly_five_keys(self):
        self.write("public/x.json", {"seed": 4294967295, "bytes": 1234567890, "width": 123456789, "height": 123456789,
                                     "asaId": 3135550199, "nested": [{"seed": 4294967295}]})
        self.assertEqual([], self.scan())
        for key in ("Seed", "seeds", "seedValue", "byteCount", "BYTES", "asaid", "assetId", "n", "order"):
            with self.subTest(key=key):
                self.write("public/x.json", {key: 4294967295})
                self.assertEqual([("text", "long_number")], self.kinds())
        # Directly under the key only: a list or an object under it is not the field itself.
        self.write("public/x.json", {"seed": [4294967295]})
        self.assertEqual([("text", "long_number")], self.kinds())
        self.write("public/x.json", {"bytes": {"n": 4294967295}})
        self.assertEqual([("text", "long_number")], self.kinds())

    def test_numbers_are_screened_in_the_public_folder_only(self):
        for rel in ("review/source-hashes.json", "studio/presets/a.json", "gallery-additions/a.json",
                    "PREPARATION.json"):
            with self.subTest(rel=rel):
                self.write(rel, {"n": 19900417074500, "psnr": 27.123456789012})
                self.assertEqual([], self.scan())

    def test_number_too_long_to_parse_is_reported(self):
        self.write("public/x.json", '{"n": ' + "9" * 5000 + "}")
        found = set(self.kinds())
        self.assertLessEqual({("text", "invalid_json"), ("text", "long_number")}, found)

    def test_unexpected_file_type_under_public(self):
        samples = ("public/x.svg", "public/x.html", "public/x.txt", "public/x.csv", "public/x.xml", "public/x.yaml",
                   "public/x", "public/x.tsx", "public/x.ts", "public/x.md", "public/x.js", "public/x.webmanifest",
                   "public/x.json5", "public/gallery/sample/a.jpg", "public/artists/tester/mark.svg",
                   "public/presets/a.jsonl", "public/.hidden", "PUBLIC/x.txt", "public/x.png.bak")
        for rel in samples:
            with self.subTest(rel=rel):
                shutil.rmtree(self.root)
                os.mkdir(self.root)
                self.write(rel, "nothing")
                self.assertIn({"path": rel, "kind": "unexpected_file_type", "pattern": "extension"}, self.scan())

    def test_expected_file_types_under_public(self):
        self.write("public/catalog.json", {"schemaVersion": 1})
        self.write("public/presets/a.JSON", {"format": "cozmc-galaxy-v1"})
        self.write("public/gallery/sample/a.png", make_png())
        self.write("public/gallery/sample/b.PNG", make_png())
        self.write("public/artists/tester/mark.png", make_png())
        self.assertEqual([], self.scan())
        # A .webp name does not excuse the content: it must be an image.
        self.write("public/gallery/sample/c.webp", b"nothing")
        self.assertEqual([("image", "image_unrecognized")], self.kinds())

    def test_file_type_rule_is_for_the_public_folder_only(self):
        for rel in ("review/ISSUES.md", "gallery-additions/a.ts", "studio/a.txt", "notes.txt", "publicity/a.txt",
                    "review/public/a.txt"):
            self.write(rel, "nothing")
        self.assertEqual([], self.scan())
        self.write("site/a.txt", "nothing")
        self.assertEqual([("unexpected_file_type", "extension")], self.kinds(public_dir="site"))

    def test_unexpected_file_is_still_screened(self):
        self.write("public/x.html", '<img src="https://example.org/t.png">')
        self.write("public/x.svg", '<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>')
        self.assertEqual([("text", "url"), ("unexpected_file_type", "extension"), ("unexpected_file_type", "extension")],
                         self.kinds())

    def test_folders_under_public_are_not_files(self):
        os.makedirs(os.path.join(self.root, "public", "gallery", "sample.d"))
        self.assertEqual([], self.scan())


class ScanFiles(OutputTree):
    """scan_files answers for files that are not written yet exactly as scan_output answers for the
    same files in a folder."""
    images_module = standin_images()

    def files(self) -> dict:
        found = {}
        for folder, _, names in os.walk(self.root):
            for name in names:
                full = os.path.join(folder, name)
                with open(full, "rb") as handle:
                    found[os.path.relpath(full, self.root).replace(os.sep, "/")] = handle.read()
        return found

    def assertSame(self, **options):
        on_disk = privacy.scan_output(self.root, **options)
        self.assertEqual(on_disk, privacy.scan_files(self.files(), **options))
        return on_disk

    def marked_image(self) -> bytes:
        return make_png({"Author": CANARY})

    def build_dirty_tree(self):
        self.build_clean_tree()
        marked = self.marked_image()
        self.write("public/gallery/sample-prints/sample-aries-480.png", marked)                 # metadata + canary bytes
        self.write("public/artists/tester/mark-ink.png", marked)                                # canary in a signature
        self.write("public/gallery/drop-2026-12-28/a.png", self.public_image())                 # a folder name that is a date
        self.write("public/gallery/sample-prints/not-an-image.webp", b"nothing")
        self.write("public/notes.txt", "call (555) 123-4567")
        self.write("public/extra.json", {"owner": None, "n": 3135550199, "seed": 4294967295, "to": ADDRESS.lower(),
                                         "vectorSha256": sha("x").upper()})
        self.write("public/broken.json", '{"note": "someone@example.org"')
        self.write("studio/presets/embedded.json", {"card": {
            "art": "data:image/png;base64," + base64.b64encode(marked).decode(),
            "signature": "data:image/png;base64," + base64.b64encode(b"born on 1990-04-17").decode()}})
        self.write("studio/a.ts", '  "asaId": 3135550199,\n')
        self.write("gallery-additions/sample-prints.ts", '  "asaId": 3135550199,\n  "title": "17 April 1990"\n')
        self.write("review/status.json", {"evidence": "record of 1990-04-17 at /home/jane", "note": "12 Elm Street"})
        self.write("review/notes\n.md", f"for {CANARY}")
        self.write("review/Quillon Vandersloot/blob.bin", CANARY.upper().encode("utf-16-le"))
        self.write("notes/status.json", {"evidence": "see 1990-04-17"})
        self.write("site/a.png", marked)

    def test_same_answer_for_a_clean_tree(self):
        self.build_clean_tree()
        self.assertEqual([], self.assertSame())
        self.assertEqual([], self.assertSame(canaries=[CANARY, "someone@example.org"]))

    def test_same_answer_for_every_kind_of_finding(self):
        self.build_dirty_tree()
        findings = self.assertSame(canaries=[CANARY, "3135550199"])
        self.assertLessEqual({"path", "text", "bytes", "embedded", "image", "private_key", "unexpected_file_type"},
                             {finding["kind"] for finding in findings})
        # Canaries in raw image bytes and image metadata are among them.
        self.assertFinding(findings, "public/gallery/sample-prints/sample-aries-480.png", "bytes", "canary")
        self.assertFinding(findings, "public/gallery/sample-prints/sample-aries-480.png", "image", "not_bare")
        self.assertFinding(findings, "public/artists/tester/mark-ink.png", "bytes", "canary")
        self.assertGreater(len(findings), 25)
        self.assertSame()
        self.assertSame(canaries=[CANARY], public_dir="site", private_dir="notes")
        self.assertSame(public_dir="site/", private_dir="/notes/")

    def test_folders_implied_by_the_paths_are_screened_by_name(self):
        files = {"public/gallery/drop-2026-12-28/a.png": make_png(), "review/Quillon Vandersloot/deep/x.bin": b"x"}
        findings = privacy.scan_files(files, canaries=[CANARY])
        # The dated folder and the file in it; the named folder, the folder in it and the file in that.
        self.assertEqual([("path", "canary")] * 3 + [("path", "iso_date")] * 2,
                         sorted((finding["kind"], finding["pattern"]) for finding in findings))
        for finding in findings:
            self.assertRegex(finding["path"], r"^item_[0-9a-f]{16}$")
        for rel, data in files.items():
            self.write(rel, data)
        self.assertEqual(findings, privacy.scan_output(self.root, canaries=[CANARY]))

    def test_nothing_to_write_is_clean(self):
        self.assertEqual([], privacy.scan_files({}))

    def test_bytes_like_values(self):
        text = b"mail someone@example.org"
        expected = [{"path": "review/a.md", "kind": "text", "pattern": "email"}]
        for value in (text, bytearray(text), memoryview(text)):
            self.assertEqual(expected, privacy.scan_files({"review/a.md": value}))

    def test_scan_files_reads_and_writes_no_file(self):
        self.build_dirty_tree()
        files = self.files()
        shutil.rmtree(self.root)
        os.mkdir(self.root)
        with mock.patch("os.open", side_effect=AssertionError("scan_files opened a file")), \
                mock.patch("builtins.open", side_effect=AssertionError("scan_files opened a file")):
            findings = privacy.scan_files(files, canaries=[CANARY])
        self.assertTrue(findings)
        self.assertEqual([], os.listdir(self.root))

    def test_findings_never_contain_the_matched_text(self):
        self.build_dirty_tree()
        text = json.dumps(privacy.scan_files(self.files(), canaries=[CANARY, "3135550199"])).casefold()
        for secret in (CANARY, "quillon", "vandersloot", "example.org", "1990", "2026-12-28", "3135550199", "555",
                       "elm street", "jane", ADDRESS):
            self.assertNotIn(secret.casefold(), text)

    def test_what_is_not_a_set_of_files_is_an_error_not_a_clean_answer(self):
        for rel in ("", "/review/a.md", "review//a.md", "review/../a.md", "./a.md", "review/.", "review/a.md/", ".."):
            with self.subTest(rel=rel):
                with self.assertRaises(ValueError):
                    privacy.scan_files({rel: b"x"})
        with self.assertRaises(ValueError):
            privacy.scan_files({"review": b"x", "review/a.md": b"x"})        # one name, a file and a folder
        for key, value in ((b"review/a.md", b"x"), (5, b"x"), ("review/a.md", "text"), ("review/a.md", None)):
            with self.subTest(key=key, value=value):
                with self.assertRaises(TypeError):
                    privacy.scan_files({key: value})
        with self.assertRaises(ValueError):
            privacy.scan_files({"review/a.md": b"x"}, canaries=[""])

    def test_missing_image_module_stops_scan_files_too(self):
        with mock.patch.dict(sys.modules, {"cozmc_prep.images": None}):
            with self.assertRaises(ImportError):
                privacy.scan_files({"review/a.txt": b"nothing"})


class ScanWithoutImages(OutputTree):
    images_module = None              # sys.modules entry None: importing cozmc_prep.images fails

    def test_missing_image_module_stops_the_scan(self):
        self.write("review/a.txt", "nothing")
        with self.assertRaises(ImportError):
            self.scan()


def real_images():
    try:
        return importlib.import_module("cozmc_prep.images")
    except ImportError:
        return None


@unittest.skipIf(real_images() is None, "cozmc_prep.images is not importable")
class ScanOutputWithRealImages(OutputTree):
    """The same scan against the real image module and Pillow-made files."""
    images_module = real_images()

    def pattern(self):
        from PIL import Image
        image = Image.new("RGB", (48, 48))
        image.putdata([((x * 5) % 256, (y * 5) % 256, ((x + y) * 3) % 256) for y in range(48) for x in range(48)])
        return image

    def encoded(self, fmt, **options) -> bytes:
        buffer = io.BytesIO()
        self.pattern().save(buffer, fmt, **options)
        return buffer.getvalue()

    def public_image(self) -> bytes:
        return self.encoded("PNG")

    def signature_image(self) -> bytes:
        return self.encoded("PNG")

    def test_clean_tree_has_no_findings(self):
        self.build_clean_tree()
        self.write("public/gallery/sample-prints/sample-aries-480.webp", self.encoded("WEBP", quality=80))
        self.assertEqual([], self.scan(canaries=[CANARY]))

    def test_png_text_chunk_with_canary_under_public(self):
        from PIL import PngImagePlugin
        info = PngImagePlugin.PngInfo()
        info.add_text("Author", CANARY)
        self.write("public/gallery/sample/a.png", self.encoded("PNG", pnginfo=info))
        self.assertEqual([{"path": "public/gallery/sample/a.png", "kind": "bytes", "pattern": "canary"},
                          {"path": "public/gallery/sample/a.png", "kind": "image", "pattern": "not_bare"}],
                         self.scan(canaries=[CANARY]))

    def test_hand_built_png_text_chunk(self):
        self.write("public/gallery/sample/a.png", make_png({"Author": CANARY}))
        self.assertEqual([{"path": "public/gallery/sample/a.png", "kind": "bytes", "pattern": "canary"},
                          {"path": "public/gallery/sample/a.png", "kind": "image", "pattern": "not_bare"}],
                         self.scan(canaries=[CANARY]))

    def test_webp_with_exif_is_not_bare(self):
        from PIL import Image
        exif = Image.Exif()
        exif[0x010E] = "for " + CANARY             # ImageDescription
        self.write("public/gallery/sample/a.webp", self.encoded("WEBP", quality=80, exif=exif.tobytes()))
        found = {(f["kind"], f["pattern"]) for f in self.scan(canaries=[CANARY])}
        self.assertEqual({("bytes", "canary"), ("image", "not_bare")}, found)

    def test_bare_webp_is_clean(self):
        self.write("public/gallery/sample/a.webp", self.encoded("WEBP", quality=80))
        self.assertEqual([], self.scan())

    def marked(self, **options) -> bytes:
        return self.encoded("PNG", **options)

    def test_signature_metadata_is_found_in_the_file_and_in_a_preset(self):
        # Independent review, R1. No canary is given: the scan must find these by itself.
        from PIL import Image, PngImagePlugin
        info = PngImagePlugin.PngInfo()
        info.add_text("Contact", "private-review@example.invalid")
        exif = Image.Exif()
        exif[0x010E] = "private-review@example.invalid"
        for name, data, mime in (("mark.png", self.marked(pnginfo=info), "png"),
                                 ("mark-2.webp", self.encoded("WEBP", quality=80, exif=exif.tobytes()), "webp")):
            with self.subTest(name=name):
                self.write("public/artists/tester/" + name, data)
                self.write("studio/presets/a.json", {"card": {
                    "signature": f"data:image/{mime};base64," + base64.b64encode(data).decode()}})
                found = self.scan()
                for path, kind in (("public/artists/tester/" + name, "image"), ("studio/presets/a.json", "embedded")):
                    for pattern in ("not_bare", "email"):
                        self.assertIn({"path": path, "kind": kind, "pattern": pattern}, found)

    def test_text_hidden_in_picture_data_is_found(self):
        # Not a metadata container at all: readable bytes after the compressed picture, inside IDAT.
        plain = self.encoded("PNG")
        at = plain.index(b"IDAT")
        size = struct.unpack(">I", plain[at - 4:at])[0]
        body = plain[at + 4:at + 4 + size] + b"write to private-review@example.invalid"
        data = (plain[:at - 4] + struct.pack(">I", len(body)) + b"IDAT" + body
                + struct.pack(">I", zlib.crc32(b"IDAT" + body)) + plain[at + 8 + size:])
        self.write("public/artists/tester/mark.png", data)
        self.assertIn({"path": "public/artists/tester/mark.png", "kind": "image", "pattern": "email"}, self.scan())

    def test_colour_profile_is_allowed_only_when_its_exact_hash_is_approved(self):
        from PIL import ImageCms
        from cozmc_prep import images
        profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
        data = self.marked(icc_profile=profile)
        self.write("public/artists/tester/mark.png", data)
        refused = [{"path": "public/artists/tester/mark.png", "kind": "image", "pattern": "color_profile_not_approved"}]
        self.assertEqual(refused, self.scan())
        self.assertEqual(refused, self.scan(approved_profiles=[sha("another profile")]))
        self.assertEqual([], self.scan(approved_profiles=[images.color_profile_sha256(data)]))
        # A maker's copyright line inside an approved profile is approved with it, also where it can be read (WebP).
        spoken = bytearray(profile + b"Copyright (c) 1998 Hewlett-Packard Company, all rights reserved")
        spoken[:4] = len(spoken).to_bytes(4, "big")
        webp = self.encoded("WEBP", lossless=True, icc_profile=bytes(spoken))
        os.remove(os.path.join(self.root, "public", "artists", "tester", "mark.png"))
        self.write("public/artists/tester/mark.webp", webp)
        self.assertEqual([], self.scan(approved_profiles=[images.color_profile_sha256(webp)]))
        self.assertEqual({"color_profile_not_approved", "readable_text"}, {f["pattern"] for f in self.scan()})
        self.assertEqual(["canary"], [f["pattern"] for f in self.scan(
            approved_profiles=[images.color_profile_sha256(webp)], canaries=["hewlett-packard"])])

    def test_truncated_public_image(self):
        self.write("public/gallery/sample/a.png", self.encoded("PNG")[:60])
        findings = self.scan()
        self.assertEqual(1, len(findings))
        self.assertEqual("image", findings[0]["kind"])
        self.assertRegex(findings[0]["pattern"], r"^image_[a-z_]+$")

    def test_scan_files_gives_the_same_answer_with_real_images(self):
        from PIL import Image, PngImagePlugin
        info = PngImagePlugin.PngInfo()
        info.add_text("Author", CANARY)
        exif = Image.Exif()
        exif[0x010E] = "for " + CANARY             # ImageDescription
        self.build_clean_tree()
        self.write("public/gallery/sample-prints/sample-aries-480.webp", self.encoded("WEBP", quality=80))
        self.assertEqual([], self.scan(canaries=[CANARY]))
        self.write("public/gallery/sample-prints/with-text.png", self.encoded("PNG", pnginfo=info))
        self.write("public/gallery/sample-prints/with-exif.webp", self.encoded("WEBP", quality=80, exif=exif.tobytes()))
        self.write("public/gallery/sample-prints/cut-short.png", self.encoded("PNG")[:60])
        self.write("public/artists/tester/mark-ink.png", self.encoded("PNG", pnginfo=info))
        self.write("public/gallery/sample-prints/photo.jpg", self.encoded("JPEG"))
        self.write("studio/presets/a.json", {"card": {
            "art": "data:image/png;base64," + base64.b64encode(self.encoded("WEBP", quality=80)).decode(),
            "signature": "data:image/png;base64," + base64.b64encode(self.encoded("PNG", pnginfo=info)).decode()}})
        files = {}
        for folder, _, names in os.walk(self.root):
            for name in names:
                with open(os.path.join(folder, name), "rb") as handle:
                    files[os.path.relpath(os.path.join(folder, name), self.root).replace(os.sep, "/")] = handle.read()
        for options in ({}, {"canaries": [CANARY]}):
            on_disk = self.scan(**options)
            self.assertEqual(on_disk, privacy.scan_files(files, **options))
        found = {(f["path"].rsplit("/", 1)[-1], f["kind"], f["pattern"]) for f in on_disk}
        self.assertLessEqual({("with-text.png", "bytes", "canary"), ("with-text.png", "image", "not_bare"),
                              ("with-exif.webp", "bytes", "canary"), ("with-exif.webp", "image", "not_bare"),
                              ("mark-ink.png", "bytes", "canary"), ("photo.jpg", "unexpected_file_type", "extension"),
                              ("a.json", "embedded", "canary"), ("a.json", "embedded", "type_mismatch")}, found)
        self.assertIn(("mark-ink.png", "image", "not_bare"), found)
        self.assertTrue(any(name == "cut-short.png" and kind == "image" for name, kind, _ in found))

    def test_embedded_real_images(self):
        webp = self.encoded("WEBP", quality=80)
        self.write("studio/presets/a.json", {"card": {
            "art": "data:image/webp;base64," + base64.b64encode(webp).decode(),
            "signature": "data:image/png;base64," + base64.b64encode(self.signature_image()).decode()}})
        self.assertEqual([], self.scan(canaries=[CANARY]))
        self.write("studio/presets/a.json", {"card": {
            "art": "data:image/png;base64," + base64.b64encode(webp).decode()}})
        self.assertEqual([{"path": "studio/presets/a.json", "kind": "embedded", "pattern": "type_mismatch"}],
                         self.scan())


if __name__ == "__main__":
    unittest.main()
