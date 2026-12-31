/* Birthplaces for Starprints: scripts/build-geonames-places.mjs on a few made-up rows in GeoNames' own format
   (tests/fixtures/geonames), then the page's search (src/starprints/places.ts) over the files it makes. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = mkdtempSync(join(tmpdir(), 'places-'))
execFileSync(process.execPath, ['scripts/build-geonames-places.mjs', 'tests/fixtures/geonames'], { cwd: root, env: { ...process.env, PLACES_OUT: out, PLACES_VERSION: '20261221' }, stdio: 'pipe' })
const fetched: string[] = []
globalThis.fetch = (async (url: string) => {
  const path = String(url).replace(/^\/places\/g1\//, '')
  fetched.push(path)
  const file = join(out, path)
  return existsSync(file)
    ? new Response(readFileSync(file), { headers: { 'content-type': 'application/json' } })
    : new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } })   // the site's page fallback
}) as typeof fetch
const { searchPlaces, codeKey } = await import('../src/starprints/places')
const labels = async (q: string) => (await searchPlaces(q)).map(p => p.label)

test('the files: only places whose time zone fits where they are, each postal code given its nearest town’s zone', () => {
  const meta = JSON.parse(readFileSync(join(out, 'meta.json'), 'utf8'))
  assert.equal(meta.version, 20261221)
  assert.match(meta.source, /GeoNames.*CC BY 4\.0/)
  assert.ok(!existsSync(join(out, 'towns/bad.json')) && !existsSync(join(out, 'towns/zon.json')), 'a town at 10°E on Los Angeles time is left out')
  const [row] = JSON.parse(readFileSync(join(out, 'postal/K1A.json'), 'utf8'))
  assert.equal(meta.zones[row[6]], 'America/Toronto')
  assert.equal(JSON.parse(readFileSync(join(out, 'postal/902.json'), 'utf8')).length, 1, 'a code without coordinates is left out')
})

test('postal codes, typed the way people write them', async () => {
  assert.equal(codeKey('sw1a 1aa'), 'SW1A1AA')
  assert.deepEqual(await labels('90210'), ['90210 Beverly Hills, California, United States'])
  assert.deepEqual(await labels('SW1A 1AA'), ['SW1A London, England, United Kingdom'], 'a full UK postcode finds its district')
  assert.deepEqual(await labels('k1a 0b1'), ['K1A Ottawa, Ontario, Canada'])
  assert.deepEqual(await labels('75001'), ['75001 Paris 01, Île-de-France, France', '75001 Paris 01 Louvre, Île-de-France, France'])
  assert.deepEqual(await labels('75001 louvre'), ['75001 Paris 01 Louvre, Île-de-France, France'], 'words after the code narrow it')
  assert.deepEqual(await labels('787'), ['78701 Austin, Texas, United States'], 'the start of a code')
  assert.deepEqual(await labels('99999'), [], 'nothing filed under it: nothing fetched for it')
  const [p] = await searchPlaces('90210')
  assert.equal(p.kind, 'postal')
  assert.deepEqual({ ...p.place, id: undefined }, { id: undefined, version: 20261221, name: 'Beverly Hills', place: '90210 Beverly Hills, California, United States', latitude: 34.09, longitude: -118.406, elevationM: null, timeZone: 'America/Los_Angeles', fictional: false, choice: 'chosen', source: 'GeoNames 20261221 (geonames.org, CC BY 4.0)' })
})

test('towns: any word of the name, the region, the country, or their usual short names', async () => {
  assert.deepEqual((await labels('york')).slice(0, 3), ['York, England, United Kingdom', 'York, New York, United States', 'New York City, New York, United States'], 'the name itself first, largest first')
  assert.deepEqual(await labels('york uk'), ['York, England, United Kingdom'])
  assert.deepEqual(await labels('Austin, TX'), ['Austin, Texas, United States'])
  assert.deepEqual(await labels('reunion'), ['Réunion Test, Île-de-France, France'], 'accents don’t matter')
  assert.deepEqual(await labels('paris'), ['Paris, Île-de-France, France'])
  assert.equal((await labels('pa'))[0], 'Paris, France', 'two letters: the atlas’s larger cities first')
  const [t] = await searchPlaces('ottawa')
  assert.equal(t.kind, 'town'); assert.equal(t.place.id, 'geonames:6094817'); assert.equal(t.place.timeZone, 'America/Toronto')
})

test('a missing file is never read as data (the site answers with its page)', async () => {
  fetched.length = 0
  assert.deepEqual(await labels('zz'), [])
  assert.ok(!fetched.some(f => f.startsWith('towns/zz')), 'only files the index lists are fetched')
})
