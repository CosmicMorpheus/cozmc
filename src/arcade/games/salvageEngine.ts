/** Nightshift Salvage (internal title: Space Debris), first mission "Last Ferry": the rules. A fixed-step, seeded
 * simulation with no clocks, rendering, storage or browser APIs. One call to tickSalvage is one 1/60 s tick; the
 * same seed and the same inputs on the same ticks replay the same run, on any device. Only + - * / , Math.sqrt and
 * Math.floor touch gameplay numbers: browsers agree on those to the last bit.
 *
 * The contract: a salvage tug cruises forward along the old Earth departure lane, seen from behind. Three dead
 * satellite modules sit in the lane. Latch one, tow it past the wreckage on a tether (it swings wide behind you),
 * and bring it through a recycler gate. With all three gone, the lane lights turn green and the last ferry crosses.
 * The lane is a loop, so a module you miss comes round again, until the five-minute shift ends.
 *
 * The score is bounded at 1,850 and pays each thing once: 150 a module and up to 150 for how it was handled (its
 * condition, how steadily it was towed, how well it docked), 900 for the ferry crossing and up to 50 for bringing the
 * tug home unhurt. Nothing pays for waiting.
 *
 * Coordinates: x to the right, y up, z along the lane. Things fixed in the lane (wreckage, gates, modules adrift)
 * keep a z within one lap; the tug's z, and a towed or loose module's, keeps counting up. */

export const TICK_MS = 1000 / 60
/** The version of these rules. A recording replays only under the rules it was made with: raise this with any change to them. */
export const RULES = 5

export const LANE = { halfWidth: 34, halfHeight: 22, lap: 1800, leg: 600 } as const
export const MODULES = 3
/** Lane units a tick: cruising, and coming up on a gate with something in tow. */
export const CRUISE = 0.5, APPROACH = 0.3, APPROACH_FROM = 110
/** The tug's top sideways speed, and how quickly it takes it up (less with a load). Letting go steadies it. */
export const STEER = 0.42, RESPONSE = 0.12, TOW_RESPONSE = 0.085
export const TUG_RADIUS = 2, CARGO_RADIUS = 2.6
export const TETHER = 11
/** A module is latched on a line as long as it is far away; the winch then takes it in at least this much a tick, down to TETHER. */
export const REEL = 0.1
/** The winch holds a towed module back by this much, which draws it in behind the tug in a second or two; and how much of its sideways swing it keeps each tick. */
export const WINCH_LAG = 0.12, SWING_KEPT = 0.988
/** The fastest a module can ever move, in tow or let go. */
export const CARGO_MAX = 0.9
/** A module can be latched when it is this far ahead and this close to the tug's line. */
export const LATCH = { near: 0.5, far: 20, reach: 7.5 } as const
/** The first module can be latched from further off: a second and a half to read the prompt and press, not two thirds of one. */
export const latchFar = (id: number) => id === 0 ? 45 : LATCH.far
export const GATE_RADIUS = 9
export const HULL = 3, SAFE_TICKS = 90, CARGO_SAFE_TICKS = 45
export const LIMIT_TICKS = 5 * 60 * 60
export const FERRY_TICKS = 300
/** A module let go keeps drifting this long, then settles in the lane where it is. */
export const LOOSE_TICKS = 240

export const POINTS = { module: 150, condition: 60, steady: 45, docking: 45, ferry: 900, clean: 50, bump: 25 } as const
export const HANDLING = POINTS.condition + POINTS.steady + POINTS.docking
export const MAX_SCORE = MODULES * (POINTS.module + HANDLING) + POINTS.ferry + POINTS.clean
/** What a load loses of its condition (1 is whole) to a scrape with wreckage, and to a hard jerk on the line. */
export const WEAR = { scrape: 0.4, jerk: 0.04 } as const
/** How far off the tug's line a load swings, on average over its whole tow: full points at the first, none at the second. */
export const SWING = { best: 0.5, worst: 6 } as const
/** The load's sideways speed as it docks: full points when still, none at this. */
export const DOCK_SPEED = 0.2
/** Where a leg's module and gate sit along it. */
export const MODULE_AT = 285, GATE_AT = 545
/** The soonest a module can be delivered: the tug cruises to within reach of it, then the module, at its fastest, runs to its gate. */
export const minDeliverTicks = (leg: number) =>
  Math.ceil((leg * LANE.leg + MODULE_AT - latchFar(leg)) / CRUISE) + Math.ceil((GATE_AT - MODULE_AT) / CARGO_MAX)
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

export type HazardKind = 'booster' | 'asteroid' | 'truss' | 'fragment'
export const HAZARD_RADIUS: Record<HazardKind, number> = { booster: 7, asteroid: 6, truss: 4, fragment: 2.6 }
export interface Hazard { kind: HazardKind; x: number; y: number; z: number }
export interface Gate { x: number; y: number; z: number }
export interface Layout { hazards: Hazard[]; gates: Gate[]; modules: { x: number; y: number; z: number }[] }

const LEG_HAZARDS: readonly (readonly HazardKind[])[] = [
  ['booster', 'asteroid', 'fragment', 'truss'],
  ['asteroid', 'truss', 'booster', 'fragment'],
  ['truss', 'booster', 'asteroid', 'asteroid'],
]
const between = (o: { seed: number }, low: number, high: number) => low + draw(o) * (high - low)

/** Where everything sits for a seed: each leg has wreckage to pass, a module to latch, more wreckage to thread
 * with the load, and a recycler gate. The first thing on a leg hangs high, so the way past is under it.
 * The first leg is the lesson: its module is within reach of a tug that never steers, its ring a small turn further on,
 * and its wreckage all hangs high or out to the other side. */
export function layout(seed: number): Layout {
  const out: Layout = { hazards: [], gates: [], modules: [] }
  for (let leg = 0; leg < MODULES; leg++) {
    const o = { seed: mix(seed >>> 0, leg + 1) }, base = leg * LANE.leg, kinds = LEG_HAZARDS[leg]
    out.hazards.push({ kind: kinds[0], x: between(o, -10, 10), y: between(o, 5, 12), z: base + between(o, 120, 140) })
    const side = draw(o) < 0.5 ? -1 : 1
    if (leg === 0) {
      out.hazards[0].y = between(o, 13, 15)
      out.hazards.push({ kind: kinds[1], x: side * between(o, 20, 26), y: between(o, -8, 8), z: base + 205 })
      out.modules.push({ x: -side * between(o, 2, 5), y: between(o, -3, 3), z: base + MODULE_AT })
      out.hazards.push({ kind: kinds[2], x: side * between(o, 16, 24), y: between(o, -9, 9), z: base + 375 })
      out.hazards.push({ kind: kinds[3], x: side * between(o, 16, 24), y: between(o, -9, 9), z: base + 455 })
      out.gates.push({ x: -side * between(o, 5, 9), y: between(o, -4, 4), z: base + GATE_AT })
      continue
    }
    const second = { kind: kinds[1], x: side * between(o, 8, 18), y: between(o, -8, 8), z: base + 205 }
    out.hazards.push(second)
    // the module sits on the other side of the lane from the wreckage just before it, so it is never hidden
    out.modules.push({ x: -side * between(o, 4, 16), y: between(o, -9, 9), z: base + MODULE_AT })
    out.hazards.push({ kind: kinds[2], x: between(o, -16, 16), y: between(o, -9, 9), z: base + 375 })
    out.hazards.push({ kind: kinds[3], x: between(o, -16, 16), y: between(o, -9, 9), z: base + 455 })
    out.gates.push({ x: between(o, -12, 12), y: between(o, -7, 7), z: base + GATE_AT })
  }
  return out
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
export type EndReason = '' | 'ferry' | 'hull' | 'time'
export interface SalvageState {
  seed: number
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
  /** ticks into the ferry's crossing (0: the lane isn't clear yet) */
  ferry: number
  over: boolean
  reason: EndReason
}

/** Steering runs from -1 to 1 each way, in steps of a tenth, so a run plays back exactly from what was recorded. */
export interface Input { x?: number; y?: number; tow?: boolean }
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
  | { type: 'lane-clear' }
  | { type: 'over'; reason: EndReason; ferry: number; clean: number }

export function createSalvageState(seed = 1): SalvageState {
  const lane = layout(seed)
  return {
    seed: seed >>> 0, tick: 0, score: 0, hull: HULL,
    tug: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: CRUISE, safe: 0 },
    towing: -1, line: TETHER,
    modules: lane.modules.map((m, id) => ({ id, state: 'adrift', ...m, vx: 0, vy: 0, vz: 0, safe: 0, loose: 0, condition: 1, swing: 0, towed: 0 })),
    hazards: lane.hazards, gates: lane.gates,
    delivered: 0, handling: 0, bumps: 0, tension: 0, towHeld: false, ferry: 0, over: false, reason: '',
  }
}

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
    if (dz < LATCH.near || dz > latchFar(m.id) || dx * dx + dy * dy > LATCH.reach * LATCH.reach) continue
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
/** Points for bringing the tug home unhurt, as it stands. Paid only when the ferry crosses. */
export const cleanBonus = (s: SalvageState) => Math.max(0, POINTS.clean - POINTS.bump * (HULL - s.hull))
/** What a load would earn for its handling if it docked now, `off` from the ring's middle. Each part runs smoothly from none to full. */
export function handling(m: Module, off: number): { condition: number; steady: number; docking: number } {
  const mean = m.towed ? m.swing / m.towed : 0, speed = Math.sqrt(m.vx * m.vx + m.vy * m.vy)
  return {
    condition: Math.round(POINTS.condition * clamp(m.condition, 0, 1)),
    steady: Math.round(POINTS.steady * clamp((SWING.worst - mean) / (SWING.worst - SWING.best), 0, 1)),
    docking: Math.round(POINTS.docking / 2 * clamp(1 - off / GATE_RADIUS, 0, 1) + POINTS.docking / 2 * clamp(1 - speed / DOCK_SPEED, 0, 1)),
  }
}

/* ---------- one tick ---------- */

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
  // the approach beacon slows a loaded tug as it comes up on a gate, so there is time to line up
  // (and keeps it slow until the load, which trails behind it, is through)
  const slow = s.towing >= 0 && gateAhead(s).distance < APPROACH_FROM
  tug.vz += ((slow ? APPROACH : CRUISE) - tug.vz) * 0.05
  tug.z += tug.vz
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
      const pull = clamp(pullNow / 0.25, 0, 1)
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
        s.score = s.delivered * POINTS.module + s.handling
        ev.push({ type: 'deliver', id: m.id, points: POINTS.module, ...got })
      } else ev.push({ type: 'miss' })
      break
    }
  }

  /* wreckage: it costs the tug a point of hull, and the load some of its condition */
  if (!crossing) {
    for (const h of s.hazards) {
      const r = HAZARD_RADIUS[h.kind]
      const dz = ahead(h.z, tug.z)
      if (tug.safe === 0 && dz > -(r + TUG_RADIUS) && dz < r + TUG_RADIUS) {
        const dx = tug.x - h.x, dy = tug.y - h.y, reach = r + TUG_RADIUS
        if (dx * dx + dy * dy + dz * dz < reach * reach) {
          const d = Math.sqrt(dx * dx + dy * dy) || 1
          tug.vx = dx / d * STEER; tug.vy = dy / d * STEER; tug.safe = SAFE_TICKS
          s.hull--; s.bumps++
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
  else if (crossing) { if (++s.ferry >= FERRY_TICKS) end('ferry', POINTS.ferry, cleanBonus(s)) }
  else if (s.delivered === MODULES) { s.ferry = 1; ev.push({ type: 'lane-clear' }) }
  else if (s.tick >= LIMIT_TICKS) end('time', 0, 0)
  return ev
}

/* ---------- recordings: the inputs of a run, to replay it and check its score ---------- */

/** A change of input: from this tick on, steer (x, y), each in tenths from -10 to 10, with the tow button down (1) or up (0). */
export type InputChange = [tick: number, x: number, y: number, tow: number]
export interface Recording {
  rules: number
  seed: number
  /** the UTC day number of a Daily Challenge run */
  day?: number
  changes: InputChange[]
  /** the tick the run ended on, and the score it ended with */
  ticks: number
  score: number
}

const normal = (input: Input): [number, number, number] =>
  [steer(input.x), steer(input.y), input.tow ? 1 : 0]

/** A recorded change, as the input it stands for. */
export const played = (c: InputChange): Input => ({ x: c[1] / STEPS, y: c[2] / STEPS, tow: c[3] === 1 })
/** Notes each change of input as a run is played. Call note() with what is about to be passed to tickSalvage. */
export function recorder(seed: number, day?: number) {
  const changes: InputChange[] = []
  let last = [0, 0, 0]
  return {
    note(s: SalvageState, input: Input) {
      const now = normal(input)
      if (now[0] !== last[0] || now[1] !== last[1] || now[2] !== last[2]) { changes.push([s.tick, now[0], now[1], now[2]]); last = now }
    },
    finish: (s: SalvageState): Recording => ({ rules: RULES, seed: seed >>> 0, ...(day == null ? {} : { day }), changes, ticks: s.tick, score: s.score }),
  }
}

/** Plays a recording through the rules, with nothing drawn, and returns where it ends. */
export function replay(rec: Pick<Recording, 'seed' | 'changes' | 'ticks'>): SalvageState {
  const s = createSalvageState(rec.seed)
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
