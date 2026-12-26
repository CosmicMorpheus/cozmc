/* Nightshift Salvage (working title; inside the team, Space Debris), first mission Last Ferry
   (docs/asteroid-game/PLAN.md): its rules, its bounded score, its recordings, and the switch that keeps it out of
   ordinary builds. `npm test`. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CARGO_MAX, CARGO_RADIUS, CRUISE, FERRY_TICKS, GATE_RADIUS, HAZARD_RADIUS, HULL, LANE, LIMIT_TICKS, LOOSE_TICKS, MAX_RATE, MAX_SCORE,
  APPROACH_FROM, BEHIND, DAILY_RIG, EASE_AT, GATE_AT, LAST_AT, MODULE_AT, PULSES, ROCK_AT, SPEED, STRAIGHT_AT, WAYLIGHT, rigFor, sighted, targetSpeed, type HazardKind, type Rig, type Tier,
  HANDLING, LEVELS, MAX_CHAIN, levelTicks, MIN_FINISH_TICKS, MODULES, WEAR, POINTS, RULES, SAFE_TICKS, TETHER, TICK_MS, TUG_RADIUS,
  ahead, cleanBonus, gateAhead, createSalvageState, draw, fingerprint, lapZ, layout, lockable, minDeliverTicks, nextGate, nextModule, recorder, replay,
  tickSalvage, verify, type Input, type SalvageEvent, type SalvageState,
} from '../src/arcade/games/salvageEngine'
import { salvage, MAX_PER_SECOND } from '../src/arcade/games/salvage'
import { DEMO } from '../src/arcade/games/salvageDemo'
import { AMBER, CAM, advice, covering, drawHud, lesson, solidity, H, W, ferryPose, project, threat } from '../src/arcade/games/salvageArt'
import { GAMES, IN_THE_WORKS } from '../src/arcade/games'
import { plausible } from '../src/arcade/types'
import { rng } from '../src/lib/daily'
import { DAILY_PRIZES } from '../src/config'
import { botInput, gunner, slowHands, thumb } from './salvageBot'
import { tilt } from '../src/arcade/keys'
import { RUNGS, SAMPLE, SETTLE, createPace } from '../src/arcade/games/salvagePace'
import { LONGEST, RADIO, relayName } from '../src/arcade/games/salvageRadio'

const SEEDS = [1, 2, 3, 7, 99, 555, 12345, 20261223]
/** Fly a run with a pilot, collecting what happens. */
function fly(seed: number, pilot: (s: SalvageState) => Input = botInput, until = Infinity) {
  const s = createSalvageState(seed), rec = recorder(seed), events: (SalvageEvent & { tick: number })[] = []
  while (!s.over && s.tick < until) { const input = pilot(s); rec.note(s, input); for (const e of tickSalvage(s, input)) events.push({ ...e, tick: s.tick }) }
  return { s, events, run: rec.finish(s) }
}
/** Put the tug just short of a module, on its line. */
function atModule(seed = 1, id = 0) {
  const s = createSalvageState(seed), m = s.modules[id]
  s.tug.z = m.z - 10; s.tug.x = m.x; s.tug.y = m.y
  return s
}
const run = (s: SalvageState, ticks: number, input: Input = {}) => { const events: SalvageEvent[] = []; for (let i = 0; i < ticks && !s.over; i++) events.push(...tickSalvage(s, input)); return events }

test('seeded numbers are the arcade’s own generator', () => {
  const a = { seed: 20261223 }, b = rng(20261223)
  for (let i = 0; i < 50; i++) assert.equal(draw(a), b())
})

test('the rules use only arithmetic every browser agrees on', () => {
  const source = readFileSync(new URL('../src/arcade/games/salvageEngine.ts', import.meta.url), 'utf8')
  const used = new Set([...source.matchAll(/Math\.(\w+)/g)].map(m => m[1]))
  for (const name of used) assert.ok(['sqrt', 'floor', 'ceil', 'round', 'imul', 'max'].includes(name), `Math.${name} may differ between devices`)
  assert.ok(!/Date\.|performance\.|localStorage|document\.|window\./.test(source), 'no clocks, storage or page in the rules')
})

test('a seed lays the lane out the same every time, and another seed differently', () => {
  assert.deepEqual(layout(42), layout(42))
  assert.notDeepEqual(layout(42), layout(43))
  assert.deepEqual(createSalvageState(42).hazards, layout(42).hazards)
})

test('every lane can be flown: things sit inside it, and each module is clear of the wreckage', () => {
  for (const seed of [...SEEDS, ...Array.from({ length: 200 }, (_, i) => i * 7919 + 11)]) {
    const lane = layout(seed)
    assert.equal(lane.modules.length, MODULES); assert.equal(lane.gates.length, MODULES)
    for (const h of lane.hazards) {
      assert.ok(Math.abs(h.x) + HAZARD_RADIUS[h.kind] <= LANE.halfWidth && Math.abs(h.y) + HAZARD_RADIUS[h.kind] <= LANE.halfHeight, 'wreckage inside the lane')
      assert.ok(h.z > 100 || h.z > LANE.leg, 'nothing in the tug’s face at the start')
    }
    for (const g of lane.gates) assert.ok(Math.abs(g.x) + GATE_RADIUS <= LANE.halfWidth && Math.abs(g.y) + GATE_RADIUS <= LANE.halfHeight, 'a whole ring inside the lane')
    for (const m of lane.modules) for (const h of lane.hazards) {
      const d = Math.hypot(m.x - h.x, m.y - h.y, m.z - h.z)
      assert.ok(d > HAZARD_RADIUS[h.kind] + CARGO_RADIUS + TETHER, 'room to latch a module before the next wreckage')
    }
  }
})

test('the lane is a loop: distances go the short way round', () => {
  assert.equal(lapZ(LANE.lap + 5), 5)
  assert.equal(ahead(10, LANE.lap - 20), 30)
  assert.equal(ahead(LANE.lap - 20, 10), -30)
})

test('the tug cruises on its own, flies where it is pointed and steadies when let go', () => {
  const s = createSalvageState(1)
  run(s, 60)
  assert.ok(Math.abs(s.tug.z - 60 * CRUISE) < 1e-9); assert.equal(s.tug.x, 0)
  run(s, 60, { x: 1, y: -1 })
  assert.ok(s.tug.x > 15 && s.tug.y < -15)
  run(s, 120)
  assert.ok(Math.abs(s.tug.vx) < 1e-4 && Math.abs(s.tug.vy) < 1e-4, 'it comes to rest across the lane')
  run(s, 400, { x: 1, y: 1 })
  assert.ok(s.tug.x <= LANE.halfWidth && s.tug.y <= LANE.halfHeight, 'and stays inside it')
})

test('the tow button latches only a module that is lined up, once a press', () => {
  const far = createSalvageState(1)
  assert.equal(lockable(far), null)
  assert.deepEqual(run(far, 1, { tow: true }), [])
  const s = atModule()
  assert.equal(lockable(s), s.modules[0]); assert.equal(nextModule(s), s.modules[0])
  assert.deepEqual(run(s, 1, { tow: true }), [{ type: 'latch', id: 0 }])
  assert.equal(s.towing, 0); assert.equal(s.modules[0].state, 'towed')
  assert.deepEqual(run(s, 30, { tow: true }).filter(e => e.type !== 'taut'), [], 'holding the button does nothing more')
  run(s, 1)
  assert.deepEqual(run(s, 1, { tow: true }), [{ type: 'release', id: 0 }])
  assert.equal(s.towing, -1); assert.equal(s.modules[0].state, 'loose')
})

test('the load stays on its tether, swings wide and settles behind the tug', () => {
  const s = atModule()
  run(s, 1, { tow: true })
  let widest = 0
  const check = () => {
    const m = s.modules[0], d = Math.hypot(m.x - s.tug.x, m.y - s.tug.y, m.z - (s.tug.z - 1.2))
    assert.ok(d <= s.line + 1e-6, 'never beyond the line that is out')
    assert.ok(Math.hypot(m.vx, m.vy, m.vz) <= CARGO_MAX + 1e-9, 'never faster than a load can go')
    widest = Math.max(widest, Math.abs(m.x - s.tug.x))
  }
  for (let i = 0; i < 90; i++) { tickSalvage(s); check() }
  widest = 0
  for (let i = 0; i < 50; i++) { tickSalvage(s, { x: -1 }); check() }
  for (let i = 0; i < 30; i++) { tickSalvage(s); check() }
  assert.ok(widest > 5, `a hard turn leaves the load ${widest.toFixed(1)} wide of the tug`)
  for (let i = 0; i < 200; i++) { tickSalvage(s); check() }
  const m = s.modules[0]
  assert.ok(Math.hypot(m.x - s.tug.x, m.y - s.tug.y) < 2.5, 'left alone it comes in behind')
  assert.ok(m.z < s.tug.z - TETHER * 0.8)
})

test('latching far ahead does not snatch the module back: the winch takes the line in', () => {
  const s = atModule(); s.tug.z = s.modules[0].z - 19.5
  let at = { ...s.modules[0] }
  tickSalvage(s, { tow: true })
  assert.ok(s.line > TETHER + 5, 'the line starts as long as the module is far')
  for (let i = 0; i < 200; i++) {
    const m = s.modules[0], moved = Math.hypot(m.x - at.x, m.y - at.y, m.z - at.z)
    assert.ok(moved < 1, `it moved ${moved.toFixed(1)} in one tick`)
    at = { ...m }; const line = s.line
    tickSalvage(s); assert.ok(s.line <= line)
  }
  assert.equal(s.line, TETHER)
})

test('the instruments stay on the ring until the load is through it, not just the tug', () => {
  const s = createSalvageState(20261223); let between = 0
  while (!s.over) {
    if (s.towing >= 0) {
      const { gate, distance } = gateAhead(s), m = s.modules[s.towing]
      assert.equal(gate, nextGate(s, m.z).gate)
      if (distance < 0) { between++; assert.ok(s.tug.vz < CRUISE * (SPEED.dock + 0.1), 'and the tug stays slow') }
    }
    tickSalvage(s, botInput(s))
  }
  assert.ok(between > 30, 'the tug is through well before the load')
})

test('a module through a recycler ring is delivered once, and paid once for how it was handled', () => {
  // fly it by hand: hold the tug on the ring's middle
  const t = atModule(), gate = t.gates[0]
  run(t, 1, { tow: true })
  const seen: SalvageEvent[] = []
  while (t.delivered === 0 && t.tick < 3000) seen.push(...tickSalvage(t, { x: Math.sign(Math.round(gate.x - t.tug.x)), y: Math.sign(Math.round(gate.y - t.tug.y)) }))
  const d = seen.find(e => e.type === 'deliver')
  assert.ok(d && d.type === 'deliver')
  assert.equal(d.points, POINTS.module); assert.ok([d.condition, d.steady, d.docking].every(n => n >= 0) && d.condition <= POINTS.condition && d.steady <= POINTS.steady && d.docking <= POINTS.docking)
  assert.equal(t.score, POINTS.module + d.condition + d.steady + d.docking); assert.equal(t.towing, -1); assert.equal(t.modules[0].state, 'delivered')
  const score = t.score
  run(t, 400)
  assert.equal(t.score, score, 'and nothing more for it afterwards')
  assert.equal(nextModule(t), t.modules[1])
})

test('wide of the ring is a miss: the load stays in tow for the next one', () => {
  const s = atModule(1), gate = s.gates[0]
  run(s, 1, { tow: true })
  const away = gate.x > 0 ? -1 : 1, seen: SalvageEvent[] = []
  while (ahead(gate.z, s.modules[0].z) > -5 && s.tick < 3000) {
    const input = { x: Math.sign(Math.round(away * (LANE.halfWidth - 6) - s.tug.x)), y: 0 }
    // keep clear of wreckage by brute force: this test is about the ring
    s.tug.safe = 5; s.modules[0].safe = 5
    seen.push(...tickSalvage(s, input))
  }
  assert.ok(seen.some(e => e.type === 'miss')); assert.equal(s.delivered, 0); assert.equal(s.towing, 0); assert.equal(s.score, 0)
})

test('a module let go drifts, settles in the lane and can be latched again', () => {
  const s = atModule()
  run(s, 1, { tow: true }); run(s, 60); run(s, 1, { tow: true })
  assert.equal(s.modules[0].state, 'loose')
  const events = run(s, LOOSE_TICKS + 5)
  assert.ok(events.some(e => e.type === 'settle'))
  const m = s.modules[0]
  assert.equal(m.state, 'adrift'); assert.ok(m.z >= 0 && m.z < LANE.lap); assert.equal(Math.hypot(m.vx, m.vy, m.vz), 0)
  assert.equal(nextModule(s)?.id === 0 || nextModule(s)?.id === 1, true)
})

test('wreckage costs the tug a point of hull; the third ends the shift with what was earned', () => {
  const s = createSalvageState(1), h = s.hazards[0]
  s.tug.x = h.x; s.tug.y = h.y; s.tug.z = h.z - 12
  const first = run(s, 40)
  assert.deepEqual(first.filter(e => e.type === 'bump'), [{ type: 'bump', who: 'tug', kind: h.kind }])
  assert.equal(s.hull, HULL - 1); assert.equal(s.bumps, 1); assert.equal(s.tug.safe > 0, true)
  assert.equal(cleanBonus(s), POINTS.clean - POINTS.bump)
  for (let hit = 2; hit <= HULL; hit++) {
    run(s, SAFE_TICKS + 1)
    const next = s.hazards.find(x => ahead(x.z, s.tug.z) > 20)!
    s.tug.x = next.x; s.tug.y = next.y; s.tug.z = s.tug.z + ahead(next.z, s.tug.z) - 12
    run(s, 40)
  }
  assert.equal(s.over, true); assert.equal(s.reason, 'hull'); assert.equal(s.score, 0)
  assert.deepEqual(tickSalvage(s), [], 'nothing happens after the end')
})

test('a load that swings into wreckage costs its condition, not hull', () => {
  const s = atModule()
  run(s, 1, { tow: true }); run(s, 80)
  const m = s.modules[0], h = s.hazards.find(x => ahead(x.z, m.z) > 10)!
  // carry tug and load up to the wreckage, the load on its line and the tug well clear to one side
  const shift = ahead(h.z, m.z) - 6
  s.tug.z += shift; m.z += shift; m.x = h.x; m.y = h.y; s.tug.x = h.x + (h.x > 0 ? -1 : 1) * 10; s.tug.y = h.y; m.vx = 0; m.vy = 0
  const events = run(s, 40)
  assert.ok(events.some(e => e.type === 'bump' && e.who === 'cargo'))
  assert.equal(s.hull, HULL); assert.ok(s.bumps >= 1); assert.equal(cleanBonus(s), POINTS.clean); assert.ok(m.condition <= 1 - WEAR.scrape)
})

test('with the lane clear the ferry crosses, and the contract pays in full, once', () => {
  for (const seed of SEEDS) {
    const { s, events } = fly(seed)
    assert.equal(s.reason, 'ferry', `seed ${seed}`)
    const delivered = events.filter(e => e.type === 'deliver'), clear = events.find(e => e.type === 'lane-clear')!, over = events.at(-1)!
    assert.equal(delivered.length, MODULES)
    assert.equal(over.type, 'over'); assert.equal(over.tick - clear.tick, FERRY_TICKS - 1)
    const precision = delivered.reduce((sum, e) => sum + (e.type === 'deliver' ? e.condition + e.steady + e.docking : 0), 0)
    assert.equal(s.score, MODULES * POINTS.module + precision + POINTS.ferry + cleanBonus(s))
    assert.ok(s.score <= MAX_SCORE)
    assert.ok(s.tick >= MIN_FINISH_TICKS, 'no run finishes sooner than the rules allow')
    delivered.forEach((e, i) => assert.ok(e.tick >= minDeliverTicks(i), `delivery ${i + 1} at tick ${e.tick}`))
    assert.ok(s.score / (s.tick / 60) <= MAX_RATE)
  }
})

test('rough handling scores clearly less than smooth, on the same lanes', () => {
  const mean = (pilot: () => (s: SalvageState) => Input) => { const all = SEEDS.map(x => fly(x, pilot()).s).filter(s => s.reason === 'ferry').map(s => s.handling); assert.ok(all.length >= 4); return all.reduce((a, b) => a + b, 0) / all.length }
  const smooth = mean(() => botInput), rough = mean(() => slowHands(24))
  assert.ok(smooth - rough > 40, `smooth ${smooth.toFixed(0)}, rough ${rough.toFixed(0)}`)
})

test('every radio line fits a phone', () => {
  for (const line of Object.values(RADIO)) { const { speaker, text } = typeof line === 'function' ? line(2) : line; assert.ok(speaker && text.length <= LONGEST, text) }
  assert.deepEqual([0, 1, 2].map(relayName), ['Relay 07', 'Relay 08', 'Relay 09'])
})

test('nothing pays for waiting: an idle shift ends on time with what it earned', () => {
  const s = createSalvageState(5)
  s.tug.x = LANE.halfWidth - 2; s.tug.y = LANE.halfHeight - 2   // parked in a corner of the lane, clear of everything
  const quiet = (st: SalvageState) => { st.tug.safe = 2; return {} }
  while (!s.over) tickSalvage(s, quiet(s))
  assert.equal(s.reason, 'time'); assert.equal(s.tick, LIMIT_TICKS); assert.equal(s.score, 0)
  // and a shift that runs out with modules delivered keeps them, without the ferry or the clean-flying bonus
  const part = fly(7, botInput, 2400).s
  assert.ok(part.delivered >= 1 && !part.over)
  const score = part.score
  while (!part.over) { part.tug.safe = 2; if (part.towing >= 0) part.modules[part.towing].safe = 2; tickSalvage(part, { x: Math.sign(Math.round(LANE.halfWidth - 3 - part.tug.x)), y: Math.sign(Math.round(LANE.halfHeight - 3 - part.tug.y)) }) }
  assert.equal(part.reason, 'time'); assert.ok(part.score >= score && part.score <= MODULES * (POINTS.module + HANDLING))
})

test('the board’s limits sit above every real run, and not far above', () => {
  assert.equal(salvage.maxScore, MAX_CHAIN); assert.equal(MAX_CHAIN, 37_000); assert.equal(MAX_SCORE, 1850)
  assert.deepEqual(salvage.dailyLimits, { maxScore: MAX_SCORE, maxPerSecond: MAX_PER_SECOND })
  assert.equal(LIMIT_TICKS, levelTicks(1))
  assert.ok(MAX_RATE <= MAX_PER_SECOND && MAX_PER_SECOND < MAX_RATE + 1)
  for (const seed of SEEDS) { const { s } = fly(seed); assert.ok(plausible(salvage, s.score, s.tick * TICK_MS), `seed ${seed}`) }
  // the fastest finish the rules allow, and the fastest each delivery can come
  assert.ok(plausible(salvage, MAX_SCORE, MIN_FINISH_TICKS * TICK_MS))
  for (let i = 0; i < MODULES; i++) assert.ok(plausible(salvage, (i + 1) * (POINTS.module + HANDLING), minDeliverTicks(i) * TICK_MS))
  // Free Play adds up level by level, never faster; a Daily run is one mission, so it can't claim more than one pays
  for (let l = 1; l <= LEVELS; l++) for (let i = 0; i <= MODULES; i++) assert.ok(plausible(salvage, (l - 1) * MAX_SCORE + i * (POINTS.module + HANDLING), ((l - 1) * MIN_FINISH_TICKS + (i ? minDeliverTicks(i - 1) : 0)) * TICK_MS))
  assert.equal(plausible(salvage, MAX_CHAIN + 1, 1e9), false)
  assert.equal(plausible(salvage, MAX_SCORE + 1, 10 * 60_000), true); assert.equal(plausible(salvage, MAX_SCORE + 1, 10 * 60_000, undefined, 20811), false)
  assert.equal(plausible(salvage, MAX_SCORE, 10 * 60_000, undefined, 20811), true)
  assert.equal(plausible(salvage, MAX_SCORE, 20_000), false, 'a full contract in 20 seconds is not possible')
})

test('a run’s inputs replay to the same end, tick for tick', () => {
  for (const seed of SEEDS.slice(0, 4)) {
    const { s, run } = fly(seed)
    assert.equal(run.rules, RULES); assert.equal(run.ticks, s.tick); assert.equal(run.score, s.score)
    const again = replay(run)
    assert.deepEqual(again, s); assert.equal(fingerprint(again), fingerprint(s))
    assert.deepEqual(verify(run), { ok: true, score: s.score, ticks: s.tick, why: '' })
    assert.deepEqual(JSON.parse(JSON.stringify(run)), run, 'a recording is plain data')
  }
})

test('a recording that claims more than it flew does not verify', () => {
  const { run } = fly(3)
  assert.equal(verify({ ...run, score: run.score + 50 }).ok, false)
  assert.equal(verify({ ...run, ticks: run.ticks - 400 }).ok, false)
  assert.equal(verify({ ...run, rules: RULES + 1 }).ok, false)
  assert.equal(verify({ ...run, seed: run.seed + 1 }).ok, false, 'another day’s lane')
  assert.equal(verify({ ...run, changes: run.changes.filter(c => c[3] === 0) }).ok, false, 'without its latches')
})

test('the cabinet’s demo is a whole contract that still replays under these rules', () => {
  // if this fails after a change to the rules: raise RULES in salvageEngine.ts and run  npx tsx tests/makeSalvageDemo.ts
  assert.equal(DEMO.rules, RULES)
  const end = replay(DEMO)
  assert.equal(verify(DEMO).ok, true); assert.equal(end.reason, 'ferry'); assert.equal(fingerprint(end), DEMO.fingerprint)
})

test('the instruments line up with the chase camera', () => {
  const eye = { x: 0, y: CAM.up }
  const tug = project(eye, 0, 0, 0)!
  assert.ok(Math.abs(tug.x - W / 2) < 1e-9 && tug.y > H / 2 && tug.y < H * 0.8, 'the tug sits below the middle of the screen')
  const far = project(eye, 0, 0, 500)!
  assert.ok(far.y < tug.y && far.scale < tug.scale, 'the lane runs up the screen and away')
  assert.ok(project(eye, 10, 0, 50)!.x > W / 2)
  assert.equal(project(eye, 0, 0, -CAM.back - 5), null, 'nothing behind the camera is drawn')
  const s = createSalvageState(1), h = s.hazards[0]
  s.tug.x = h.x; s.tug.y = h.y; s.tug.z = h.z - 40
  assert.equal(threat(s, h), 'tug'); s.tug.x = h.x > 0 ? h.x - 25 : h.x + 25
  assert.equal(threat(s, h), '')
  assert.equal(ferryPose(s).crossing, 0)
  assert.ok(Math.abs(ferryPose(s).x) > LANE.halfWidth, 'the ferry waits outside the lane')
  assert.ok(nextGate(s, 0).distance > 0)
})

test('it is a released game, and a prize game from 31 Dec 2026, never before', () => {
  assert.ok(GAMES.includes(salvage), 'tests run as an ordinary build does'); assert.ok(!IN_THE_WORKS.includes(salvage))
  assert.equal(salvage.playtest, undefined)
  assert.ok(!(DAILY_PRIZES.rotation as readonly string[]).includes(salvage.id))
  assert.equal(DAILY_PRIZES.rotationUpdates.find(u => u.rotation.includes(salvage.id))?.start, '2026-12-31')
})

test('the cabinet: a stick, a laser button and a tow button, three points of hull, a 4:3 screen', () => {
  assert.equal(salvage.id, 'nightshift-salvage')
  assert.deepEqual(salvage.touch, ['stick', 'laser', 'tow']); assert.equal(salvage.maxLives, HULL)
  assert.equal(salvage.width / salvage.height, 4 / 3); assert.equal(salvage.pauseButton, true)
})

test('the picture steps down only for a device that is really slow', () => {
  const play = (p: ReturnType<typeof createPace>, seconds: number, ms: (rung: number) => number) => { const said: string[] = []; for (let t = 0; t < seconds * 1000;) { const f = ms(p.rung); t += f; const s = p.frame(f); if (s) said.push(s) } return said }
  assert.deepEqual(play(createPace(0), 60, () => 16.7), [], 'smooth: left alone')
  const once = createPace(0); for (let i = 0; i < SETTLE; i++) once.frame(16.7); for (let i = 0; i < SAMPLE; i++) once.frame(40); assert.deepEqual(play(once, 20, () => 16.7), [], 'one bad second is a hiccup')
  const middling = createPace(0); assert.deepEqual(play(middling, 60, r => r < 2 ? 30 - r * 4 : 16.7), ['down', 'down']); assert.equal(middling.rung, 2, 'stops where it is smooth')
  assert.equal(play(createPace(0), 120, r => 90 - r * 8).at(-1), 'out', 'too slow at every setting: the classic picture')
  const saving = createPace(2); assert.deepEqual(play(saving, 120, () => 33.3), ['down', 'down', 'back']); assert.equal(saving.rung, 2, 'held to 30 a second to save the battery: the good picture stays')
  assert.ok(RUNGS.every((r, i) => !i || r.lines < RUNGS[i - 1].lines))
})

test('a little tilt is a little turn, on a stick and in the rules', () => {
  const across = (x: number) => { const s = createSalvageState(3); for (let i = 0; i < 40; i++) tickSalvage(s, { x }); return s.tug.x }
  assert.equal(across(0), 0); assert.equal(across(-0.5), -across(0.5)); assert.ok(across(0.3) > 0 && across(0.3) < across(0.6) && across(0.6) < across(1))
  assert.equal(across(5), across(1), 'nothing steers harder than full'); assert.equal(across(NaN), 0)
  assert.equal(tilt(0.1), 0, 'a resting thumb does nothing'); assert.ok(tilt(0.3) > 0 && tilt(0.3) < 0.3, 'gentle near the middle'); assert.equal(tilt(-0.5), -tilt(0.5))
  assert.equal(tilt(Math.SQRT1_2), 1, 'into a corner: full both ways, as two held keys')
})

test('a run flown with part tilts plays back exactly', () => {
  const s = createSalvageState(77), rec = recorder(77)
  while (!s.over) { const i = thumb(s); rec.note(s, i); tickSalvage(s, i) }
  const run = rec.finish(s); assert.ok(run.changes.some(c => Math.abs(c[1]) > 0 && Math.abs(c[1]) < 10)); assert.ok(run.changes.every(c => c.every(Number.isInteger)))
  assert.ok(verify(run).ok); assert.equal(fingerprint(replay(run)), fingerprint(s))
})

test('a load right in front of the tug is seen through; one swung clear is solid', () => {
  const s = createSalvageState(3), m = s.modules[0], eye = { x: 0, y: CAM.up }; assert.equal(covering(s, eye), 0)
  s.towing = 0; m.state = 'towed'; m.x = 0; m.y = 1.5; m.z = s.tug.z - 5; assert.ok(covering(s, eye) > 0.95)
  m.x = 11; assert.equal(covering(s, eye), 0); m.x = 0; m.z = s.tug.z + 12; assert.equal(covering(s, eye), 0, 'still ahead: it hides nothing')
  assert.ok(solidity(1) > 0.15 && solidity(0) === 1)
})

test('the first satellite is the lesson: a pilot who never steers can latch it, and nothing is in the way', () => {
  for (let i = 0; i < 300; i++) {
    const s = createSalvageState(i * 7919 + 5), gate = s.gates[0]
    while (s.towing < 0 && s.tick < 1200) assert.ok(!tickSalvage(s, { tow: lockable(s) != null }).some(e => e.type === 'bump'))
    assert.ok(ahead(s.modules[0].z, s.tug.z) > 40, 'with a second and a half to do it in')
    assert.equal(s.towing, 0, `seed ${s.seed}: latched without steering`)
    // then slow hands, a look twice a second, that know nothing of wreckage
    let held: Input = {}
    while (s.delivered === 0 && s.tick < 2400) {
      if (s.tick % 30 === 0) held = { x: Math.sign(Math.round((gate.x - s.tug.x) / 3)) * 0.5, y: Math.sign(Math.round((gate.y - s.tug.y) / 3)) * 0.5 }
      assert.ok(!tickSalvage(s, held).some(e => e.type === 'bump' || e.type === 'miss'), `seed ${s.seed}`)
    }
    assert.equal(s.delivered, 1)
  }
})

test('the lesson says one thing at a time, in the order it is needed', () => {
  const s = createSalvageState(3), said: string[] = []
  while (s.delivered === 0) { const now = lesson(s, 'SPACE'); if (now && now !== said.at(-1)) said.push(now); const r = s.hazards.find(h => h.kind === 'rock')!, at = /ROCK/.test(now); tickSalvage(s, at ? { x: (r.x - s.tug.x) / 4, y: (r.y - s.tug.y) / 4, fire: now.startsWith('TAP') && s.tick % 10 < 4 } : botInput(s)) }
  assert.deepEqual(said, ['OPTIONAL · AIM AT THE SMALL ROCK', 'TAP F TO BURST ROCK · OPTIONAL', 'STEER TO THE BLUE CIRCLE', 'GET READY TO PRESS SPACE', 'PRESS SPACE TO LATCH IT', 'LATCHED. IT SWINGS WIDE BEHIND YOU', 'SMALL TURNS: AIM FOR THE BLUE RING', 'HOLD STEADY: BRING THE LOAD THROUGH'])
  assert.ok(said.every(x => x.length <= 38))
})

/* ---------- Waylight, and the speeds ---------- */

/** An empty stretch of lane with one thing in it, `dz` ahead of the tug and `x` to the side. */
function range(tier: Tier, kind: HazardKind, x = 0, dz = 60) {
  const s = createSalvageState(3, { tier, fast: false }), h = { ...s.hazards[0], kind, x, y: 0, z: dz }
  s.hazards = [h]; s.modules.forEach(m => { m.state = 'delivered' })
  return { s, h }
}
const tapFire = (s: SalvageState, hold = 3) => [...run(s, hold, { fire: true }), ...run(s, 28)]
const kinds = (ev: SalvageEvent[]) => ev.map(e => e.type).filter(t => t !== 'fire' && t !== 'charged')

test('Rivet Spark: one straight pulse bursts small wreckage, three break a medium asteroid, and no more than that', () => {
  { const { s, h } = range(1, 'rock'); assert.deepEqual(kinds(tapFire(s)), ['burst']); assert.ok(h.gone) }
  { const { s, h } = range(1, 'rock', 7); assert.deepEqual(kinds(tapFire(s)), []); assert.ok(!h.gone, 'nothing to the side') }
  { const { s, h } = range(1, 'asteroid', 0, 100); assert.deepEqual(kinds([...tapFire(s), ...tapFire(s)]), ['crack', 'crack']); assert.ok(!h.gone); assert.deepEqual(kinds(tapFire(s)), ['burst']); assert.ok(h.gone) }
  { const { s, h } = range(1, 'marked'); assert.deepEqual(kinds(tapFire(s, 50)), ['shrug']); assert.ok(!h.gone, 'too big for it, however long it is held') }
})

test('Riverfork: the same tap also sends a pulse out to each side', () => {
  for (const tier of [2, 3] as const) for (const x of [-7, 0, 7]) { const { s, h } = range(tier, 'rock', x); run(s, 1, { fire: true }); run(s, 1); assert.equal(s.shots.length, 3); run(s, 28); assert.ok(h.gone, `tier ${tier}, ${x} to the side`) }
})

test('Farbank Bell: held until the ring closes, one shot splits the marked asteroid in two, and it has to cool', () => {
  const { s, h } = range(3, 'marked', 0, 100)
  assert.equal(sighted(s)?.takes, 'charge')
  assert.deepEqual(kinds(tapFire(s, WAYLIGHT.charge - 1)), ['shrug'], 'let go early it is only a tap'); assert.ok(!h.gone)
  assert.equal(run(s, WAYLIGHT.charge, { fire: true }).filter(e => e.type === 'charged').length, 1)
  const ev = run(s, 1); assert.deepEqual(ev, [{ type: 'fire', big: true }]); assert.equal(s.shots.length, 1); assert.equal(s.cool, WAYLIGHT.cool)
  assert.deepEqual(kinds(run(s, 25)), ['split']); assert.ok(h.gone)
  const [a, b] = s.hazards.filter(x => x.kind === 'half'); assert.equal(s.hazards.length, 3)
  const gap = b.x - a.x; run(s, 60); assert.ok(b.x - a.x > gap + 8, 'the pieces part')
  run(s, 200); const wide = b.x - a.x; run(s, 60); assert.equal(b.x - a.x, wide, 'and then hold still')
  s.cool = 50; run(s, 20, { fire: true }); assert.equal(s.charge, 0, 'no charge while it cools')
})

test('salvage is never harmed: a module adrift, one in tow and what the laser cannot break all shrug it off', () => {
  const s = atModule(1); s.hazards = []
  const before = { ...s.modules[0] }
  assert.deepEqual(kinds(run(s, 1, { fire: true })), []); run(s, WAYLIGHT.charge - 1, { fire: true })
  const t = atModule(1); t.hazards = []; t.tug.z = t.modules[0].z - 60
  assert.deepEqual(kinds([...run(t, WAYLIGHT.charge, { fire: true }), ...run(t, 20)]), ['shrug']); assert.deepEqual({ ...t.modules[0] }, before)
  for (const kind of ['booster', 'truss', 'half'] as const) { const { s, h } = range(3, kind, 0, 100); assert.deepEqual(kinds([...run(s, WAYLIGHT.charge, { fire: true }), ...run(s, 28)]), ['shrug']); assert.ok(!h.gone && !PULSES[kind]) }
  // and once the ferry is crossing there is nothing to fire
  const f = createSalvageState(1); f.ferry = 1; run(f, 60, { fire: true }); run(f, 3); assert.equal(f.shots.length, 0)
})

test('the tow button works the same while the laser is held, charged or fired', () => {
  const s = atModule()
  run(s, 5, { fire: true })
  assert.ok(run(s, 1, { fire: true, tow: true }).some(e => e.type === 'latch')); assert.equal(s.towing, 0)
  run(s, 30, { fire: true }); assert.ok(run(s, 1, { fire: true, tow: true }).some(e => e.type === 'release')); assert.equal(s.modules[0].state, 'loose')
})

test('nothing broken is worth a point', () => {
  for (const kind of ['rock', 'fragment', 'asteroid', 'marked'] as const) { const { s } = range(3, kind, 0, 100); for (let i = 0; i < 4; i++) tapFire(s, kind === 'marked' ? 50 : 3); assert.ok(s.hazards[0].gone, kind); assert.equal(s.score, 0) }
})

test('a charged shot swings the load out, a tap does not', () => {
  const swung = (hold: number) => { const s = atModule(); s.hazards = []; run(s, 1, { tow: true }); run(s, 240); const m = s.modules[0], at = m.x - s.tug.x; run(s, hold, { fire: true }); run(s, 1); let most = 0; for (let i = 0; i < 60; i++) { run(s, 1); most = Math.max(most, Math.abs(m.x - s.tug.x - at)) } return most }
  assert.ok(swung(WAYLIGHT.charge) > 3, `it swings ${swung(WAYLIGHT.charge).toFixed(1)}`); assert.ok(swung(3) < 1)
})

test('the marked asteroid sits on the tow line of the second and third satellites, never the first', () => {
  for (let i = 0; i < 200; i++) {
    const lane = layout(i * 7919 + 5), marked = lane.hazards.filter(h => h.kind === 'marked')
    assert.deepEqual(marked.map(h => h.z), [LANE.leg + ROCK_AT, 2 * LANE.leg + ROCK_AT])
    marked.forEach((h, k) => { const m = lane.modules[k + 1], g = lane.gates[k + 1], t = (ROCK_AT - MODULE_AT) / (GATE_AT - MODULE_AT); assert.ok(Math.hypot(m.x + (g.x - m.x) * t - h.x, m.y + (g.y - m.y) * t - h.y) < HAZARD_RADIUS.marked, 'a load towed straight at the ring would hit it') })
  }
})

test('the bend is a choice: wide or through an early split both bring every load home, a late shot costs it', () => {
  const clips = (pilot: () => (s: SalvageState) => Input, rig: Rig = DAILY_RIG) => {
    let hit = 0, split = 0, points = 0
    for (let i = 0; i < 12; i++) { const s = createSalvageState(i * 7919 + 5, rig), p = pilot(); while (!s.over) for (const e of tickSalvage(s, p(s))) { if (e.type === 'split') split++; if (e.type === 'bump' && (e.kind === 'half' || e.kind === 'marked')) hit++ } assert.equal(s.reason, 'ferry'); points += s.score / 12 }
    return { hit, split, points }
  }
  const wide = clips(() => thumb), early = clips(() => gunner(70)), late = clips(() => gunner(24))
  assert.deepEqual([wide.hit, wide.split], [0, 0]); assert.deepEqual([early.hit, early.split], [0, 24]); assert.ok(late.hit >= 12, `${late.hit} of 24`)
  assert.ok(Math.abs(early.points - wide.points) < 20, `neither way is the one to take: ${wide.points.toFixed(0)} wide, ${early.points.toFixed(0)} through`)
  assert.ok(wide.points - late.points > 15)
  assert.equal(clips(() => gunner(70), { tier: 1, fast: false }).split, 0)   // Rivet Spark can't split it: its pilot goes round
})

test('the starter laser is enough: a pilot who goes round finishes every contract, at the higher speed too', () => {
  for (let i = 0; i < 20; i++) for (const rig of [rigFor(0), rigFor(3)]) { const s = createSalvageState(i * 104729 + 1, rig); while (!s.over) tickSalvage(s, botInput(s)); assert.equal(s.reason, 'ferry') }
})

test('the speeds: cruise, 110% on the open straight, cruise by the rock, 70% for the gate, and no jolt between', () => {
  for (const [rig, top] of [[DAILY_RIG, SPEED.straight], [rigFor(3), SPEED.fast]] as const) {
    const s = createSalvageState(20261224, rig), at: Record<string, number> = {}; let was = s.tug.vz
    while (!s.over) {
      const z = lapZ(s.tug.z); tickSalvage(s, botInput(s)); const now = lapZ(s.tug.z), share = s.tug.vz / CRUISE
      if (s.ferry === 0) assert.ok(Math.abs(s.tug.vz - was) <= CRUISE * 0.03, 'eased'); was = s.tug.vz
      for (const [name, where] of [['launch', 60], ['module', MODULE_AT - 46], ['straight', EASE_AT - 1], ['rock', ROCK_AT], ['last', LAST_AT], ['gate', GATE_AT - 10]] as const) for (let leg = 0; leg < 3; leg++) if (z < leg * LANE.leg + where && now >= leg * LANE.leg + where) at[name + leg] = share
    }
    for (let leg = 0; leg < 3; leg++) {
      const near = (name: string, want: number) => assert.ok(Math.abs(at[name + leg] - want) < 0.02, `${name} ${leg}: ${at[name + leg]}, not ${want}`)
      if (!leg) near('launch', 1); near('module', 1); near('straight', top); near('rock', 1); near('last', 1); near('gate', SPEED.dock)
    }
  }
  assert.ok(GATE_AT - APPROACH_FROM > LAST_AT, 'the slowdown starts past the last wreckage')
  const empty = createSalvageState(1); empty.tug.z = STRAIGHT_AT + 10; assert.equal(targetSpeed(empty), 1, 'only with a load on')
})

test('Free Play earns the laser a contract at a time; every Daily run has the same', () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(rigFor), [{ tier: 1, fast: false }, { tier: 2, fast: false }, { tier: 3, fast: false }, { tier: 3, fast: true }, { tier: 3, fast: true }])
  const daily = (rig: Rig) => { const s = createSalvageState(9, rig), rec = recorder(9, 70), p = gunner(60); let splits = 0; while (!s.over) { const i = p(s); rec.note(s, i); splits += tickSalvage(s, i).filter(e => e.type === 'split').length } return { s, splits, run: rec.finish(s) } }
  const one = daily(DAILY_RIG), two = daily(DAILY_RIG)
  assert.deepEqual(one.run, two.run); assert.equal(one.splits, 2); assert.ok(verify(one.run).ok); assert.equal(fingerprint(replay(one.run)), fingerprint(one.s))
  assert.equal(verify(daily(rigFor(3)).run).ok, false, 'a Daily run flown with something else does not count')
  assert.equal(verify({ ...one.run, tier: 1 }).ok, false)
})

test('wreckage dead ahead keeps its amber warning, whatever the laser: only what the sights mark goes without', () => {
  for (const tier of [1, 2, 3] as const) for (const kind of ['booster', 'truss', 'half', 'rock'] as const) {
    const { s } = range(tier, kind, 0, 40), colours: string[] = []
    const ctx = new Proxy({ stroke() { colours.push(String((this as any).strokeStyle)) }, measureText: () => ({ width: 9 }) } as any, { get: (o, k) => k in o ? o[k] : () => {} })
    drawHud(ctx, s, { eye: { x: 0, y: CAM.up }, time: 1, reduced: false, running: true, paused: false, prompt: 'SPACE' })
    assert.equal(threat(s, s.hazards[0]), 'tug'); assert.equal(colours.includes(AMBER), kind !== 'rock', `${kind}, tier ${tier}`)
  }
})

test('tapping quickly never fires less than tapping slowly', () => {
  const pulses = (every: number) => { const { s } = range(1, 'truss', 20); let n = 0; for (let i = 0; i < 600; i++) n += tickSalvage(s, { fire: i % every < every * 0.4 }).filter(e => e.type === 'fire').length; return n }
  for (let every = 6; every < 20; every++) assert.equal(pulses(every), Math.ceil(600 / every), `a tap every ${every} ticks`)
})

test('wreckage is put back once it is well behind, so an empty lap flown to clear it earns nothing', () => {
  const s = createSalvageState(5), marked = s.hazards.find(h => h.kind === 'marked')!, start = s.hazards.map(h => `${h.kind} ${h.x} ${h.y} ${h.z}`)
  marked.gone = true; s.hazards.push({ ...marked, kind: 'half', gone: false, x: 30 }); s.hazards.push({ ...marked, kind: 'half', gone: false, x: -30 })
  s.tug.z = marked.z + BEHIND - 4; s.tug.x = 0; run(s, 1); assert.ok(marked.gone); assert.equal(s.hazards.length, start.length + 2, 'not while a load could be near it')
  run(s, 12); assert.ok(!marked.gone); assert.deepEqual(s.hazards.map(h => `${h.kind} ${h.x} ${h.y} ${h.z}`), start)
  // a whole empty lap, every rock gone behind it, meets the same lane again
  const t = createSalvageState(5); t.hazards.forEach(h => { h.gone = true; h.hits = 1 }); t.tug.safe = 1e9; run(t, 5200 < LANE.lap * 3 ? 5200 : LANE.lap * 3)
  assert.ok(t.hazards.every(h => !h.gone && !h.hits) && t.hazards.length === start.length)
})

test('a newcomer who does what the sights say brings the load through, however late they begin', () => {
  let split = 0, wide = 0
  for (const from of [110, 80, 70, 60, 50, 40]) for (let i = 0; i < 10; i++) {
    const s = createSalvageState(i * 7919 + 5); let told = 0, was = '', clips = 0
    while (!s.over) {
      const h = s.towing < 0 ? undefined : s.hazards.find(o => o.kind === 'marked' && !o.gone && o.z > lapZ(s.tug.z) + 6 && o.z < lapZ(s.tug.z) + 200), dz = h ? h.z - lapZ(s.tug.z) : 999
      const word = h ? advice(s, h, 'F', sighted(s)?.at === h) : ''; told = word === was ? told + 1 : 0; was = word
      const reacted = told >= 15, shoot = h && word !== 'GO WIDE' && dz < from
      const hold = Boolean(shoot && (word === 'HOLD F' ? reacted : s.charge > 0 && !(word === 'LET GO OF F' && reacted)))
      const steer = s.charge || (shoot && hold) ? { x: (h ? h.x - s.tug.x : 0) / 5, y: (h ? h.y - s.tug.y : 0) / 5 } : thumb(s)
      for (const e of tickSalvage(s, { ...thumb(s), ...steer, fire: hold })) { if (e.type === 'split') split++; if (e.type === 'bump' && e.who === 'cargo' && (e.kind === 'half' || e.kind === 'marked')) clips++ }
    }
    if (!clips) wide++
  }
  assert.ok(split > 20, `${split} split`); assert.ok(wide >= 57, `${wide} of 60 runs with no load clipped`)
})
