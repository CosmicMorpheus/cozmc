# cozmc-artwork-prep 0.4.0

A local tool that takes an artist's approved masters and a collection manifest and prepares, for review:

- web images for the gallery (480, 720, 960 and 1600 px WebP), made from the masters;
- a public catalog and the gallery additions for this website (`src/gallery/`);
- `cozmc-galaxy-v1` presets for the Holo card renderer, in two forms: website (same-origin picture addresses) and
  Holo Studio (pictures embedded);
- a record of every source hash, every issue found, and what still blocks a release.

**It prepares; it releases nothing.** It does not mint, upload, publish, sign, deploy, connect a wallet or open a
network connection. The best status a run can reach is `PREPARED_FOR_REVIEW`. Nothing the tool has prepared is on
the website.

It is not part of the site: nothing in `src/`, `netlify/` or the build uses it, and a deploy does not include it.

## What is here, and what is deliberately not

Here: the tool's code (`prep.py`, `cozmc_prep/`), the website adapter and a local review page (`web/`), a local
server for that page (`tools/serve.py`), the tests, and `docs/SPEC.md` and `docs/RECOVERY.md`.

Not here, because this repository is public and committing them would publish them:

- any artwork, titles or alt texts, any collection manifest, and any prepared output;
- the Holo card renderer (`kit/`: `galaxy.js`, `nebula.js`, `cozmc-card.js` and its images);
- the website patches for a gallery collection and a Holo preview page, and the test evidence.

Those are in the package the first collection was prepared in, which Mark holds. The tests use invented
collections only.

## Run it

Python 3.11 or later with Pillow 10.3 or later (WebP support). From this folder:

```bash
python3 -B prep.py inspect --manifest MANIFEST --source MASTERS.zip --signatures DIR --kit KIT_DIR
```

`inspect` is the default and is read-only: it writes no file anywhere and prints every check `prepare` would make.

```bash
python3 -B prep.py prepare --manifest MANIFEST --source MASTERS.zip --signatures DIR --kit KIT_DIR --out NEW_FOLDER
```

`prepare` is the only command that writes, and only inside `NEW_FOLDER`, which must not exist yet. Keep
`NEW_FOLDER` outside this repository: a prepared folder holds the artwork.

```bash
python3 -B prep.py verify-output FOLDER
```

`verify-output` checks a finished folder against its own hash record.

Other options: `--approval-checksums FILE` (or `--approval-checksums-in-source NAME` when the list is inside the
ZIP), `--prior-derivatives DIR`, `--symbolism-guide FILE`, `--studio-source FILE` (a built Holo Studio `.html`, to
confirm its limits), `--allow-missing-masters`, `--json`.

## How it treats what it is given

- **Masters are matched by SHA-256, never by file name,** and are never written, moved or re-encoded.
- **An archive is inventoried without extracting it.** Unsafe names, duplicate or colliding entries, links,
  encrypted entries, unsupported files, nested archives, anything over the limits, and bytes no entry accounts for
  all refuse the whole archive. Nothing is repaired or skipped.
- **Six things are kept separate and never inferred from one another:** artwork approval, signature selection,
  signature placement, Holo-derivative permission, mint status, release permission. An approval needs a reference
  to a record; the tool records the reference and says it cannot verify it.
- **Unknown stays unknown.** No asset ID, price, royalty, edition size or mint status is ever filled in.
- **Public files are built field by field** from an allowlist. Unknown manifest keys, private-looking key names and
  private-looking text (dates, times, addresses, long numbers, file paths) stop the run. The text check catches
  common shapes only; a person must still read the public text.
- **Reports never print raw input text.** Archive member names are never written at all.
- **A signature file may carry nothing but its picture.** Text, EXIF, XMP, unneeded chunks or hidden bytes stop the
  run; a colour profile passes only when the manifest names its exact hash. The tool never cleans a mark itself. It
  cannot find every message someone might hide in a picture on purpose (`docs/SPEC.md`, A9).
- **Earlier web images are compared with the masters square by square,** so a small change is not averaged away. They
  are never used as a source.
- **A run's outcome is written to a hashed file,** and `verify-output` holds the final record against it. Folders made
  by 0.3.0 lack that file and do not verify with 0.4.0.
- **The signature is never drawn into a picture.** The renderer draws it in the card footer.
- **Opaque artwork gets no nebula and no glow points.** Glow points need a review per artwork and per face.
- **The Holo Studio's limits are respected and reported.** It refuses pictures over 17,825,792 bytes; a larger
  master gets a Studio preset carrying the 1600 px web image, labelled a review image, not mint media.

## Tests

```bash
python3 -B -m unittest discover -s tests/py -t .
node --test "tests/js/*.test.mjs"
```

Both are unit tests on invented inputs. Without the renderer kit in a `kit/` folder beside `prep.py`, the tests
that read it are skipped and say so (2 Python, 17 JavaScript). Two more Python tests need a set of hostile fixture
archives named by `COZMC_COMPANION_FIXTURES` and are skipped without it.

`tests/browser/` drives real Chromium through Playwright against the renderer and a prepared output. It cannot
run from this repository alone: it needs `kit/`, and `COZMC_BROWSER_OUT` pointing at a prepared output folder (and
`COZMC_STUDIO_HTML` at a built Holo Studio for the Studio file). On the first collection it passed 456 of 456
checks in each of two runs, in Chromium only; that evidence is with the package, not here.

Version 0.4.0 repairs what an independent AI review (ChatGPT, 28 Dec 2026) found in 0.3.0; that reviewer has not seen
0.4.0. Other Claude sessions tested the repairs, which is not an independent review. No qualified security reviewer has
looked at any version. The rules that changed are in `docs/SPEC.md`, A9.
