/** Belt Breaker (working title): the COZMC asteroid shooter. A fixed-step, seeded simulation with no clocks,
 * rendering, storage or browser APIs. One call to tickBelt is one 1/60 s tick; the same seed and the same inputs
 * on the same ticks replay the same run, on any device. This is a game engine, not a trusted competition verifier.
 *
 * The run climbs through six zones named after the holder tiers. A zone is three waves of rocks and then its
 * warden; after the sixth zone they come round again, harder. A run ends only when the last life is lost.
 *
 * What a wave holds comes from the run's seed and the wave's number alone, never from how the player got there:
 * the same rocks on the same paths, the same voidlings, the same pickups. That is what makes a Daily Challenge
 * the same climb for everyone.
 *
 * Kept the same on every device: only + - * / and Math.sqrt touch gameplay numbers (browsers agree on those to
 * the last bit; they need not on sin, cos or atan2). Every direction is one of 256 headings from a rounded table.
 *
 * Points come only from the player's own shots (and the drone's). A shield ram or a Nova destroys without
 * scoring, and a voidling that turns up because the player stalled carries no bounty, so waiting never pays. */

export const TICK_MS = 1000 / 60
export const W = 640, H = 480

/* ---------- headings ---------- */

export const HEADINGS = 256
/** Up the screen. Heading 0 points right and headings grow clockwise, as y grows downward. */
export const UP = 192
const round6 = (v: number) => Math.round(v * 1e6) / 1e6
export const COS: readonly number[] = Array.from({ length: HEADINGS }, (_, i) => round6(Math.cos(i * 2 * Math.PI / HEADINGS)))
export const SIN: readonly number[] = Array.from({ length: HEADINGS }, (_, i) => round6(Math.sin(i * 2 * Math.PI / HEADINGS)))
/** The heading that points closest to (dx, dy). */
export function headingTo(dx: number, dy: number): number {
  let best = 0, most = -Infinity
  for (let i = 0; i < HEADINGS; i++) { const dot = COS[i] * dx + SIN[i] * dy; if (dot > most) { most = dot; best = i } }
  return best
}

/* ---------- seeded numbers ---------- */

/** One step of the arcade's generator (the same mulberry32 as rng() in src/lib/daily.ts), kept as a number on
 * the thing that owns it, so the whole state stays plain data. */
export function draw(o: { seed: number }): number {
  o.seed = (o.seed + 0x6d2b79f5) >>> 0
  let t = Math.imul(o.seed ^ (o.seed >>> 15), 1 | o.seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
/** A new seed from a seed and a number: a wave's from the run's, a rock's from its wave's, a fragment's from its rock's. */
export function mix(a: number, b: number): number {
  let h = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return (h ^ (h >>> 16)) >>> 0
}

/* ---------- the zones ---------- */

export const ZONES = [
  { id: 'stardust', name: 'Stardust', note: 'Plain rock. Break it down to nothing.' },
  { id: 'comet', name: 'Comet', note: 'Ice flies faster than rock.' },
  { id: 'moon', name: 'Moon', note: 'Ore takes more than one hit.' },
  { id: 'planet', name: 'Planet', note: 'Ember rock bursts into three.' },
  { id: 'star', name: 'Star', note: 'Every kind of rock, and more voidlings.' },
  { id: 'blackhole', name: 'Black Hole', note: 'The hole pulls at you and bends your shots. Stay out of its core.' },
] as const
/** Three waves of rocks, then the zone's warden. */
export const WAVES_PER_ZONE = 4
/** After this many times round the zones, a wave stops growing: only its speed still climbs, to SPEED_CAP. */
export const LOOP_CAP = 3

/* ---------- rocks ---------- */

export type RockKind = 'rock' | 'ice' | 'ore' | 'ember'
export type RockSize = 1 | 2 | 3
export const ROCK_RADIUS = [0, 10, 19, 34] as const
export const ROCK_POINTS = [0, 100, 50, 25] as const
/** Slowest and fastest, in pixels a tick, by size. */
const ROCK_SPEED = [[0, 0], [1.2, 2.1], [0.8, 1.5], [0.45, 0.95]] as const
const ICE_SPEED = 1.5
/** Hits to break: ore takes one per size, the rest one. */
export const rockHp = (kind: RockKind, size: RockSize) => kind === 'ore' ? size : 1
/** Pieces a broken rock leaves: none from the smallest, three from a big ember rock, otherwise two. */
export const rockPieces = (kind: RockKind, size: RockSize) => size === 1 ? 0 : kind === 'ember' && size === 3 ? 3 : 2
/** Everything a rock can be broken into, itself included: how many rocks, the hits they take, their points. */
export function rockTree(kind: RockKind, size: RockSize): { rocks: number; hits: number; points: number } {
  const own = { rocks: 1, hits: rockHp(kind, size), points: ROCK_POINTS[size] as number }
  const n = rockPieces(kind, size)
  if (!n) return own
  const piece = rockTree(kind, (size - 1) as RockSize)
  return { rocks: own.rocks + n * piece.rocks, hits: own.hits + n * piece.hits, points: own.points + n * piece.points }
}

/* ---------- the ship ---------- */

export const SHIP_RADIUS = 9
/** Headings turned a tick: about 250 degrees a second. */
export const TURN = 3
export const THRUST = 0.09, DRAG = 0.994, MAX_SPEED = 5.2
export const SHOT_SPEED = 8, SHOT_TICKS = 46, FIRE_TICKS = 10
/** A Wide Shot adds a shot this many headings to each side. */
export const WIDE_ANGLE = 6
export const START_LIVES = 3, MAX_LIVES = 5, EXTRA_LIFE_EVERY = 30_000
export const RESPAWN_TICKS = 100, SAFE_TICKS = 150, OVER_TICKS = 90
export const START_CELLS = 2, MAX_CELLS = 3, SHIELD_TICKS = 100
export const WIDE_TICKS = 600, DRONE_TICKS = 720, DRONE_FIRE_TICKS = 30, DRONE_RANGE = 260, DRONE_ORBIT = 26

/* ---------- pickups ---------- */

export type PickupKind = 'wide' | 'cell' | 'drone' | 'nova'
export const PICKUPS: Record<PickupKind, { name: string; does: string }> = {
  wide: { name: 'Wide Shot', does: 'three shots at once for 10 seconds' },
  cell: { name: 'Shield Cell', does: 'one more shield' },
  drone: { name: 'Wing Drone', does: 'a drone that shoots for 12 seconds' },
  nova: { name: 'Nova', does: 'clears everything near you, for no points' },
}
const PICKUP_KINDS: PickupKind[] = ['wide', 'cell', 'drone', 'nova']
/** A wave's pickups drop on these scoring rock kills. */
export const PICKUP_AT = [6, 16] as const
export const PICKUP_TICKS = 660, PICKUP_RADIUS = 11, NOVA_RADIUS = 170

/* ---------- voidlings ---------- */

export type HunterKind = 'drifter' | 'stalker'
export const HUNTERS: Record<HunterKind, { radius: number; speed: number; fireEvery: number; points: number; shotSpeed: number }> = {
  drifter: { radius: 15, speed: 1.3, fireEvery: 80, points: 250, shotSpeed: 3.2 },
  stalker: { radius: 11, speed: 1.9, fireEvery: 65, points: 500, shotSpeed: 3.8 },
}
export const ENEMY_SHOT_TICKS = 150, ENEMY_SHOT_RADIUS = 3
/** A wave left unfinished this long (in ticks of play) draws stalkers with no bounty, one after another. */
export const STALL_TICKS = 45 * 60, STALL_EVERY = 8 * 60

/* ---------- wardens ---------- */

export const BOSS_RADIUS = 36
const BOSS_MARGIN = 56

/* ---------- the black hole ---------- */

export const HOLE = { x: W / 2, y: H / 2, core: 18, pull: 300, floor: 70, shotBend: 3 } as const
/** A ship this near the middle when a Black Hole wave opens can't be hurt for the opening and this long after. */
export const HOLE_GRACE_RADIUS = 120, HOLE_GRACE_TICKS = 90

/* ---------- scoring ---------- */

/** Kills within this many ticks of each other build a chain; every fourth link raises the multiplier. */
export const CHAIN_TICKS = 150, CHAIN_STEP = 4, MAX_MULT = 4
export const multiplierFor = (chain: number) => Math.min(MAX_MULT, 1 + Math.floor(Math.max(0, chain - 1) / CHAIN_STEP))
export const CLEAR_BONUS = 500, ZONE_BONUS = 2000
/** Before a wave can be touched, and between waves. */
export const INTRO_TICKS = 120, CLEAR_TICKS = 90
export const SPEED_CAP = 1.8

/* ---------- waves ---------- */

export interface WaveSpec {
  wave: number
  /** index into ZONES */
  zone: number
  /** times round the six zones so far */
  loop: number
  boss: boolean
  /** the big rocks the wave opens with */
  kinds: RockKind[]
  /** voidlings with a bounty, in the order they arrive */
  hunters: HunterKind[]
  pickups: number
  /** everything in the wave moves this much faster than in wave 1 */
  speed: number
  bossHp: number
  bossPoints: number
}

const ZONE_MIX: readonly (readonly RockKind[])[] = [
  ['rock'], ['ice', 'rock'], ['ore', 'rock'], ['ember', 'rock'], ['ice', 'ore', 'ember', 'rock'], ['ember', 'ice', 'ore', 'rock'],
]

export function waveSpec(wave: number): WaveSpec {
  const n = Math.max(1, Math.floor(wave)) - 1
  const slot = n % WAVES_PER_ZONE, zone = Math.floor(n / WAVES_PER_ZONE) % ZONES.length
  const loop = Math.floor(n / (WAVES_PER_ZONE * ZONES.length)), grown = Math.min(loop, LOOP_CAP)
  const boss = slot === WAVES_PER_ZONE - 1
  const count = boss ? 2 : Math.min(9, 3 + Math.floor(zone / 2) + slot + grown)
  const mixOf = ZONE_MIX[zone]
  const kinds = Array.from({ length: count }, (_, i) => mixOf[i % mixOf.length])
  const hunterCount = boss ? 0 : Math.min(4, Math.floor(zone / 2) + (slot >= 1 ? 1 : 0) + (zone === 4 ? 1 : 0) + Math.min(grown, 2))
  const hunters = Array.from({ length: hunterCount }, (_, i): HunterKind => zone >= 4 || (zone >= 2 && i % 2 === 1) ? 'stalker' : 'drifter')
  return {
    wave: n + 1, zone, loop, boss, kinds, hunters,
    pickups: n === 0 || boss ? 1 : 2,
    speed: Math.min(SPEED_CAP, 1 + 0.03 * n),
    bossHp: boss ? 18 + 6 * zone + 8 * grown : 0,
    bossPoints: boss ? 1500 + 500 * zone : 0,
  }
}

/** The most a wave can pay: every rock broken to nothing, every bounty and the warden at the top multiplier, and its bonuses. */
export function maxWavePoints(wave: number): number {
  const spec = waveSpec(wave)
  const rocks = spec.kinds.reduce((sum, k) => sum + rockTree(k, 3).points, 0)
  const bounties = spec.hunters.reduce((sum, k) => sum + HUNTERS[k].points, 0)
  return (rocks + bounties + spec.bossPoints) * MAX_MULT + CLEAR_BONUS + (spec.boss ? ZONE_BONUS : 0)
}
/** The most shots a tick: a Wide Shot's three on every volley, and the drone's. */
export const MAX_SHOTS_PER_TICK = 3 / FIRE_TICKS + 1 / DRONE_FIRE_TICKS
/** The quickest a wave can be finished: its opening, then one landed shot for every hit its rocks, voidlings
 * and warden take, at the fastest the guns fire. */
export function minWaveTicks(wave: number): number {
  const spec = waveSpec(wave)
  const hits = spec.kinds.reduce((sum, k) => sum + rockTree(k, 3).hits, 0) + spec.hunters.length + spec.bossHp
  return INTRO_TICKS + Math.ceil(hits / MAX_SHOTS_PER_TICK)
}
/** Points per second of play that no whole wave can beat. Waves stop growing after LOOP_CAP times round, so
 * the waves up to there are every shape a wave can take. */
export const MAX_RATE = Math.max(...Array.from({ length: WAVES_PER_ZONE * ZONES.length * (LOOP_CAP + 1) }, (_, i) =>
  maxWavePoints(i + 1) / (minWaveTicks(i + 1) * TICK_MS / 1000)))

/* ---------- state ---------- */

export interface Rock { id: number; seed: number; kind: RockKind; size: RockSize; hp: number; x: number; y: number; vx: number; vy: number }
export interface Shot { x: number; y: number; vx: number; vy: number; life: number; drone: boolean }
export interface EnemyShot { x: number; y: number; vx: number; vy: number; life: number }
export interface Hunter { id: number; seed: number; kind: HunterKind; bounty: number; x: number; y: number; vx: number; vy: number; tick: number }
export interface Pickup { id: number; kind: PickupKind; x: number; y: number; vx: number; vy: number; life: number }
export interface Boss { seed: number; x: number; y: number; vx: number; vy: number; hp: number; maxHp: number; tick: number }
export interface Ship {
  x: number; y: number; vx: number; vy: number; heading: number
  alive: boolean; thrusting: boolean
  /** ticks until a lost ship comes back */
  respawn: number
  /** ticks left in which nothing can hurt it */
  safe: number
  cooldown: number
  /** shields in store, and ticks left on the one that is up */
  cells: number; shield: number
  wide: number
  drone: number; droneHeading: number; droneCooldown: number
}
export interface BeltState {
  seed: number
  tick: number
  score: number
  lives: number
  wave: number
  spec: WaveSpec
  /** ticks left before this wave's rocks can be touched */
  intro: number
  /** ticks left between a cleared wave and the next */
  gap: number
  /** ticks this wave has been in play */
  waveTick: number
  /** rocks the wave opened with, counted down to the smallest piece */
  waveRocks: number
  waveKills: number
  huntersIn: number
  pickupsOut: number
  stallAt: number
  stalled: number
  ship: Ship
  shots: Shot[]
  rocks: Rock[]
  hunters: Hunter[]
  enemyShots: EnemyShot[]
  pickups: Pickup[]
  boss: Boss | null
  chain: number
  chainTicks: number
  nextLifeAt: number
  shieldHeld: boolean
  nextId: number
  /** ticks until the run ends, once the last life is lost (0: not ending) */
  overIn: number
  over: boolean
  wavesCleared: number
  wardens: number
  kills: number
  shotsFired: number
}

export interface Input { left?: boolean; right?: boolean; thrust?: boolean; fire?: boolean; shield?: boolean }

export type BeltEvent =
  | { type: 'wave'; wave: number }
  | { type: 'fire' }
  | { type: 'chip'; x: number; y: number }
  | { type: 'rock'; x: number; y: number; size: RockSize; kind: RockKind; points: number; by: 'shot' | 'ram' | 'nova' }
  | { type: 'hunter-in'; kind: HunterKind; bounty: boolean }
  | { type: 'hunter'; x: number; y: number; points: number }
  | { type: 'enemy-fire' }
  | { type: 'boss-hit'; x: number; y: number }
  | { type: 'boss'; x: number; y: number; points: number }
  | { type: 'drop'; kind: PickupKind; x: number; y: number }
  | { type: 'pickup'; kind: PickupKind; x: number; y: number }
  | { type: 'shield-on' } | { type: 'shield-off' }
  | { type: 'hit'; x: number; y: number }
  | { type: 'respawn' }
  | { type: 'life' }
  | { type: 'clear'; wave: number; bonus: number; zone: boolean }
  | { type: 'over' }

/* ---------- geometry ---------- */

const wrap = (v: number, span: number) => v < 0 ? v + span : v >= span ? v - span : v
/** The shortest way from b to a on a wrapping axis. */
const delta = (a: number, b: number, span: number) => { const d = a - b; return d > span / 2 ? d - span : d < -span / 2 ? d + span : d }
const dist2 = (ax: number, ay: number, bx: number, by: number) => { const dx = delta(ax, bx, W), dy = delta(ay, by, H); return dx * dx + dy * dy }
const touching = (ax: number, ay: number, bx: number, by: number, r: number) => dist2(ax, ay, bx, by) < r * r

/** Where a ship starts and comes back: the middle, or well clear of the black hole. */
export const spawnPoint = (zone: number) => zone === 5 ? { x: Math.round(W * 0.18), y: H / 2 } : { x: W / 2, y: H / 2 }

/* ---------- setup ---------- */

function newShip(zone: number, cells: number): Ship {
  return { ...spawnPoint(zone), vx: 0, vy: 0, heading: UP, alive: true, thrusting: false, respawn: 0, safe: SAFE_TICKS, cooldown: 0,
    cells, shield: 0, wide: 0, drone: 0, droneHeading: 0, droneCooldown: 0 }
}

export function createBeltState(seed = 1): BeltState {
  const s: BeltState = {
    seed: seed >>> 0, tick: 0, score: 0, lives: START_LIVES, wave: 0, spec: waveSpec(1), intro: 0, gap: 0, waveTick: 0,
    waveRocks: 0, waveKills: 0, huntersIn: 0, pickupsOut: 0, stallAt: STALL_TICKS, stalled: 0,
    ship: newShip(0, START_CELLS), shots: [], rocks: [], hunters: [], enemyShots: [], pickups: [], boss: null,
    chain: 0, chainTicks: 0, nextLifeAt: EXTRA_LIFE_EVERY, shieldHeld: false, nextId: 1, overIn: 0, over: false,
    wavesCleared: 0, wardens: 0, kills: 0, shotsFired: 0,
  }
  startWave(s, 1, [])
  return s
}

/** The seed everything in a wave grows from. */
export const waveSeed = (seed: number, wave: number) => mix(seed >>> 0, wave)

function rockAt(s: BeltState, seed: number, kind: RockKind, size: RockSize, x: number, y: number, heading: number, speed: number): Rock {
  return { id: s.nextId++, seed, kind, size, hp: rockHp(kind, size), x: wrap(x, W), y: wrap(y, H), vx: COS[heading] * speed, vy: SIN[heading] * speed }
}
/** A rock's heading and speed, from its own seed. */
function rockMotion(o: { seed: number }, kind: RockKind, size: RockSize, speed: number) {
  const heading = Math.floor(draw(o) * HEADINGS), [slow, fast] = ROCK_SPEED[size]
  return { heading, speed: (slow + draw(o) * (fast - slow)) * (kind === 'ice' ? ICE_SPEED : 1) * speed }
}

function startWave(s: BeltState, wave: number, ev: BeltEvent[]) {
  const spec = waveSpec(wave), ws = waveSeed(s.seed, wave)
  s.wave = wave; s.spec = spec; s.intro = INTRO_TICKS; s.gap = 0; s.waveTick = 0
  s.waveKills = 0; s.huntersIn = 0; s.pickupsOut = 0; s.stallAt = STALL_TICKS; s.stalled = 0
  s.enemyShots = []; s.hunters = []
  s.rocks = spec.kinds.map((kind, i) => {
    const o = { seed: mix(ws, i + 1) }
    // each opens on an edge of the field, and can touch nothing until the wave's opening is over
    const side = Math.floor(draw(o) * 4), along = draw(o)
    const x = side === 0 ? 0 : side === 1 ? W - 1 : along * W, y = side === 2 ? 0 : side === 3 ? H - 1 : along * H
    const m = rockMotion(o, kind, 3, spec.speed)
    return rockAt(s, o.seed, kind, 3, x, y, m.heading, m.speed)
  })
  s.waveRocks = spec.kinds.reduce((sum, k) => sum + rockTree(k, 3).rocks, 0)
  s.boss = null
  if (spec.boss) {
    const o = { seed: mix(ws, 500) }, heading = 16 + Math.floor(draw(o) * 96)   // somewhere downward
    const speed = 1.1 * spec.speed
    s.boss = { seed: o.seed, x: W / 2, y: -BOSS_RADIUS, vx: COS[heading] * speed, vy: SIN[heading] * speed, hp: spec.bossHp, maxHp: spec.bossHp, tick: 0 }
  }
  // a ship caught near the middle as a black hole opens there gets time to fly clear
  if (spec.zone === 5 && s.ship.alive && touching(s.ship.x, s.ship.y, HOLE.x, HOLE.y, HOLE_GRACE_RADIUS)) s.ship.safe = Math.max(s.ship.safe, INTRO_TICKS + HOLE_GRACE_TICKS)
  ev.push({ type: 'wave', wave })
}

/* ---------- scoring ---------- */

function add(s: BeltState, points: number, ev: BeltEvent[]) {
  s.score += points
  while (s.score >= s.nextLifeAt) {
    s.nextLifeAt += EXTRA_LIFE_EVERY
    if (s.lives < MAX_LIVES && s.lives > 0) { s.lives++; ev.push({ type: 'life' }) }
  }
}
/** A kill by the player's guns: it adds a link to the chain and pays at the chain's multiplier. */
function award(s: BeltState, base: number, ev: BeltEvent[]): number {
  s.chain = s.chainTicks > 0 ? s.chain + 1 : 1
  s.chainTicks = CHAIN_TICKS
  const points = base * multiplierFor(s.chain)
  s.kills++
  add(s, points, ev)
  return points
}

/* ---------- things that happen ---------- */

/** How much of the wave's rock is gone, counted in rocks down to the smallest piece. */
export function waveProgress(s: BeltState): number {
  return s.waveRocks - s.rocks.reduce((sum, r) => sum + rockTree(r.kind, r.size).rocks, 0)
}
/** The voidling with a bounty number i arrives once this much of the wave's rock is gone. */
export const hunterAt = (spec: WaveSpec, total: number, i: number) => Math.floor(total * (i + 1) / (spec.hunters.length + 1))

function breakRock(s: BeltState, rock: Rock, by: 'shot' | 'ram' | 'nova', ev: BeltEvent[]) {
  s.rocks.splice(s.rocks.indexOf(rock), 1)
  let points = 0
  if (by === 'shot') {
    points = award(s, ROCK_POINTS[rock.size], ev)
    s.waveKills++
    if (s.pickupsOut < s.spec.pickups && s.waveKills === PICKUP_AT[s.pickupsOut]) dropPickup(s, rock.x, rock.y, ev)
  }
  if (by !== 'nova') {
    const pieces = rockPieces(rock.kind, rock.size), size = (rock.size - 1) as RockSize
    for (let i = 0; i < pieces; i++) {
      const o = { seed: mix(rock.seed, i + 1) }, m = rockMotion(o, rock.kind, size, s.spec.speed)
      const away = ROCK_RADIUS[rock.size] * 0.4
      s.rocks.push(rockAt(s, o.seed, rock.kind, size, rock.x + COS[m.heading] * away, rock.y + SIN[m.heading] * away, m.heading, m.speed))
    }
  }
  ev.push({ type: 'rock', x: rock.x, y: rock.y, size: rock.size, kind: rock.kind, points, by })
}

function dropPickup(s: BeltState, x: number, y: number, ev: BeltEvent[]) {
  const o = { seed: mix(waveSeed(s.seed, s.wave), 700 + s.pickupsOut) }
  const kind = PICKUP_KINDS[Math.floor(draw(o) * PICKUP_KINDS.length)], heading = Math.floor(draw(o) * HEADINGS)
  s.pickupsOut++
  s.pickups.push({ id: s.nextId++, kind, x, y, vx: COS[heading] * 0.45, vy: SIN[heading] * 0.45, life: PICKUP_TICKS })
  ev.push({ type: 'drop', kind, x, y })
}

function sendHunter(s: BeltState, kind: HunterKind, bounty: boolean, serial: number, ev: BeltEvent[]) {
  const o = { seed: mix(waveSeed(s.seed, s.wave), 1000 + serial) }, k = HUNTERS[kind]
  const fromLeft = draw(o) < 0.5, y = 50 + draw(o) * (H - 100), speed = k.speed * Math.min(s.spec.speed, 1.4)
  s.hunters.push({ id: s.nextId++, seed: o.seed, kind, bounty: bounty ? k.points : 0, x: fromLeft ? -k.radius : W + k.radius, y, vx: fromLeft ? speed : -speed, vy: 0, tick: 0 })
  ev.push({ type: 'hunter-in', kind, bounty })
}

function loseShip(s: BeltState, ev: BeltEvent[]) {
  const p = s.ship
  p.alive = false; p.thrusting = false; p.shield = 0; p.wide = 0; p.drone = 0
  s.chain = 0; s.chainTicks = 0
  s.lives--
  ev.push({ type: 'hit', x: p.x, y: p.y })
  if (s.lives > 0) p.respawn = RESPAWN_TICKS
  else s.overIn = OVER_TICKS
}

function takePickup(s: BeltState, pickup: Pickup, ev: BeltEvent[]) {
  const p = s.ship
  s.pickups.splice(s.pickups.indexOf(pickup), 1)
  if (pickup.kind === 'wide') p.wide = WIDE_TICKS
  else if (pickup.kind === 'cell') p.cells = Math.min(MAX_CELLS, p.cells + 1)
  else if (pickup.kind === 'drone') { p.drone = DRONE_TICKS; p.droneCooldown = DRONE_FIRE_TICKS }
  else {
    // a Nova clears what is near and pays nothing: a way out, at the cost of the points those rocks held
    const near = (x: number, y: number) => touching(x, y, p.x, p.y, NOVA_RADIUS)
    if (s.intro === 0) for (const rock of s.rocks.filter(r => near(r.x, r.y))) breakRock(s, rock, 'nova', ev)
    for (const h of s.hunters.filter(h => near(h.x, h.y))) { s.hunters.splice(s.hunters.indexOf(h), 1); ev.push({ type: 'hunter', x: h.x, y: h.y, points: 0 }) }
    s.enemyShots = s.enemyShots.filter(e => !near(e.x, e.y))
  }
  ev.push({ type: 'pickup', kind: pickup.kind, x: pickup.x, y: pickup.y })
}

/** The black hole's pull on something at (x, y), as a change of speed for one tick. */
function pull(x: number, y: number, strength: number): { ax: number; ay: number } {
  const dx = HOLE.x - x, dy = HOLE.y - y, d = Math.sqrt(dx * dx + dy * dy)
  if (d < 1) return { ax: 0, ay: 0 }
  const from = Math.max(d, HOLE.floor), a = strength * HOLE.pull / (from * from)
  return { ax: dx / d * a, ay: dy / d * a }
}
/** How strongly the hole pulls right now: nothing outside the Black Hole zone, and it opens with the wave. */
export const holeStrength = (s: BeltState) => s.spec.zone === 5 ? 1 - s.intro / INTRO_TICKS : 0

/* ---------- one tick ---------- */

export function tickBelt(s: BeltState, input: Input = {}): BeltEvent[] {
  const ev: BeltEvent[] = []
  if (s.over) return ev
  s.tick++
  if (s.overIn > 0 && --s.overIn === 0) { s.over = true; ev.push({ type: 'over' }); return ev }
  if (s.gap > 0) { if (--s.gap === 0) startWave(s, s.wave + 1, ev) }
  else if (s.intro > 0) s.intro--
  /** The wave is in play: its rocks, voidlings and warden can hit and be hit. */
  const live = s.intro === 0 && s.gap === 0
  const p = s.ship, hole = holeStrength(s)

  /* the ship */
  if (p.alive) {
    if (input.left) p.heading = (p.heading + HEADINGS - TURN) % HEADINGS
    if (input.right) p.heading = (p.heading + TURN) % HEADINGS
    p.thrusting = Boolean(input.thrust)
    if (p.thrusting) { p.vx += COS[p.heading] * THRUST; p.vy += SIN[p.heading] * THRUST }
    if (hole > 0) { const g = pull(p.x, p.y, hole); p.vx += g.ax; p.vy += g.ay }
    p.vx *= DRAG; p.vy *= DRAG
    const speed2 = p.vx * p.vx + p.vy * p.vy
    if (speed2 > MAX_SPEED * MAX_SPEED) { const k = MAX_SPEED / Math.sqrt(speed2); p.vx *= k; p.vy *= k }
    p.x = wrap(p.x + p.vx, W); p.y = wrap(p.y + p.vy, H)
    if (p.safe > 0) p.safe--
    if (p.cooldown > 0) p.cooldown--
    if (p.wide > 0) p.wide--
    if (p.shield > 0 && --p.shield === 0) ev.push({ type: 'shield-off' })
    if (input.shield && !s.shieldHeld && p.shield === 0 && p.cells > 0) { p.cells--; p.shield = SHIELD_TICKS; ev.push({ type: 'shield-on' }) }
    if (input.fire && p.cooldown === 0) {
      p.cooldown = FIRE_TICKS
      for (const turn of p.wide > 0 ? [-WIDE_ANGLE, 0, WIDE_ANGLE] : [0]) {
        const h = (p.heading + HEADINGS + turn) % HEADINGS
        s.shots.push({ x: p.x + COS[h] * SHIP_RADIUS, y: p.y + SIN[h] * SHIP_RADIUS, vx: COS[h] * SHOT_SPEED + p.vx, vy: SIN[h] * SHOT_SPEED + p.vy, life: SHOT_TICKS, drone: false })
        s.shotsFired++
      }
      ev.push({ type: 'fire' })
    }
    /* the drone circles the ship and shoots at whatever is nearest */
    if (p.drone > 0) {
      p.drone--
      p.droneHeading = (p.droneHeading + 4) % HEADINGS
      if (p.droneCooldown > 0) p.droneCooldown--
      if (p.droneCooldown === 0) {
        const dx = p.x + COS[p.droneHeading] * DRONE_ORBIT, dy = p.y + SIN[p.droneHeading] * DRONE_ORBIT
        let best: { x: number; y: number } | null = null, nearest = DRONE_RANGE * DRONE_RANGE
        const consider = (t: { x: number; y: number }) => { const d = dist2(t.x, t.y, dx, dy); if (d < nearest) { nearest = d; best = t } }
        if (live) { s.rocks.forEach(consider); if (s.boss) consider(s.boss) }
        s.hunters.forEach(consider)
        const target = best as { x: number; y: number } | null
        if (target) {
          const tx = delta(target.x, dx, W), ty = delta(target.y, dy, H), d = Math.sqrt(tx * tx + ty * ty) || 1
          s.shots.push({ x: wrap(dx, W), y: wrap(dy, H), vx: tx / d * SHOT_SPEED, vy: ty / d * SHOT_SPEED, life: SHOT_TICKS, drone: true })
          s.shotsFired++
          p.droneCooldown = DRONE_FIRE_TICKS
        }
      }
    }
  } else if (s.lives > 0 && --p.respawn <= 0) {
    s.ship = newShip(s.spec.zone, Math.max(1, p.cells))
    ev.push({ type: 'respawn' })
  }
  s.shieldHeld = Boolean(input.shield)
  const ship = s.ship

  /* shots */
  for (const shot of s.shots) {
    if (hole > 0) { const g = pull(shot.x, shot.y, hole * HOLE.shotBend); shot.vx += g.ax; shot.vy += g.ay }
    shot.x = wrap(shot.x + shot.vx, W); shot.y = wrap(shot.y + shot.vy, H); shot.life--
  }
  s.shots = s.shots.filter(shot => shot.life > 0)

  /* rocks */
  for (const r of s.rocks) { r.x = wrap(r.x + r.vx, W); r.y = wrap(r.y + r.vy, H) }

  /* voidlings: those with a bounty arrive as the wave's rock goes; a stalled wave draws more, with none */
  if (live) {
    const gone = waveProgress(s)
    while (s.huntersIn < s.spec.hunters.length && gone >= hunterAt(s.spec, s.waveRocks, s.huntersIn)) {
      sendHunter(s, s.spec.hunters[s.huntersIn], true, s.huntersIn, ev); s.huntersIn++
    }
    if (s.waveTick >= s.stallAt) { sendHunter(s, 'stalker', false, 100 + s.stalled, ev); s.stalled++; s.stallAt += STALL_EVERY }
  }
  for (const h of s.hunters) {
    const k = HUNTERS[h.kind]
    h.tick++
    if (h.tick % 50 === 0) h.vy = (Math.floor(draw(h) * 3) - 1) * 0.9
    h.x += h.vx; h.y = wrap(h.y + h.vy, H)
    if (ship.alive && h.tick >= 30 && h.tick % k.fireEvery === 0) {
      // a drifter shoots anywhere; a stalker aims, and aims better each time round the zones
      const wide = Math.max(4, 12 - 3 * Math.min(s.spec.loop, LOOP_CAP))
      const heading = h.kind === 'drifter' ? Math.floor(draw(h) * HEADINGS)
        : (headingTo(delta(ship.x, h.x, W), delta(ship.y, h.y, H)) + HEADINGS + Math.floor((draw(h) * 2 - 1) * wide)) % HEADINGS
      s.enemyShots.push({ x: wrap(h.x, W), y: h.y, vx: COS[heading] * k.shotSpeed, vy: SIN[heading] * k.shotSpeed, life: ENEMY_SHOT_TICKS })
      ev.push({ type: 'enemy-fire' })
    }
  }
  s.hunters = s.hunters.filter(h => h.vx > 0 ? h.x < W + HUNTERS[h.kind].radius + 2 : h.x > -HUNTERS[h.kind].radius - 2)

  /* the warden: it comes down during the opening, then bounces round the field, aiming shots and throwing rings */
  const boss = s.boss
  if (boss) {
    if (!live) { if (s.intro > 0) boss.y += (90 + BOSS_RADIUS) / INTRO_TICKS }
    else {
      boss.tick++
      boss.x += boss.vx; boss.y += boss.vy
      if (boss.x < BOSS_MARGIN) { boss.x = BOSS_MARGIN; boss.vx = -boss.vx } else if (boss.x > W - BOSS_MARGIN) { boss.x = W - BOSS_MARGIN; boss.vx = -boss.vx }
      if (boss.y < BOSS_MARGIN) { boss.y = BOSS_MARGIN; boss.vy = -boss.vy } else if (boss.y > H - BOSS_MARGIN) { boss.y = H - BOSS_MARGIN; boss.vy = -boss.vy }
      const z = s.spec.zone, grown = Math.min(s.spec.loop, LOOP_CAP)
      const aimEvery = Math.max(40, 84 - 6 * z - 6 * grown), ringEvery = Math.max(150, 270 - 15 * z - 10 * grown)
      if (ship.alive && boss.tick % aimEvery === 0) {
        const heading = headingTo(ship.x - boss.x, ship.y - boss.y)
        s.enemyShots.push({ x: boss.x, y: boss.y, vx: COS[heading] * 3.4, vy: SIN[heading] * 3.4, life: ENEMY_SHOT_TICKS })
        ev.push({ type: 'enemy-fire' })
      }
      if (boss.tick % ringEvery === 0) {
        const n = 8 + 2 * Math.min(z, 4), turn = Math.floor(draw(boss) * HEADINGS)
        for (let i = 0; i < n; i++) {
          const heading = (turn + Math.floor(i * HEADINGS / n)) % HEADINGS
          s.enemyShots.push({ x: boss.x, y: boss.y, vx: COS[heading] * 2.6, vy: SIN[heading] * 2.6, life: ENEMY_SHOT_TICKS })
        }
        ev.push({ type: 'enemy-fire' })
      }
    }
  }

  /* enemy shots and pickups */
  for (const e of s.enemyShots) { e.x = wrap(e.x + e.vx, W); e.y = wrap(e.y + e.vy, H); e.life-- }
  s.enemyShots = s.enemyShots.filter(e => e.life > 0)
  for (const k of s.pickups) { k.x = wrap(k.x + k.vx, W); k.y = wrap(k.y + k.vy, H); k.life-- }
  s.pickups = s.pickups.filter(k => k.life > 0)

  /* the player's shots land */
  for (const shot of [...s.shots]) {
    let spent = false
    if (live) {
      const rock = s.rocks.find(r => touching(shot.x, shot.y, r.x, r.y, ROCK_RADIUS[r.size] + 2))
      if (rock) {
        spent = true
        if (--rock.hp <= 0) breakRock(s, rock, 'shot', ev)
        else { s.chainTicks = s.chainTicks > 0 ? CHAIN_TICKS : 0; ev.push({ type: 'chip', x: shot.x, y: shot.y }) }
      } else if (s.boss && touching(shot.x, shot.y, s.boss.x, s.boss.y, BOSS_RADIUS + 2)) {
        spent = true
        const b = s.boss
        if (--b.hp <= 0) {
          s.boss = null; s.enemyShots = []; s.wardens++
          ev.push({ type: 'boss', x: b.x, y: b.y, points: award(s, s.spec.bossPoints, ev) })
        } else { s.chainTicks = s.chainTicks > 0 ? CHAIN_TICKS : 0; ev.push({ type: 'boss-hit', x: shot.x, y: shot.y }) }
      }
    }
    if (!spent) {
      const h = s.hunters.find(h => touching(shot.x, shot.y, h.x, h.y, HUNTERS[h.kind].radius + 2))
      if (h) {
        spent = true
        s.hunters.splice(s.hunters.indexOf(h), 1)
        ev.push({ type: 'hunter', x: h.x, y: h.y, points: h.bounty ? award(s, h.bounty, ev) : 0 })
      }
    }
    if (spent) s.shots.splice(s.shots.indexOf(shot), 1)
  }

  /* the ship meets things */
  if (ship.alive) {
    for (const k of [...s.pickups]) if (touching(k.x, k.y, ship.x, ship.y, PICKUP_RADIUS + SHIP_RADIUS)) takePickup(s, k, ev)
    if (ship.safe === 0) {
      let lost = false
      if (hole >= 1 && touching(ship.x, ship.y, HOLE.x, HOLE.y, HOLE.core + SHIP_RADIUS * 0.5)) lost = true   // no shield holds against the core
      if (!lost && live) {
        for (const rock of [...s.rocks]) {
          if (!touching(rock.x, rock.y, ship.x, ship.y, ROCK_RADIUS[rock.size] + SHIP_RADIUS * 0.8)) continue
          if (ship.shield > 0) breakRock(s, rock, 'ram', ev)
          else { lost = true; break }
        }
        if (!lost && s.boss && ship.shield === 0 && touching(s.boss.x, s.boss.y, ship.x, ship.y, BOSS_RADIUS + SHIP_RADIUS * 0.8)) lost = true
      }
      if (!lost) {
        for (const h of [...s.hunters]) {
          if (!touching(h.x, h.y, ship.x, ship.y, HUNTERS[h.kind].radius + SHIP_RADIUS * 0.8)) continue
          if (ship.shield > 0) { s.hunters.splice(s.hunters.indexOf(h), 1); ev.push({ type: 'hunter', x: h.x, y: h.y, points: 0 }) }
          else { lost = true; break }
        }
      }
      if (!lost) {
        const before = s.enemyShots.length
        s.enemyShots = s.enemyShots.filter(e => !touching(e.x, e.y, ship.x, ship.y, ENEMY_SHOT_RADIUS + SHIP_RADIUS * 0.8))
        if (s.enemyShots.length < before && ship.shield === 0) lost = true
      }
      if (lost) loseShip(s, ev)
    }
  }

  if (s.chainTicks > 0 && --s.chainTicks === 0) s.chain = 0

  /* the wave is cleared once its rocks, its voidlings and its warden are gone */
  if (live) {
    s.waveTick++
    if (s.lives > 0 && !s.rocks.length && !s.hunters.length && !s.boss && s.huntersIn >= s.spec.hunters.length) {
      const bonus = CLEAR_BONUS + (s.spec.boss ? ZONE_BONUS : 0)
      s.wavesCleared++; s.gap = CLEAR_TICKS; s.enemyShots = []
      add(s, bonus, ev)
      ev.push({ type: 'clear', wave: s.wave, bonus, zone: s.spec.boss })
    }
  }
  return ev
}

/** "Zone 2: Comet". */
export const zoneTitle = (spec: WaveSpec) => `Zone ${spec.zone + 1}: ${ZONES[spec.zone].name}`
