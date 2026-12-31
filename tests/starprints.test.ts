/* Starprints (src/starprints/, netlify/cozmling/starprints.mjs): the chart cast from a chosen birthday, time and place;
   the checks on what a player sends; and, on real PostgreSQL, making, repeating, the per-wallet limit and removing.
   The database part runs when COZMLING_TEST_DATABASE_URL names a disposable database (as in starprint-mint.test.ts). */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import algosdk from 'algosdk'
import { castStarprint, birthMs } from '../src/starprints/cast'
import { cleanName, inputProblem, parseBirthTime, timeText, type StarprintInput } from '../src/starprints/model'
import { ORIGIN_OBSERVATORY } from '../src/cozmling/celestial/observatory'
import { celestialProblem } from '../src/cozmling/celestial/validate'
import type { Birthplace } from '../src/cozmling/celestial/types'

const LONDON: Birthplace = { id: 'gb-london', version: 1, name: 'London', place: 'London, United Kingdom', latitude: 51.5074, longitude: -0.1278, elevationM: null, timeZone: 'Europe/London', fictional: false, choice: 'chosen' }
const input = (over: Partial<StarprintInput> = {}): StarprintInput => ({ starprintId: randomUUID(), name: 'Orbi', birthday: '1994-08-01', birthTime: '14:05', birthplace: LONDON, ...over })

test('the birth moment is the chosen day and time on the birthplace’s own clock', () => {
  // London keeps summer time in August: 14:05 there is 13:05 UTC
  assert.equal(new Date(birthMs(input())!).toISOString(), '1994-08-01T13:05:00.000Z')
  // unknown time: midday on that clock
  assert.equal(new Date(birthMs(input({ birthTime: null }))!).toISOString(), '1994-08-01T11:00:00.000Z')
  // the default birthplace: Hawaii, UTC−10 all year
  assert.equal(new Date(birthMs(input({ birthplace: ORIGIN_OBSERVATORY, birthTime: '00:30' }))!).toISOString(), '1994-08-01T10:30:00.000Z')
})

test('a Starprint: a real chart, its signs, and no Rising sign or houses when the time isn’t known', () => {
  const now = Date.UTC(2026, 11, 21)
  const known = castStarprint(input(), now)!
  assert.equal(known.sun, 'leo'); assert.equal(known.element, 'fire'); assert.equal(known.archetype, 'Radiant Heart')
  assert.equal(known.chart.rule, 'chosen-day-chosen-time')
  assert.ok(known.rising && known.chart.houses?.length === 12)
  assert.equal(celestialProblem(known.chart, known.starprintId), null, 'a chart the rest of the site accepts')
  assert.equal(known.chart.birthplace.name, 'London')

  const unknown = castStarprint(input({ birthTime: null }), now)!
  assert.equal(unknown.chart.rule, 'chosen-day-midday')
  assert.equal(unknown.rising, null); assert.equal(unknown.chart.angles, null); assert.equal(unknown.chart.houses, null)
  assert.ok(unknown.chart.omitted.some(o => /Rising/.test(o.field)), 'says what is left out, and why')

  // the same inputs always give the same chart
  const again = castStarprint({ ...input(), starprintId: known.starprintId }, now)!
  assert.deepEqual(again.chart, known.chart)
  // a few minutes later in the day moves the Rising sign's degree, not the Sun's sign
  const later = castStarprint(input({ birthTime: '14:45' }), now)!
  assert.equal(later.sun, 'leo'); assert.notEqual(later.chart.angles!.ascendant.lon, known.chart.angles!.ascendant.lon)
})

test('what a player sends is checked before anything is made', () => {
  assert.equal(inputProblem(input()), null)
  assert.equal(inputProblem(input({ starprintId: 'not-a-uuid' })), 'invalid_id')
  assert.equal(inputProblem(input({ name: '  ' })), 'invalid_name')
  assert.equal(inputProblem(input({ name: '<script>' })), 'invalid_name')
  assert.equal(inputProblem(input({ name: 'x'.repeat(25) })), 'invalid_name')
  assert.equal(inputProblem(input({ birthday: '1994-02-30' })), 'invalid_birthday')
  assert.equal(inputProblem(input({ birthday: '1899-12-31' })), 'invalid_birthday')
  assert.equal(inputProblem(input({ birthTime: '24:00' })), 'invalid_time')
  assert.equal(inputProblem(input({ birthplace: { ...LONDON, latitude: 91 } })), 'invalid_birthplace')
  assert.equal(cleanName('  Star  Child!! '), ' Star Child ')
  assert.deepEqual(parseBirthTime('07:09'), { hh: 7, mm: 9 })
  assert.equal(timeText('00:15'), '12:15 am'); assert.equal(timeText(null), 'time unknown')
})

const testDb = process.env.COZMLING_TEST_DATABASE_URL
test('real PostgreSQL: make, repeat, the limit of 10 under racing requests, and removing only before minting', { skip: !testDb }, async () => {
  const { default: pg } = await import('pg')
  const { SCHEMA } = await import('../netlify/cozmling/schema.mjs')
  const { createStarprintService } = await import('../netlify/cozmling/starprints.mjs')
  const namespace = `starprints_${randomUUID().replaceAll('-', '')}`
  const admin = new pg.Pool({ connectionString: testDb })
  await admin.query(`CREATE SCHEMA ${namespace}`)
  const url = new URL(testDb!); url.searchParams.set('options', `-c search_path=${namespace}`)
  const db = new pg.Pool({ connectionString: url.toString() })
  const wallet = () => algosdk.generateAccount().addr.toString()
  try {
    await db.query(SCHEMA)
    const svc = createStarprintService({ db, cast: castStarprint, problem: inputProblem, limit: 10 })
    const me = wallet(), you = wallet()

    // made by the server, which casts the chart itself
    const first = input()
    const { starprint } = await svc.create(me, first)
    assert.equal(starprint.starprintId, first.starprintId); assert.equal(starprint.sun, 'leo')
    assert.equal(starprint.chart.companionId, first.starprintId)
    // a repeat returns the same one; the same id from another wallet is refused
    assert.deepEqual((await svc.create(me, first)).starprint, starprint)
    await assert.rejects(svc.create(you, first), /starprint_conflict/)
    // nothing it didn't ask for is kept: the page can't send its own chart
    const sneaky = { ...input(), chart: { bodies: 'fake' }, sun: 'aries' } as unknown as StarprintInput
    const made = (await svc.create(me, sneaky)).starprint
    assert.equal(made.sun, 'leo'); assert.notEqual(made.chart.bodies, 'fake')
    await assert.rejects(svc.create(me, input({ birthday: 'soon' })), /invalid_birthday/)

    // twelve at once from one wallet: exactly ten are kept
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => svc.create(you, input())))
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 10)
    assert.ok(results.filter(r => r.status === 'rejected').every(r => /starprint_limit/.test(String((r as PromiseRejectedResult).reason))))
    assert.equal((await svc.list(you)).starprints.length, 10)
    assert.equal((await svc.list(me)).starprints.length, 2, 'each wallet sees only its own')

    // removing: only your own, and never once it has gone to minting
    await assert.rejects(svc.remove(you, first.starprintId), /starprint_missing/)
    await db.query(`INSERT INTO starprint_mints (network, companion_id, wallet_address, mint_ref, status, traits) VALUES ('testnet', $1, $2, $3, 'awaiting_fee', '{}')`,
      [made.starprintId, me, 'b'.repeat(24)])
    await assert.rejects(svc.remove(me, made.starprintId), /starprint_minted/)
    assert.deepEqual(await svc.remove(me, first.starprintId), { removed: first.starprintId })
    assert.equal((await svc.list(me)).starprints.length, 1)
  } finally {
    await db.end()
    await admin.query(`DROP SCHEMA ${namespace} CASCADE`)
    await admin.end()
  }
})

test('the NFT image: its own chart wheel as a PNG, with only what the description already says', async () => {
  const { readFileSync } = await import('node:fs')
  const { initWasm, Resvg } = await import('@resvg/resvg-wasm')
  const { starprintImageSvg, IMAGE_FONT } = await import('../src/starprints/image')
  const s = castStarprint(input({ name: 'Orbi' }), Date.UTC(2026, 11, 21))!
  const svg = starprintImageSvg(s, { serial: 42, publicName: null })
  assert.match(svg, /STARPRINT #42/); assert.match(svg, /Leo/); assert.match(svg, /class="sk-wheel"/)
  for (const secret of ['London', 'Orbi', '51.5', '1994', '14:05']) assert.ok(!svg.includes(secret), secret)
  assert.match(starprintImageSvg(s, { serial: 42, publicName: 'Orbi <3' }), /Orbi &lt;3/, 'a chosen name is shown, escaped')
  assert.equal(starprintImageSvg(s, { serial: 42 }), svg, 'the same Starprint always draws the same picture')
  await initWasm(readFileSync(new URL('../node_modules/@resvg/resvg-wasm/index_bg.wasm', import.meta.url)))
  const font = readFileSync(new URL('../node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf', import.meta.url))
  const png = Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: 1000 }, font: { fontBuffers: [font], defaultFontFamily: IMAGE_FONT, loadSystemFonts: false } }).render().asPng())
  assert.deepEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47], 'a PNG')
  assert.equal(png.readUInt32BE(16), 1000); assert.equal(png.readUInt32BE(20), 1000)
})
