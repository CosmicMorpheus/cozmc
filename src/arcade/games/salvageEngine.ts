/** Nightshift Salvage (internal title: Space Debris), first mission "Last Ferry": the rules. A fixed-step, seeded
 * simulation with no clocks, rendering, storage or browser APIs. One call to tickSalvage is one 1/60 s tick; the
 * same seed and the same inputs on the same ticks replay the same run, on any device. Only + - * / , Math.sqrt and
 * Math.floor touch gameplay numbers: browsers agree on those to the last bit.
 *
 * The contract: a salvage tug cruises forward along the old Earth departure lane, seen from behind. Three dead
 * satellite modules sit in the lane. Latch one, tow it past the wreckage on a tether (it swings wide behind you),
 * and bring it through a recycler gate. With all three gone, the lane lights turn green and the last ferry crosses.
 * Waylight, the tug's salvage laser, clears a way for the load: a tap bursts small wreckage, a charged shot splits a marked
 * asteroid in two, and its recoil swings whatever is in tow. Nothing it breaks is worth a point.
 * The lane is a loop, so a module you miss comes round again, until the five-minute shift ends.
 *
 * The score is bounded at 1,850 and pays each thing once: 150 a module and up to 150 for how it was handled (its
 * condition, how steadily it was towed, how well it docked), 900 for the ferry crossing and up to 50 for bringing the
 * tug home unhurt. Nothing pays for waiting.
 *
 * That is a Daily run, and one level of Free Play. In Free Play each crossing opens a harder level (more wreckage, closer to the
 * way through, and less time), up to LEVELS of them. The score adds up until the hull or a level's time runs out.
 *
 * Coordinates: x to the right, y up, z along the lane. Things fixed in the lane (wreckage, gates, modules adrift)
 * keep a z within one lap; the tug's z, and a towed or loose module's, keeps counting up. */

export const TICK_MS = 1000 / 60
/** The version of these rules. A recording replays only under the rules it was made with: raise this with any change to them. */
export const RULES = 9

export const LANE = { halfWidth: 34, halfHeight: 22, lap: 1800, leg: 600 } as const
export const MODULES = 3
/** Lane units a tick at normal cruise, which is what the speeds below are measured against. */
export const CRUISE = 0.6
/** With a load on: faster on the open straight after a module (more so on a fast contract), back to cruise by the rock, slower
 * coming up on a gate, which starts this far short of it. Only the way forward changes: steering, the clock and the laser don't. */
export const SPEED = { straight: 1.1, fast: 1.2, dock: 0.8 } as const
export const APPROACH_FROM = 95
/** The tug's top sideways speed, and how quickly it takes it up (less with a load). Letting go steadies it. */
export const STEER = 0.42, RESPONSE = 0.15, TOW_RESPONSE = 0.11
export const TUG_RADIUS = 2, CARGO_RADIUS = 2.6
export const TETHER = 11
/** A module is latched on a line as long as it is far away; the winch then takes it in at least this much a tick, down to TETHER. */
export const REEL = 0.12
/** The winch holds a towed module back by this much, which draws it in behind the tug in a second or two; and how much of its sideways swing it keeps each tick. */
export const WINCH_LAG = 0.144, SWING_KEPT = 0.9856
/** The fastest a module can ever move, in tow or let go. */
export const CARGO_MAX = 1.08
/** A module can be latched when it is this far ahead and this close to the tug's line. */
export const LATCH = { near: 0.5, far: 24, reach: 7.5 } as const
/** The first module of all can be latched from further off: a second and a half to read the prompt and press, not two thirds of one.
 * Not on later levels, where a rock to split follows it: a load caught that far out is still beside the tug when the halves part. */
export const latchFar = (id: number, level = 1) => id === 0 && level === 1 ? 54 : LATCH.far
export const GATE_RADIUS = 9
export const HULL = 3, SAFE_TICKS = 90, CARGO_SAFE_TICKS = 45
export const LIMIT_TICKS = 5 * 60 * 60
export const FERRY_TICKS = 240
/** A module let go keeps drifting this long, then settles in the lane where it is. */
export const LOOSE_TICKS = 240

export const POINTS = { module: 150, condition: 60, steady: 45, docking: 45, ferry: 900, clean: 50, bump: 25 } as const
export const HANDLING = POINTS.condition + POINTS.steady + POINTS.docking
/** The most one contract pays: a whole Daily run, or one level of Free Play. */
export const MAX_SCORE = MODULES * (POINTS.module + HANDLING) + POINTS.ferry + POINTS.clean
/** What a load loses of its condition (1 is whole) to a scrape with wreckage, and to a hard jerk on the line. */
export const WEAR = { scrape: 0.4, jerk: 0.04 } as const
/** How far off the tug's line a load swings, on average over its whole tow: full points at the first, none at the second. */
export const SWING = { best: 0.5, worst: 6 } as const
/** The load's sideways speed as it docks: full points when still, none at this. */
export const DOCK_SPEED = 0.24
/** Where things sit along a leg: the module, the lights that open the straight, where the straight ends, the rock on the tow line,
 * the last wreckage, the gate. The slowdown for the gate (APPROACH_FROM) starts once the tug is past that last wreckage. */
export const MODULE_AT = 250, STRAIGHT_AT = 260, EASE_AT = 330, ROCK_AT = 375, LAST_AT = 452, GATE_AT = 560

/** Waylight's three tiers. 1 Rivet Spark: a straight pulse. 2 Riverfork: two more, angled out to the sides. 3 Farbank Bell: the
 * same, and held until the ring closes it splits a marked asteroid. */
export type Tier = 1 | 2 | 3
export const LASER = { 1: 'Rivet Spark', 2: 'Riverfork', 3: 'Farbank Bell' } as const
/** Ticks to charge, ticks before it charges again, ticks between pulses; a shot's speed and reach, how far off a target still counts,
 * the sideways speed of the angled pulses, and how hard a charged shot swings the load out. */
export const WAYLIGHT = { charge: 38, cool: 100, gap: 5, speed: 4.8, range: 110, aim: 1, spread: 0.6, recoil: 0.42 } as const
/** The pieces of a split asteroid: how far from its middle they start, how fast they part and for how long. */
export const SPLIT = { from: 3.4, drift: 0.096, ticks: 108 } as const
/** What a contract is flown with. Every Daily run has the same; Free Play earns it, one finished contract at a time. */
export interface Rig { tier: Tier; fast: boolean }
export const DAILY_RIG: Rig = { tier: 3, fast: false }
/** Free Play's levels: how many there are, how long each allows, and how much wreckage is added to the first level's. */
export const LEVELS = 20
export const MAX_CHAIN = LEVELS * MAX_SCORE
export const levelTicks = (level: number) => Math.max(130, 300 - 20 * (level - 1)) * 60
export const extras = (level: number) => clamp(2 * (level - 1), 0, 2 * EXTRA_AT.length * MODULES)
/** Where along a leg the added wreckage can sit: in the gaps between what is always there. */
export const EXTRA_AT = [45, 208, 300, 414, 498] as const
/** On the first leg the slot nearest the start is moved out to here, and kept off the line dead ahead, so no level opens on a hit. */
const FIRST_AT = 72
/** The clear space the added wreckage leaves beside the straight line from one mark to the next: less each level. */
export const clearance = (level: number) => Math.max(2.5, 12 - level)
/** A crossing in Free Play earns the next upgrade. */
export const upgraded = (r: Rig): Rig => r.tier < 3 ? { tier: (r.tier + 1) as Tier, fast: r.fast } : { tier: 3, fast: true }
export const rigFor = (finished: number): Rig => ({ tier: finished >= 2 ? 3 : finished === 1 ? 2 : 1, fast: finished >= 3 })
/** The soonest a module can be delivered: the tug runs, at its fastest, to within reach of it, then the module, at its fastest, runs to its gate. */
export const minDeliverTicks = (leg: number) =>
  Math.ceil((leg * LANE.leg + MODULE_AT - latchFar(leg)) / (CRUISE * SPEED.fast)) + Math.ceil((GATE_AT - MODULE_AT) / CARGO_MAX)
/** The soonest the contract can be finished, and so the most a run can score each second (the board's limit sits above it). */
export const MIN_FINISH_TICKS = minDeliverTicks(MODULES - 1) + FERRY_TICKS
export const MAX_RATE = MAX_SCORE / (MIN_FINISH_TICKS / 60)

/* ---------- seeded numbers (the arcade's generator, as rng() in src/lib/daily.ts) ---------- */

export function draw(o: { seed: number }): number {
  o.seed = (o.seed + 0x6d2b79f5) >>> 0
  let t = Math.imul(o.seed ^ (o.seed >>> 15), 1 | o.seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export function mix(a: number, b: number): number {
  let h = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return (h ^ (h >>> 16)) >>> 0
}

/* ---------- the lane ---------- */

/** 'marked' is the large cracked asteroid on the tow line, 'half' a piece of one once it is split, 'rock' a small one. */
export type HazardKind = 'booster' | 'asteroid' | 'truss' | 'fragment' | 'rock' | 'marked' | 'half'
export const HAZARD_RADIUS: Record<HazardKind, number> = { booster: 7, asteroid: 6, truss: 4, fragment: 2.6, rock: 2.4, marked: 7, half: 3.6 }
/** How many pulses break it. Anything not here shrugs them off. */
export const PULSES: Partial<Record<HazardKind, number>> = { rock: 1, fragment: 1, asteroid: 3 }
/** `hits` it has taken; `gone` once broken; a piece drifts at `vx` for `drift` more ticks. */
export interface Hazard { kind: HazardKind; x: number; y: number; z: number; hits: number; gone: boolean; vx: number; drift: number }
const wreck = (kind: HazardKind, x: number, y: number, z: number): Hazard => ({ kind, x, y, z, hits: 0, gone: false, vx: 0, drift: 0 })
export interface Gate { x: number; y: number; z: number }
export interface Layout { hazards: Hazard[]; gates: Gate[]; modules: { x: number; y: number; z: number }[] }

const LEG_HAZARDS: readonly (readonly HazardKind[])[] = [
  ['booster', 'asteroid', 'fragment', 'truss'],
  ['asteroid', 'truss', 'marked', 'rock'],
  ['truss', 'booster', 'marked', 'asteroid'],
]
/** The first leg after level 1, which is the lesson: level 2 keeps the big rock off it, since the laser can't split one yet. */
const opening = (level: number): readonly HazardKind[] => ['booster', 'asteroid', level > 2 ? 'marked' : 'rock', 'truss']
const between = (o: { seed: number }, low: number, high: number) => low + draw(o) * (high - low)

/** Where everything sits for a seed: each leg has wreckage to pass, a module to latch, more wreckage to thread
 * with the load, and a recycler gate. The first thing on a leg hangs high, so the way past is under it.
 * The first leg is the lesson: its module is within reach of a tug that never steers, its ring a small turn further on,
 * and its wreckage all hangs high or out to the other side, but for a small rock beside the way there to try the laser on.
 * From level 2 on it is a leg like the others, and there is more wreckage to either side of the way through.
 * On the other two a marked asteroid sits on the line from the module to its ring: go round it, or split it and go through. */
export function layout(seed: number, level = 1): Layout {
  const out: Layout = { hazards: [], gates: [], modules: [] }
  for (let leg = 0; leg < MODULES; leg++) {
    const o = { seed: mix(seed >>> 0, leg + 1) }, base = leg * LANE.leg, kinds = leg === 0 && level > 1 ? opening(level) : LEG_HAZARDS[leg]
    out.hazards.push(wreck(kinds[0], between(o, -10, 10), between(o, 5, 12), base + between(o, 105, 120)))
    const side = draw(o) < 0.5 ? -1 : 1
    if (leg === 0 && level === 1) {
      out.hazards[0].y = between(o, 13, 15)
      out.hazards.push(wreck(kinds[1], side * between(o, 20, 26), between(o, -8, 8), base + 175))
      out.modules.push({ x: -side * between(o, 2, 5), y: between(o, -3, 3), z: base + MODULE_AT })
      out.hazards.push(wreck(kinds[2], side * between(o, 16, 24), between(o, -9, 9), base + ROCK_AT))
      out.hazards.push(wreck(kinds[3], side * between(o, 16, 24), between(o, -9, 9), base + LAST_AT))
      out.gates.push({ x: -side * between(o, 5, 9), y: between(o, -4, 4), z: base + GATE_AT })
      out.hazards.push(wreck('rock', -side * between(o, 5.5, 7.5), between(o, -2, 2), base + 112))
      continue
    }
    out.hazards.push(wreck(kinds[1], side * between(o, 8, 18), between(o, -8, 8), base + 175))
    // the module sits on the other side of the lane from the wreckage just before it, so it is never hidden
    const m = { x: -side * between(o, 4, 16), y: between(o, -9, 9), z: base + MODULE_AT }
    const g = { x: between(o, -12, 12), y: between(o, -7, 7), z: base + GATE_AT }, k = (ROCK_AT - MODULE_AT) / (GATE_AT - MODULE_AT)
    out.modules.push(m); out.gates.push(g)
    // a little to the outside of the turn, so there is one shorter way round
    out.hazards.push(wreck(kinds[2], m.x + (g.x - m.x) * k + (g.x < m.x ? -1 : 1) * between(o, 0, 3), m.y + (g.y - m.y) * k + between(o, -1.5, 1.5), base + ROCK_AT))
    const x = between(o, -16, 16), y = between(o, -9, 9)
    // the small ones come three abreast, for the angled pulses to sweep
    if (kinds[3] === 'rock') for (const i of [-1, 0, 1]) out.hazards.push(wreck('rock', x + i * 9, y, base + LAST_AT))
    else out.hazards.push(wreck(kinds[3], x, y, base + LAST_AT))
  }
  if (level > 1) crowd(out, seed, level)
  return out
}
/** The wreckage a later level adds: in slots picked by the seed, each beside the line the pilot is flying
 * there. Once every slot has one, the next go on the other side, so there is a gap to thread. */
function crowd(out: Layout, seed: number, level: number) {
  const o = { seed: mix(seed >>> 0, 77) }, slots = Array.from({ length: EXTRA_AT.length * MODULES }, (_, i) => i)
  for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(draw(o) * (i + 1)), kept = slots[i]; slots[i] = slots[j]; slots[j] = kept }
  const sides = slots.map(() => draw(o) < 0.5 ? -1 : 1), count = extras(level)
  for (let i = 0; i < count; i++) {
    const slot = slots[i % slots.length], side = i < slots.length ? sides[slot] : -sides[slot]
    const leg = Math.floor(slot / EXTRA_AT.length), at = slot === 0 ? FIRST_AT : EXTRA_AT[slot % EXTRA_AT.length], m = out.modules[leg], g = out.gates[leg]
    const from = at < MODULE_AT ? leg ? out.gates[leg - 1] : { x: 0, y: 0 } : m, to = at < MODULE_AT ? m : g
    const k = at < MODULE_AT ? (at + LANE.leg - GATE_AT) / (MODULE_AT + LANE.leg - GATE_AT) : (at - MODULE_AT) / (GATE_AT - MODULE_AT)
    const large = draw(o) < level / 25, kind: HazardKind = large ? draw(o) < 0.5 ? 'asteroid' : 'truss' : draw(o) < 0.5 ? 'rock' : 'fragment'
    const room = HAZARD_RADIUS[kind] + TUG_RADIUS + clearance(level)
    const edge = LANE.halfWidth - 2
    let x = from.x + (to.x - from.x) * k + side * between(o, room, room + 5)
    const start = HAZARD_RADIUS[kind] + TUG_RADIUS + 3
    if (slot === 0 && x * side < start) x = side * start
    out.hazards.push(wreck(kind, clamp(x, -edge, edge), from.y + (to.y - from.y) * k + between(o, -5, 5), leg * LANE.leg + at))
  }
}

/* ---------- state ---------- */

export type ModuleState = 'adrift' | 'towed' | 'loose' | 'delivered'
export interface Module {
  id: number; state: ModuleState
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  /** ticks left in which wreckage can't knock it again; ticks it has been loose */
  safe: number; loose: number
  /** 1 whole, 0 wrecked; and, over every tick it has been towed, how far it swung in all. Letting go never clears them. */
  condition: number; swing: number; towed: number
}
export interface Tug { x: number; y: number; z: number; vx: number; vy: number; vz: number; safe: number }
/** A shot on its way: `left` is how much further it reaches. */
export interface Shot { x: number; y: number; z: number; vx: number; big: boolean; left: number }
export type EndReason = '' | 'ferry' | 'hull' | 'time'
export interface SalvageState {
  seed: number
  tier: Tier
  fast: boolean
  /** Free Play: a crossing opens the next level. `level` counts from 1; `began` is the tick it began on; `banked` the points brought into it */
  chain: boolean
  level: number
  began: number
  banked: number
  /** times the tug has been hurt on this level */
  hurt: number
  tick: number
  score: number
  hull: number
  tug: Tug
  /** the id of the module in tow, or -1 */
  towing: number
  /** how much line is out: long at the latch, wound in to TETHER */
  line: number
  modules: Module[]
  hazards: Hazard[]
  gates: Gate[]
  delivered: number
  /** points so far for how the deliveries were handled */
  handling: number
  bumps: number
  /** how hard the tether is pulling right now, 0 to 1 */
  tension: number
  towHeld: boolean
  /** the laser: ticks charged so far, ticks until it can charge again, ticks until the next pulse, and its shots in flight */
  charge: number
  cool: number
  gap: number
  fireHeld: boolean
  shots: Shot[]
  /** ticks into the ferry's crossing (0: the lane isn't clear yet) */
  ferry: number
  over: boolean
  reason: EndReason
}

/** Steering runs from -1 to 1 each way, in steps of a tenth, so a run plays back exactly from what was recorded. */
export interface Input { x?: number; y?: number; tow?: boolean; fire?: boolean }
export const STEPS = 10
const steer = (v = 0) => Math.round(clamp(v || 0, -1, 1) * STEPS) || 0

export type SalvageEvent =
  | { type: 'latch'; id: number }
  | { type: 'release'; id: number }
  | { type: 'taut' }
  | { type: 'deliver'; id: number; points: number; condition: number; steady: number; docking: number }
  | { type: 'miss' }
  | { type: 'bump'; who: 'tug' | 'cargo'; kind: HazardKind }
  | { type: 'settle'; id: number }
  | { type: 'fire'; big: boolean; recoil?: -1 | 1 }
  | { type: 'charged' }
  | { type: 'burst' | 'crack' | 'split' | 'shrug'; kind: HazardKind | 'module'; x: number; y: number; z: number }
  | { type: 'lane-clear' }
  /** the ferry is across and the next level begins: what the last one paid, and whether the hull was patched */
  | { type: 'level'; level: number; points: number; patched: boolean }
  | { type: 'over'; reason: EndReason; ferry: number; clean: number }

export function createSalvageState(seed = 1, rig: Rig = DAILY_RIG, chain = false): SalvageState {
  const lane = layout(seed)
  return {
    seed: seed >>> 0, tier: rig.tier, fast: rig.fast, chain, level: 1, began: 0, banked: 0, hurt: 0, tick: 0, score: 0, hull: HULL,
    tug: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: CRUISE, safe: 0 },
    towing: -1, line: TETHER,
    modules: lane.modules.map((m, id) => ({ id, state: 'adrift', ...m, vx: 0, vy: 0, vz: 0, safe: 0, loose: 0, condition: 1, swing: 0, towed: 0 })),
    hazards: lane.hazards, gates: lane.gates,
    delivered: 0, handling: 0, bumps: 0, tension: 0, towHeld: false, charge: 0, cool: 0, gap: 0, fireHeld: false, shots: [], ferry: 0, over: false, reason: '',
  }
}

/** The next level: a new lane from the last one's seed, with the hull, the score and the clock of the whole run carried over. */
function advance(s: SalvageState) {
  const seed = mix(s.seed, 101), level = s.level + 1, lane = layout(seed, level), next = createSalvageState(seed, upgraded(s), true)
  Object.assign(s, next, {
    level, tick: s.tick, began: s.tick, score: s.score, banked: s.score, hull: s.hull < HULL ? s.hull + 1 : HULL,
    modules: next.modules.map((m, i) => ({ ...m, ...lane.modules[i] })), hazards: lane.hazards, gates: lane.gates,
  })
}
/** Ticks left on this level's clock. */
export const timeLeft = (s: SalvageState) => levelTicks(s.level) - (s.tick - s.began)

/* ---------- geometry ---------- */

/** Where on its lap a z is: 0 up to the lap's length. */
export const lapZ = (z: number) => z - LANE.lap * Math.floor(z / LANE.lap)
/** How far ahead (or, negative, behind) something fixed in the lane is from a z, going the short way round the lap. */
export function ahead(fixedZ: number, z: number): number {
  const d = fixedZ - lapZ(z)
  return d > LANE.lap / 2 ? d - LANE.lap : d < -LANE.lap / 2 ? d + LANE.lap : d
}
const clamp = (v: number, low: number, high: number) => v < low ? low : v > high ? high : v

/** The module the tug could latch right now, if any: the nearest one adrift ahead, close to its line. */
export function lockable(s: SalvageState): Module | null {
  if (s.towing >= 0 || s.ferry > 0) return null
  let best: Module | null = null, nearest = Infinity
  for (const m of s.modules) {
    if (m.state !== 'adrift') continue
    const dz = ahead(m.z, s.tug.z), dx = m.x - s.tug.x, dy = m.y - s.tug.y
    if (dz < LATCH.near || dz > latchFar(m.id, s.level) || dx * dx + dy * dy > LATCH.reach * LATCH.reach) continue
    if (dz < nearest) { nearest = dz; best = m }
  }
  return best
}
/** The next module adrift ahead of the tug, for the marker that leads the pilot to it. */
export function nextModule(s: SalvageState): Module | null {
  let best: Module | null = null, nearest = Infinity
  for (const m of s.modules) {
    if (m.state !== 'adrift') continue
    const dz = ahead(m.z, s.tug.z), far = dz < LATCH.near ? dz + LANE.lap : dz
    if (far < nearest) { nearest = far; best = m }
  }
  return best
}
/** The next gate ahead of a z, and how far it is. */
export function nextGate(s: SalvageState, z: number): { gate: Gate; distance: number } {
  let best = s.gates[0], nearest = Infinity
  for (const g of s.gates) { const d = ahead(g.z, z), far = d < 0 ? d + LANE.lap : d; if (far < nearest) { nearest = far; best = g } }
  return { gate: best, distance: nearest }
}
/** The gate that matters now: the next one for the load when there is one, since it reaches the ring well after the tug.
 * The distance is from the tug, and goes below zero while the ring is between the two. */
export function gateAhead(s: SalvageState): { gate: Gate; distance: number } {
  if (s.towing < 0) return nextGate(s, s.tug.z)
  const m = s.modules[s.towing], next = nextGate(s, m.z)
  return { gate: next.gate, distance: next.distance + m.z - s.tug.z }
}
/** How fast the tug should be going, as a share of cruise. */
export function targetSpeed(s: SalvageState): number {
  if (s.towing < 0) return 1
  if (gateAhead(s).distance < APPROACH_FROM) return SPEED.dock
  const at = lapZ(s.tug.z), along = at - LANE.leg * Math.floor(at / LANE.leg)
  return along >= STRAIGHT_AT && along < EASE_AT ? s.fast ? SPEED.fast : SPEED.straight : 1
}
/** The first thing a shot from (x, y, z) would meet on its way to `reach` further on, going straight. */
export function meets(s: SalvageState, x: number, y: number, z: number, reach: number): Hazard | Module | null {
  let best: Hazard | Module | null = null, nearest = Infinity
  const look = (o: Hazard | Module, r: number) => {
    const dz = ahead(o.z, z), dx = o.x - x, dy = o.y - y, room = r + WAYLIGHT.aim
    if (dz <= 0 || dz - r > reach || dz >= nearest || dx * dx + dy * dy > room * room) return
    nearest = dz; best = o
  }
  for (const h of s.hazards) if (!h.gone) look(h, HAZARD_RADIUS[h.kind])
  for (const m of s.modules) if (m.state === 'adrift') look(m, CARGO_RADIUS)
  return best
}
/** What is in the laser's sights, and what it takes: a tap, a full charge, or nothing this laser has. */
export function sighted(s: SalvageState): { at: Hazard; takes: 'tap' | 'charge' | 'nothing' } | null {
  const at = s.ferry > 0 ? null : meets(s, s.tug.x, s.tug.y, s.tug.z, WAYLIGHT.range)
  if (!at || !('kind' in at)) return null
  return { at, takes: PULSES[at.kind] ? 'tap' : at.kind === 'marked' && s.tier === 3 ? 'charge' : 'nothing' }
}
/** Points for bringing the tug home unhurt, as it stands. Paid only when the ferry crosses. */
export const cleanBonus = (s: SalvageState) => Math.max(0, POINTS.clean - POINTS.bump * s.hurt)
/** What a load would earn for its handling if it docked now, `off` from the ring's middle. Each part runs smoothly from none to full. */
export function handling(m: Module, off: number): { condition: number; steady: number; docking: number } {
  const mean = m.towed ? m.swing / m.towed : 0, speed = Math.sqrt(m.vx * m.vx + m.vy * m.vy)
  return {
    condition: Math.round(POINTS.condition * clamp(m.condition, 0, 1)),
    steady: Math.round(POINTS.steady * clamp((SWING.worst - mean) / (SWING.worst - SWING.best), 0, 1)),
    docking: Math.round(POINTS.docking / 2 * clamp(1 - off / GATE_RADIUS, 0, 1) + POINTS.docking / 2 * clamp(1 - speed / DOCK_SPEED, 0, 1)),
  }
}

/* ---------- the laser ---------- */

function waylight(s: SalvageState, held: boolean, ev: SalvageEvent[]) {
  const tug = s.tug
  if (s.ferry > 0) { s.charge = 0; s.fireHeld = held; if (s.shots.length) s.shots = []; return }
  if (s.cool > 0) s.cool--
  if (s.gap > 0) s.gap--
  const shoot = (vx: number, big: boolean) => s.shots.push({ x: tug.x, y: tug.y, z: tug.z, vx, big, left: WAYLIGHT.range })
  const pulse = () => {
    if (s.gap > 0) return
    s.gap = WAYLIGHT.gap; shoot(0, false)
    if (s.tier > 1) { shoot(-WAYLIGHT.spread, false); shoot(WAYLIGHT.spread, false) }
    ev.push({ type: 'fire', big: false })
  }
  if (s.tier < 3) { if (held && !s.fireHeld) pulse() }   // the first two fire as the button goes down, the third as it comes up
  else if (held) { if (s.cool === 0 && s.charge < WAYLIGHT.charge && ++s.charge === WAYLIGHT.charge) ev.push({ type: 'charged' }) }
  else if (s.fireHeld) {
    if (s.charge >= WAYLIGHT.charge) {
      s.cool = WAYLIGHT.cool; shoot(0, true)
      // the price of it: the recoil swings the load out, further to the side it is already on
      if (s.towing >= 0) {
        const m = s.modules[s.towing], recoil = m.x < tug.x ? -1 : 1
        m.vx += recoil * WAYLIGHT.recoil
        ev.push({ type: 'fire', big: true, recoil })
      } else ev.push({ type: 'fire', big: true })
    } else pulse()
    s.charge = 0
  }
  s.fireHeld = held

  for (const h of s.hazards) if (h.drift > 0) {
    const edge = LANE.halfWidth - HAZARD_RADIUS[h.kind]
    h.drift--; h.x = clamp(h.x + h.vx, -edge, edge)
  }
  if (!s.shots.length) return
  const flying: Shot[] = []
  for (const b of s.shots) {
    const step = b.left < WAYLIGHT.speed ? b.left : WAYLIGHT.speed, hit = meets(s, b.x, b.y, b.z, step)
    if (!hit) { b.z += step; b.x += b.vx; b.left -= step; if (b.left > 0) flying.push(b); continue }
    const where = { x: b.x, y: b.y, z: hit.z }
    if (!('kind' in hit)) { ev.push({ type: 'shrug', kind: 'module', ...where }); continue }   // salvage is never harmed
    const needs = PULSES[hit.kind]
    if (hit.kind === 'marked' && b.big) {
      hit.gone = true
      for (const i of [-1, 1]) s.hazards.push({ ...wreck('half', hit.x + i * SPLIT.from, hit.y, hit.z), vx: i * SPLIT.drift, drift: SPLIT.ticks })
      ev.push({ type: 'split', kind: hit.kind, ...where })
    } else if (!needs) ev.push({ type: 'shrug', kind: hit.kind, ...where })
    else if (b.big || ++hit.hits >= needs) { hit.gone = true; ev.push({ type: 'burst', kind: hit.kind, ...where }) }
    else ev.push({ type: 'crack', kind: hit.kind, ...where })
  }
  s.shots = flying
}

/* ---------- one tick ---------- */

/** How far behind the tug wreckage is put back: past any load, in tow or let go. */
export const BEHIND = 100
export function tickSalvage(s: SalvageState, input: Input = {}): SalvageEvent[] {
  const ev: SalvageEvent[] = []
  if (s.over) return ev
  s.tick++
  const tug = s.tug, crossing = s.ferry > 0
  const ix = steer(input.x) / STEPS, iy = steer(input.y) / STEPS

  /* the tug: it cruises on its own; the pilot moves it across the lane, and it steadies when let go */
  const response = s.towing >= 0 ? TOW_RESPONSE : RESPONSE
  tug.vx += (ix * STEER - tug.vx) * response; tug.vy += (iy * STEER - tug.vy) * response
  tug.x += tug.vx; tug.y += tug.vy
  const wide = LANE.halfWidth - 2, tall = LANE.halfHeight - 2
  if (tug.x < -wide || tug.x > wide) { tug.x = clamp(tug.x, -wide, wide); tug.vx = 0 }
  if (tug.y < -tall || tug.y > tall) { tug.y = clamp(tug.y, -tall, tall); tug.vy = 0 }
  // a loaded tug runs quicker down the open straight, and slows as it comes up on a gate, so there is time to line up
  // (and keeps it slow until the load, which trails behind it, is through)
  tug.vz += (CRUISE * targetSpeed(s) - tug.vz) * 0.05
  tug.z += tug.vz
  // wreckage well behind the tug and its load is put back as it was: clearing the lane on an empty lap must not open the way for the next load
  let pieces = false
  for (const h of s.hazards) { const dz = ahead(h.z, tug.z); if (dz < -BEHIND && dz > -2 * BEHIND) { h.gone = h.kind === 'half'; h.hits = 0; pieces = pieces || h.gone } }
  if (pieces) s.hazards = s.hazards.filter(h => h.kind !== 'half' || !h.gone)
  if (tug.safe > 0) tug.safe--

  /* the tow button: latch what is lined up, or let go of what is in tow */
  if (input.tow && !s.towHeld && !crossing) {
    if (s.towing >= 0) {
      const m = s.modules[s.towing]
      m.state = 'loose'; m.loose = 0; s.towing = -1; s.tension = 0
      ev.push({ type: 'release', id: m.id })
    } else {
      const m = lockable(s)
      if (m) {
        m.z = tug.z + ahead(m.z, tug.z); m.vx = 0; m.vy = 0; m.vz = 0; m.state = 'towed'; s.towing = m.id
        const dx = m.x - tug.x, dy = m.y - tug.y, dz = m.z - (tug.z - 1.2)
        s.line = Math.max(TETHER, Math.sqrt(dx * dx + dy * dy + dz * dz))
        ev.push({ type: 'latch', id: m.id })
      }
    }
  }
  s.towHeld = Boolean(input.tow)

  waylight(s, Boolean(input.fire), ev)

  /* modules in tow or loose: one weighted body on a tether that can pull but not push */
  for (const m of s.modules) {
    if (m.state !== 'towed' && m.state !== 'loose') continue
    const beforeZ = m.z
    m.x += m.vx; m.y += m.vy; m.z += m.vz
    if (m.safe > 0) m.safe--
    if (m.state === 'towed') {
      // the winch keeps the line paid out behind: the load runs a touch slower than the tug, and its swing dies away slowly
      m.vx *= SWING_KEPT; m.vy *= SWING_KEPT; m.vz += (tug.vz - WINCH_LAG - m.vz) * 0.08
      const ax = tug.x, ay = tug.y, az = tug.z - 1.2   // the tow point, at the tug's stern
      const dx = m.x - ax, dy = m.y - ay, dz = m.z - az, d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      let pullNow = 0
      s.line = Math.max(TETHER, s.line - REEL < d ? s.line - REEL : d)
      if (d > s.line) {
        const nx = dx / d, ny = dy / d, nz = dz / d
        m.x = ax + nx * s.line; m.y = ay + ny * s.line; m.z = az + nz * s.line
        const outward = (m.vx - tug.vx) * nx + (m.vy - tug.vy) * ny + (m.vz - tug.vz) * nz
        if (outward > 0) { m.vx -= nx * outward; m.vy -= ny * outward; m.vz -= nz * outward; pullNow = outward }
      }
      const speed = Math.sqrt(m.vx * m.vx + m.vy * m.vy + m.vz * m.vz)
      if (speed > CARGO_MAX) { m.vx *= CARGO_MAX / speed; m.vy *= CARGO_MAX / speed; m.vz *= CARGO_MAX / speed }
      const pull = clamp(pullNow / 0.3, 0, 1)
      if (pull > 0.6 && s.tension <= 0.6) { m.condition = Math.max(0, m.condition - WEAR.jerk); ev.push({ type: 'taut' }) }
      const sx = m.x - tug.x, sy = m.y - tug.y
      m.swing += Math.sqrt(sx * sx + sy * sy); m.towed++
      s.tension = pull > s.tension ? pull : s.tension * 0.9
    } else {
      m.loose++
      // let go for long enough, or left behind, it settles where it is: still in somebody's way, and still worth latching
      if (m.loose >= LOOSE_TICKS || tug.z - m.z > 70) {
        m.state = 'adrift'; m.z = lapZ(m.z); m.vx = 0; m.vy = 0; m.vz = 0
        m.x = clamp(m.x, -wide, wide); m.y = clamp(m.y, -tall, tall)
        ev.push({ type: 'settle', id: m.id })
        continue
      }
    }
    /* through a recycler gate: delivered, once, with points for how it was handled */
    for (const g of s.gates) {
      const gz = beforeZ + ahead(g.z, beforeZ)
      if (!(beforeZ < gz && m.z >= gz)) continue
      const gx = m.x - g.x, gy = m.y - g.y, r = Math.sqrt(gx * gx + gy * gy)
      if (r < GATE_RADIUS) {
        const got = handling(m, r), points = got.condition + got.steady + got.docking
        if (s.towing === m.id) { s.towing = -1; s.tension = 0 }
        m.state = 'delivered'; s.delivered++; s.handling += points
        s.score = s.banked + s.delivered * POINTS.module + s.handling
        ev.push({ type: 'deliver', id: m.id, points: POINTS.module, ...got })
      } else ev.push({ type: 'miss' })
      break
    }
  }

  /* wreckage: it costs the tug a point of hull, and the load some of its condition */
  if (!crossing) {
    for (const h of s.hazards) {
      if (h.gone) continue
      const r = HAZARD_RADIUS[h.kind]
      const dz = ahead(h.z, tug.z)
      if (tug.safe === 0 && dz > -(r + TUG_RADIUS) && dz < r + TUG_RADIUS) {
        const dx = tug.x - h.x, dy = tug.y - h.y, reach = r + TUG_RADIUS
        if (dx * dx + dy * dy + dz * dz < reach * reach) {
          const d = Math.sqrt(dx * dx + dy * dy) || 1
          tug.vx = dx / d * STEER; tug.vy = dy / d * STEER; tug.safe = SAFE_TICKS
          s.hull--; s.hurt++; s.bumps++
          ev.push({ type: 'bump', who: 'tug', kind: h.kind })
        }
      }
      for (const m of s.modules) {
        if ((m.state !== 'towed' && m.state !== 'loose') || m.safe > 0) continue
        const mz = ahead(h.z, m.z), reach = r + CARGO_RADIUS
        if (mz < -reach || mz > reach) continue
        const dx = m.x - h.x, dy = m.y - h.y
        if (dx * dx + dy * dy + mz * mz >= reach * reach) continue
        const d = Math.sqrt(dx * dx + dy * dy) || 1
        m.vx += dx / d * 0.25; m.vy += dy / d * 0.25; m.safe = CARGO_SAFE_TICKS
        m.condition = Math.max(0, m.condition - WEAR.scrape)
        s.bumps++
        ev.push({ type: 'bump', who: 'cargo', kind: h.kind })
      }
    }
  }

  /* the end of the shift */
  const end = (reason: EndReason, ferry: number, clean: number) => { s.over = true; s.reason = reason; s.score += ferry + clean; ev.push({ type: 'over', reason, ferry, clean }) }
  if (s.hull <= 0) end('hull', 0, 0)
  else if (crossing) {
    if (++s.ferry < FERRY_TICKS) return ev
    if (!s.chain || s.level >= LEVELS) { end('ferry', POINTS.ferry, cleanBonus(s)); return ev }
    s.score += POINTS.ferry + cleanBonus(s)
    const points = s.score - s.banked, patched = s.hull < HULL
    advance(s); ev.push({ type: 'level', level: s.level, points, patched })
  }
  else if (s.delivered === MODULES) { s.ferry = 1; ev.push({ type: 'lane-clear' }) }
  else if (timeLeft(s) <= 0) end('time', 0, 0)
  return ev
}

/* ---------- recordings: the inputs of a run, to replay it and check its score ---------- */

/** A change of input: from this tick on, steer (x, y), each in tenths from -10 to 10, and the buttons held: 1 for tow, 2 for
 * the laser, 3 for both. */
export type InputChange = [tick: number, x: number, y: number, buttons: number]
export interface Recording {
  rules: number
  seed: number
  /** what it was flown with */
  tier: Tier
  fast: boolean
  /** a Free Play run, through as many levels as it reached */
  chain?: true
  /** the UTC day number of a Daily Challenge run */
  day?: number
  changes: InputChange[]
  /** the tick the run ended on, and the score it ended with */
  ticks: number
  score: number
}

const normal = (input: Input): [number, number, number] =>
  [steer(input.x), steer(input.y), (input.tow ? 1 : 0) + (input.fire ? 2 : 0)]

/** A recorded change, as the input it stands for. */
export const played = (c: InputChange): Input => ({ x: c[1] / STEPS, y: c[2] / STEPS, tow: c[3] % 2 === 1, fire: c[3] >= 2 })
/** Notes each change of input as a run is played. Call note() with what is about to be passed to tickSalvage. */
export function recorder(seed: number, day?: number) {
  const changes: InputChange[] = []
  let rig: Rig | undefined   // what the run started with: Free Play upgrades it on the way
  let last = [0, 0, 0]
  return {
    note(s: SalvageState, input: Input) {
      rig ??= { tier: s.tier, fast: s.fast }
      const now = normal(input)
      if (now[0] !== last[0] || now[1] !== last[1] || now[2] !== last[2]) { changes.push([s.tick, now[0], now[1], now[2]]); last = now }
    },
    finish: (s: SalvageState): Recording => ({ rules: RULES, seed: seed >>> 0, tier: (rig ?? s).tier, fast: (rig ?? s).fast, ...(s.chain ? { chain: true as const } : {}), ...(day == null ? {} : { day }), changes, ticks: s.tick, score: s.score }),
  }
}

/** Plays a recording through the rules, with nothing drawn, and returns where it ends. */
export function replay(rec: Pick<Recording, 'seed' | 'tier' | 'fast' | 'chain' | 'changes' | 'ticks'>): SalvageState {
  const s = createSalvageState(rec.seed, rec, rec.chain === true)
  let next = 0, input: Input = {}
  while (!s.over && s.tick < rec.ticks) {
    while (next < rec.changes.length && rec.changes[next][0] <= s.tick) { const c = rec.changes[next++]; input = played(c) }
    tickSalvage(s, input)
  }
  return s
}
/** Does a recording hold up: made under these rules, and ending where it says, on the score it says? */
export function verify(rec: Recording): { ok: boolean; score: number; ticks: number; why: string } {
  if (rec.rules !== RULES) return { ok: false, score: 0, ticks: 0, why: `made under rules ${rec.rules}, these are rules ${RULES}` }
  if (rec.day != null && (rec.tier !== DAILY_RIG.tier || rec.fast !== DAILY_RIG.fast || rec.chain)) return { ok: false, score: 0, ticks: 0, why: 'not flown with what every Daily run has' }
  const s = replay(rec)
  const ok = s.over && s.tick === rec.ticks && s.score === rec.score
  return { ok, score: s.score, ticks: s.tick, why: ok ? '' : !s.over ? 'the run does not end where it says' : s.tick !== rec.ticks ? `it ends on tick ${s.tick}, not ${rec.ticks}` : `it scores ${s.score}, not ${rec.score}` }
}
/** A short fingerprint of a whole state, to compare a replay on two devices. */
export function fingerprint(s: SalvageState): string {
  const text = JSON.stringify(s)
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16).padStart(8, '0')
}
