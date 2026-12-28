"""Python-to-JavaScript round trip: what ``prepare`` writes must be what web/holo-adapter.mjs builds.

After a synthetic ``prepare`` (generated patterns only), Node runs a small ES module that imports the
real web/holo-adapter.mjs and, for every artwork of the written public/catalog.json:

- ``validateCatalog`` accepts the catalog;
- ``createPreviewPreset`` equals the Python-written public/presets/<id>.json, deeply and as text;
- ``studioPresetToWebsitePreset`` turns the Python-written studio/presets/<id>.json back into exactly
  that website preset;
- ``createStudioPreset``, given the written public files through a local stand-in for ``fetch``,
  equals the Python-written Studio preset.

This is a unit-level conversion test between the two implementations. It is NOT an import into the
real Holo Studio, whose source is not available here: whether the Studio opens these presets is untested.
The test is skipped, with the reason, when ``node`` is not installed.
"""
import json
import os
import shutil
import subprocess
import tempfile
import unittest

from cozmc_prep import pipeline

from .helpers import TOOL_ROOT, Collection, read_json

ADAPTER = os.path.join(TOOL_ROOT, "web", "holo-adapter.mjs")
NODE = shutil.which("node")

CHECK_MODULE = r"""
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [adapterPath, outDir] = process.argv.slice(2)
const adapter = await import(pathToFileURL(adapterPath).href)
const readJson = async rel => JSON.parse(await readFile(path.join(outDir, rel), 'utf8'))
const readText = rel => readFile(path.join(outDir, rel), 'utf8')

const catalog = await readJson('public/catalog.json')
assert.equal(adapter.validateCatalog(catalog), catalog)

// A stand-in for fetch: serves the written public files, by the catalog's own same-origin addresses.
const types = { '.webp': 'image/webp', '.png': 'image/png' }
const requested = []
const fetcher = async (address, options) => {
  assert.deepEqual(options, { credentials: 'omit', redirect: 'error' })
  assert.ok(address.startsWith('/') && !address.includes('..'))
  requested.push(address)
  const bytes = await readFile(path.join(outDir, 'public', address))
  return new Response(bytes, { headers: { 'content-type': types[path.extname(address)] } })
}

let checked = 0
for (const artwork of catalog.artworks) {
  const websiteText = await readText(`public/presets/${artwork.id}.json`)
  const website = JSON.parse(websiteText)
  const studio = await readJson(`studio/presets/${artwork.id}.json`)

  const built = adapter.createPreviewPreset(catalog, artwork.id)
  assert.deepEqual(built, website)
  assert.equal(JSON.stringify(built, null, 2) + '\n', websiteText)

  const back = await adapter.studioPresetToWebsitePreset(studio, catalog)
  assert.deepEqual(back, website)
  assert.equal(JSON.stringify(back, null, 2) + '\n', websiteText)

  const embedded = await adapter.createStudioPreset(catalog, artwork.id, {}, fetcher)
  assert.deepEqual(embedded, studio)
  assert.deepEqual(await adapter.studioPresetToWebsitePreset(embedded, catalog), website)
  checked += 1
}
assert.equal(requested.length, 2 * catalog.artworks.length)
console.log(JSON.stringify({ artworks: catalog.artworks.length, checked }))
"""


@unittest.skipIf(NODE is None, "node is not installed: the Python-to-JavaScript round trip cannot run")
class CrossImplementation(unittest.TestCase):
    def setUp(self):
        self.root = os.path.realpath(tempfile.mkdtemp(prefix="cozmc-cross-js-test-"))
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.module = os.path.join(self.root, "check.mjs")
        with open(self.module, "w", encoding="utf-8") as handle:
            handle.write(CHECK_MODULE)

    def collection(self, **options) -> Collection:
        folder = os.path.join(self.root, "inputs")
        os.mkdir(folder)
        return Collection(folder, **options)

    def check(self, collection, expected_status=pipeline.PREPARED, **changes) -> dict:
        out = os.path.join(self.root, "out")
        result = pipeline.run_prepare(collection.inputs(**changes), out)
        self.assertEqual(expected_status, result.status, [(i.code, i.subject) for i in result.issues if i.severity == "block"])
        done = subprocess.run([NODE, self.module, ADAPTER, out], capture_output=True, text=True, timeout=300, cwd=self.root)
        self.assertEqual(0, done.returncode, done.stderr[-3000:])
        summary = json.loads(done.stdout)
        self.assertEqual(len(collection.ids), summary["artworks"])
        self.assertEqual(summary["artworks"], summary["checked"])
        return read_json(out, "public/catalog.json")

    def test_zodiac_collection(self):
        catalog = self.check(self.collection())
        self.assertEqual(12, len(catalog["artworks"]))

    def test_card_label_long_title_and_changed_effects(self):
        collection = self.collection()
        collection.manifest["artworks"][0].update(title="The Guardian Who Walks Between Every Star And Each Tide",
                                                  cardLabel="The Guardian")
        collection.manifest["artworks"][1]["title"] = "\u00c9toile \U0001F319 of the \u201cNorth\u201d"
        collection.manifest["artworks"][2]["faces"] = 2
        collection.manifest["holo"] = {"effects": {"foil": 0, "stars": 100, "tilt": 18}}
        collection.write_manifest()
        catalog = self.check(collection)
        self.assertEqual("The Guardian", catalog["artworks"][0]["cardLabel"])

    def test_open_collection(self):
        catalog = self.check(self.collection(kind="open", count=3))
        self.assertEqual("open", catalog["collection"]["kind"])

    def test_output_built_from_prior_derivatives(self):
        self.check(self.collection(with_priors=True), pipeline.INCOMPLETE, source=None, allow_missing_masters=True)

    def test_minted_artwork(self):
        collection = self.collection()
        collection.manifest["artworks"][2]["status"] = {
            "mintStatus": {"state": "minted", "evidence": "record M-3", "assetId": 3135550199}}
        collection.write_manifest()
        catalog = self.check(collection)
        self.assertEqual("minted", catalog["artworks"][2]["mintStatus"])


if __name__ == "__main__":
    unittest.main()
