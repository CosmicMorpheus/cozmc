/** Writes src/arcade/games/salvageDemo.ts: one whole contract flown by the test pilot, as recorded inputs.
 * Run it again whenever the rules change (tests/salvage.test.ts says when):  npx tsx tests/makeSalvageDemo.ts */
import { writeFileSync } from 'node:fs'
import { createSalvageState, fingerprint, recorder, tickSalvage } from '../src/arcade/games/salvageEngine'
import { gunner } from './salvageBot'

const SEED = 20261223, fly = gunner(60)
const s = createSalvageState(SEED), rec = recorder(SEED)
while (!s.over) { const input = fly(s); rec.note(s, input); tickSalvage(s, input) }
const run = rec.finish(s)
writeFileSync(new URL('../src/arcade/games/salvageDemo.ts', import.meta.url), `/** One whole Last Ferry contract, as recorded inputs: the cabinet plays it before a run starts, and replays it
 * unseen to check that this device works the rules out exactly as every other (the fingerprint must match).
 * Written by tests/makeSalvageDemo.ts: don't edit it by hand. */
import type { Recording } from './salvageEngine'

export const DEMO: Recording & { fingerprint: string } = {
  rules: ${run.rules}, seed: ${run.seed}, tier: ${run.tier}, fast: ${run.fast}, ticks: ${run.ticks}, score: ${run.score}, fingerprint: '${fingerprint(s)}',
  changes: ${JSON.stringify(run.changes)},
}
`)
console.log(`salvageDemo.ts: ${run.changes.length} changes, ${run.ticks} ticks, score ${run.score}, fingerprint ${fingerprint(s)}`)
