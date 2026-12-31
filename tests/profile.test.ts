/* A player's progress (src/lib/profile.ts) with the site open in two tabs: what one has saved is never undone by the other, however late that one hears of
   it; and where nothing can be saved, the visit goes on from memory. */
import assert from 'node:assert/strict'
import { test } from 'node:test'

const KEY = 'cozmc-profile-v1', kept = new Map<string, string>()
let blocked = false
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => { if (blocked) throw new Error('blocked'); return kept.get(k) ?? null }, setItem: (k: string, v: string) => { if (blocked) throw new Error('blocked'); kept.set(k, v) }, removeItem: (k: string) => kept.delete(k),
} })
const { bump, getProfile, recordRun, sawQuote, setSkin, unlock } = await import('../src/lib/profile')
const saved = () => JSON.parse(kept.get(KEY) ?? '{}')
/** The other tab saves something; this one isn't told. */
const elsewhere = (change: (p: any) => void) => { const p = saved(); change(p); kept.set(KEY, JSON.stringify(p)) }

test('whatever this tab saves, what another one saved a moment ago stays', () => {
  recordRun('moonshot', 100, null)
  const changes: [string, () => void][] = [['a line that was read', () => sawQuote(7)], ['a badge', () => unlock('posted')], ['a count', () => bump('lines', 3)], ['a skin', () => setSkin('moonshot', 'gold')], ['a run', () => recordRun('moonshot', 50, null)]]
  changes.forEach(([what, change], i) => {
    const score = 2000 + i
    elsewhere(p => { p.best['moon-bounce'] = score; p.counters.stars = score })
    change()
    assert.deepEqual([saved().best['moon-bounce'], saved().counters.stars, saved().best.moonshot], [score, score, 100], what); assert.equal(getProfile().best['moon-bounce'], score, `${what}: and it shows here`)
  })
  assert.deepEqual([saved().counters.lines, saved().skins.moonshot, saved().counters.quotesSeen], [3, 'gold', 1])
})
test('two tabs finish a run each: the better one counts, and a badge is given once', () => {
  elsewhere(p => { p.best['brick-by-brick'] = 900; p.achievements.quad = 5 })
  assert.deepEqual(recordRun('brick-by-brick', 700, null).newBest, false); assert.equal(saved().best['brick-by-brick'], 900)
  assert.equal(unlock('quad'), false); assert.equal(saved().achievements.quad, 5)
})
test('where the browser saves nothing, the visit goes on from memory', () => {
  blocked = true
  assert.equal(recordRun('infinity', 10, null).newBest, true); assert.equal(recordRun('infinity', 5, null).newBest, false); assert.equal(bump('stars'), 2005)
  blocked = false; kept.clear()
  assert.equal(recordRun('infinity', 20, null).newBest, true); assert.equal(saved().best['moon-bounce'], 2004, 'and nothing of it is lost once it can be saved')
})
