/* Star readings written for a wallet's Cozmlings (netlify/cozmling/reading.mjs, celestial/readingFacts.ts):
   - only sky symbols are sent, never the birthplace, birth moment, time zone or wallet;
   - a reading that breaks COZMC's rules is never kept or shown;
   - on real PostgreSQL: written once per companion, kind and day, even when asked at once; only for the wallet's own
     Cozmlings; nothing new once the month's budget is spent. The writer is a stand-in: no real AI is called.
   The database part runs when COZMLING_TEST_DATABASE_URL names a disposable database. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { birthFacts, dailyFacts, readingProblem } from '../src/cozmling/celestial/readingFacts'
import { readDaily } from '../src/cozmling/celestial/transits'
import { costOf, readingSettings } from '../netlify/cozmling/reading.mjs'

test('settings: off without the switch or the key; Haiku 5.5 and a $25 budget unless set', () => {
  assert.equal(readingSettings({}).enabled, false)
  assert.equal(readingSettings({ COZMC_STAR_READING_AI: '1' }).enabled, false, 'no key, no readings')
  assert.equal(readingSettings({ ANTHROPIC_API_KEY: 'k' }).enabled, false, 'no switch, no readings')
  const on = readingSettings({ COZMC_STAR_READING_AI: '1', ANTHROPIC_API_KEY: 'k' })
  assert.deepEqual([on.enabled, on.model, on.budgetUsd], [true, 'claude-haiku-5-5', 25])
  assert.equal(readingSettings({ COZMC_STAR_READING_BUDGET_USD: '10' }).budgetUsd, 10)
  assert.equal(Math.round(costOf('claude-haiku-5-5', { input_tokens: 1_000_000, output_tokens: 1_000_000 }) * 100) / 100, 0.6)
})

test('a reading must be about the Cozmling by name and keep every rule', () => {
  const ok = { title: 'A soft, bright evening', paragraphs: ['Orbi may feel drawn to quiet corners tonight.', 'A good day to notice small things.'] }
  assert.equal(readingProblem(ok, 'Orbi'), null)
  assert.equal(readingProblem({ ...ok, paragraphs: ['Something lovely will happen.'] }, 'Orbi'), 'name')
  for (const bad of ['Orbi is destined for greatness.', 'Orbi says you will meet someone.', 'You are a born leader, Orbi.', 'Orbi should buy more tokens.', 'A good day for Orbi to burn COZMC.', 'Orbi predicts rain.']) {
    assert.equal(readingProblem({ ...ok, paragraphs: [bad] }, 'Orbi'), 'rules', bad)
  }
  assert.equal(readingProblem({ title: '', paragraphs: ['Orbi'] }, 'Orbi'), 'title')
  assert.equal(readingProblem({ title: 'x', paragraphs: Array(5).fill('Orbi rests.') }, 'Orbi'), 'paragraphs')
  assert.equal(readingProblem(null, 'Orbi'), 'shape')
})

async function chart() {
  const { hatchWithSky, provisionalStarprint } = await import('../src/cozmling/celestial/chart')
  const { newAdventurer } = await import('../src/cozmling/domain/adventurer')
  const now = Date.UTC(2026, 10, 30, 15)
  const egg = newAdventurer({ name: 'Orbi', birthday: '2026-11-04', look: 'a', skin: 'teal' }, { companionId: randomUUID(), now, starprint: provisionalStarprint('2026-11-04', now) ?? undefined })
  return hatchWithSky(egg, now, 'America/Detroit')!
}

test('only sky symbols are sent: no birthplace, coordinates, birth moment, time zone or wallet', async () => {
  const record: any = await chart()
  const birth = JSON.stringify(birthFacts(record.celestial, record.name))
  const daily = JSON.stringify(dailyFacts(record.celestial, readDaily(record.celestial, { timeZone: 'America/Detroit', now: Date.UTC(2026, 10, 30, 18) }), record.name))
  for (const facts of [birth, daily]) {
    assert.ok(facts.includes('Orbi') && /Sun|sun/.test(facts))
    for (const secret of ['Detroit', 'America/', 'latitude', 'longitude', '2026-11-04', String(record.celestial.moment?.utc ?? 'no-utc'), 'birthplace', 'wallet']) {
      assert.ok(!facts.includes(secret), `${secret} must not be sent`)
    }
  }
})

const testDb = process.env.COZMLING_TEST_DATABASE_URL
test('real PostgreSQL: written once, only for the owner, and nothing new past the budget', { skip: !testDb }, async () => {
  const { default: pg } = await import('pg')
  const { SCHEMA } = await import('../netlify/cozmling/schema.mjs')
  const { createReadingService } = await import('../netlify/cozmling/reading.mjs')
  const ns = `reading_${randomUUID().replaceAll('-', '')}`
  const admin = new pg.Pool({ connectionString: testDb })
  await admin.query(`CREATE SCHEMA ${ns}`)
  const url = new URL(testDb!); url.searchParams.set('options', `-c search_path=${ns}`)
  const db = new pg.Pool({ connectionString: url.toString() })
  try {
    await db.query(SCHEMA)
    const record: any = await chart(), wallet = 'A'.repeat(58), other = 'B'.repeat(58)
    await db.query(`INSERT INTO cozmling_account_companions (wallet_address, companion_id, source, snapshot) VALUES ($1, $2, 'ordinary', $3)`,
      [wallet, record.companionId, JSON.stringify({ record, events: [] })])
    let calls = 0, reply: any = { title: 'A quiet glow', paragraphs: ['Orbi may feel at home in the soft light today.'] }
    const write = async () => { calls++; await new Promise(r => setTimeout(r, 30)); return { reading: reply, usage: { input_tokens: 600, output_tokens: 200 } } }
    const readingFor = (rec: any, kind: 'birth' | 'daily') => ({ day: kind === 'birth' ? 'birth' : '2026-11-30', facts: { kind, name: rec.name } })
    const make = (budgetUsd = 25) => createReadingService({ db, write, model: 'claude-haiku-5-5', budgetUsd, readingFor, check: readingProblem })

    const [a, b, c] = await Promise.all([1, 2, 3].map(() => make().get(wallet, { companionId: record.companionId, kind: 'daily' })))
    assert.equal(calls, 1, 'three devices at once: written once')
    assert.deepEqual(a, b); assert.deepEqual(b, c)
    assert.equal(a.reading.title, 'A quiet glow')
    await make().get(wallet, { companionId: record.companionId, kind: 'daily' })
    assert.equal(calls, 1, 'and kept: asked again, it is not written again')

    await assert.rejects(make().get(other, { companionId: record.companionId, kind: 'daily' }), /companion_missing/, 'only the owner')
    await assert.rejects(make().get(null, { companionId: record.companionId, kind: 'daily' }), /wallet_required/)

    reply = { title: 'Big news', paragraphs: ['You will be rich, Orbi.'] }
    const rejected = await make().get(wallet, { companionId: record.companionId, kind: 'birth' })
    assert.deepEqual([rejected.reading, rejected.reason], [null, 'rejected'], 'a reading that breaks the rules is not kept or shown')
    assert.equal((await db.query('SELECT count(*)::int AS n FROM cozmc_star_readings')).rows[0].n, 1)

    reply = { title: 'Born under bright skies', paragraphs: ['Orbi seems to carry a little of its birth sky with it.'] }
    const broke = await make(0.00001).get(wallet, { companionId: record.companionId, kind: 'birth' })
    assert.deepEqual([broke.reading, broke.reason], [null, 'budget'], 'past the month’s budget, nothing new is written')
    const fine = await make().get(wallet, { companionId: record.companionId, kind: 'birth' })
    assert.equal(fine.reading.title, 'Born under bright skies')
  } finally {
    await db.end(); await admin.query(`DROP SCHEMA ${ns} CASCADE`); await admin.end()
  }
})
