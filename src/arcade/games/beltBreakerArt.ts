/** Belt Breaker's stand-in renderer: flat 2D drawing while the 3D look is made (docs/asteroid-game/PLAN.md,
 * stage 3). Draws a BeltState; changes nothing. Everything here is cosmetic, so it may use Math.sin and
 * Math.random freely: the rules live in beltBreakerEngine.ts. */
import {
  W, H, COS, SIN, HEADINGS, ZONES, ROCK_RADIUS, SHIP_RADIUS, HUNTERS, BOSS_RADIUS, HOLE, PICKUPS, PICKUP_RADIUS, PICKUP_TICKS,
  INTRO_TICKS, CLEAR_TICKS, CHAIN_TICKS, WAVES_PER_ZONE, DRONE_ORBIT, WIDE_TICKS, DRONE_TICKS, SHIELD_TICKS, MAX_CELLS, CLEAR_BONUS, ZONE_BONUS,
  createBeltState, holeStrength, multiplierFor, tickBelt, type BeltState, type PickupKind, type Rock, type RockKind,
} from './beltBreakerEngine'

export { W, H }
export const GOLD = '#f6ce76', CYAN = '#65e5ff', GREEN = '#8dff6a', VIOLET = '#b87dff', WHITE = '#f4efff', MUTED = '#a79cc0', RED = '#ff5d7a'

/** Each tier skin's ship: hull line, cockpit and engine flame. */
export const SKINS: Record<string, { hull: string; glass: string; flame: string }> = {
  classic: { hull: '#f4efff', glass: '#65e5ff', flame: '#8dff6a' },
  comet: { hull: '#ffd9b0', glass: '#ffa04a', flame: '#ff6a3a' },
  moon: { hull: '#d6e9ff', glass: '#a8d6ff', flame: '#5a8fe0' },
  planet: { hull: '#c9fff0', glass: '#5fffd2', flame: '#1fbf9a' },
  star: { hull: '#fff1c2', glass: '#ffd24a', flame: '#ff9a20' },
  blackhole: { hull: '#e6d4ff', glass: '#c08aff', flame: '#7a3fe0' },
}

/** Each zone's sky: its two depths and the tint of its stars. */
const SKY: readonly { top: string; bottom: string; star: string }[] = [
  { top: '#0b0a1c', bottom: '#05040c', star: '#cfc8e6' },
  { top: '#0a1524', bottom: '#04070d', star: '#bfe9ff' },
  { top: '#14141c', bottom: '#07070b', star: '#e8e6d8' },
  { top: '#1c100c', bottom: '#0a0504', star: '#ffd0a8' },
  { top: '#1d1606', bottom: '#0a0702', star: '#fff0b8' },
  { top: '#120822', bottom: '#030108', star: '#d9c2ff' },
]
const ROCK_LOOK: Record<RockKind, { line: string; fill: string }> = {
  rock: { line: '#b9b2c9', fill: '#1c1826' },
  ice: { line: '#8fe4ff', fill: '#0d2029' },
  ore: { line: '#f6ce76', fill: '#2a2110' },
  ember: { line: '#ff8a4a', fill: '#2b130b' },
}
const PICKUP_LOOK: Record<PickupKind, { letter: string; color: string }> = {
  wide: { letter: 'W', color: GOLD }, cell: { letter: 'S', color: CYAN }, drone: { letter: 'D', color: GREEN }, nova: { letter: 'N', color: VIOLET },
}

export interface Spark { x: number; y: number; vx: number; vy: number; life: number; color: string }
export interface Pop { x: number; y: number; text: string; color: string; life: number }
export interface Effects { sparks: Spark[]; pops: Pop[]; shake: number }
export interface View { skin: string; time: number; reduced: boolean; paused: boolean; running: boolean; fx: Effects }

export function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, color = WHITE, size = 16, align: CanvasTextAlign = 'left') {
  ctx.font = `700 ${size}px Silkscreen, Consolas, monospace`
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; ctx.fillText(value, x, y)
}

/* a small cosmetic generator, so a rock keeps its shape and the sky its stars from frame to frame */
function shapeRng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } }
const STARS = (() => { const r = shapeRng(3739851986); return Array.from({ length: 90 }, () => ({ x: r() * W, y: r() * H, size: r() < 0.15 ? 2 : 1, phase: r() * 6.28 })) })()
const shapes = new Map<number, number[]>()
/** A rock's outline: how far each of its corners sits from the middle, as a share of its radius. */
function outline(rock: Rock): number[] {
  let o = shapes.get(rock.seed)
  if (!o) {
    const r = shapeRng(rock.seed)
    o = Array.from({ length: 8 + rock.size * 2 }, () => 0.74 + r() * 0.3)
    if (shapes.size > 600) shapes.clear()
    shapes.set(rock.seed, o)
  }
  return o
}

/** Runs a drawing at a spot and again across any edge it overlaps, so things slide round the field's edges. */
function wrapped(x: number, y: number, r: number, paint: (x: number, y: number) => void) {
  const xs = [x], ys = [y]
  if (x < r) xs.push(x + W); else if (x > W - r) xs.push(x - W)
  if (y < r) ys.push(y + H); else if (y > H - r) ys.push(y - H)
  for (const px of xs) for (const py of ys) paint(px, py)
}

function sky(ctx: CanvasRenderingContext2D, zone: number, time: number, reduced: boolean) {
  const look = SKY[zone], g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, look.top); g.addColorStop(1, look.bottom)
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = look.star
  for (const s of STARS) {
    ctx.globalAlpha = reduced ? 0.6 : 0.35 + 0.35 * (1 + Math.sin(time * 1.3 + s.phase)) / 2
    ctx.fillRect(Math.floor(s.x), Math.floor(s.y), s.size, s.size)
  }
  ctx.globalAlpha = 1
}

function hole(ctx: CanvasRenderingContext2D, strength: number, time: number, reduced: boolean) {
  if (strength <= 0) return
  ctx.save(); ctx.globalAlpha = strength; ctx.translate(HOLE.x, HOLE.y)
  for (let i = 4; i >= 1; i--) {   // the reach of its pull, as fading rings
    ctx.strokeStyle = VIOLET; ctx.globalAlpha = strength * 0.1 * (5 - i); ctx.lineWidth = 1
    ctx.beginPath(); ctx.arc(0, 0, HOLE.core + i * 22 - (reduced ? 0 : (time * 14) % 22), 0, Math.PI * 2); ctx.stroke()
  }
  ctx.globalAlpha = strength
  ctx.rotate(reduced ? 0 : time * 0.9)
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3
  ctx.beginPath(); ctx.ellipse(0, 0, HOLE.core + 9, HOLE.core + 3, 0, 0, Math.PI * 2); ctx.stroke()
  ctx.strokeStyle = VIOLET; ctx.lineWidth = 2
  ctx.beginPath(); ctx.ellipse(0, 0, HOLE.core + 15, HOLE.core + 6, 0.5, 0, Math.PI * 2); ctx.stroke()
  ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0, 0, HOLE.core, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}

function rock(ctx: CanvasRenderingContext2D, r: Rock, time: number, fade: number) {
  const o = outline(r), radius = ROCK_RADIUS[r.size], look = ROCK_LOOK[r.kind]
  const spin = ((r.seed % 7) - 3) * 0.12 * time
  wrapped(r.x, r.y, radius + 2, (x, y) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(spin); ctx.globalAlpha = fade
    ctx.beginPath()
    o.forEach((k, i) => { const a = i * Math.PI * 2 / o.length; if (i) ctx.lineTo(Math.cos(a) * radius * k, Math.sin(a) * radius * k); else ctx.moveTo(radius * k, 0) })
    ctx.closePath()
    ctx.fillStyle = look.fill; ctx.fill()
    ctx.strokeStyle = look.line; ctx.lineWidth = r.kind === 'ore' ? 1 + r.hp : 2; ctx.stroke()
    if (r.kind === 'ember') { ctx.fillStyle = look.line; ctx.globalAlpha = fade * 0.5; ctx.beginPath(); ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2); ctx.fill() }
    if (r.kind === 'ice') { ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = fade * 0.5; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-radius * 0.3, -radius * 0.35); ctx.lineTo(radius * 0.15, -radius * 0.05); ctx.stroke() }
    ctx.restore()
  })
}

function ship(ctx: CanvasRenderingContext2D, s: BeltState, view: View) {
  const p = s.ship
  if (!p.alive) return
  if (p.safe > 0 && Math.floor(p.safe / 6) % 2 === 0) return   // blinks while nothing can hurt it
  const look = SKINS[view.skin] ?? SKINS.classic, R = SHIP_RADIUS + 3
  const angle = p.heading * Math.PI * 2 / HEADINGS
  wrapped(p.x, p.y, R + 6, (x, y) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle)
    if (p.thrusting) {
      ctx.fillStyle = look.flame
      const len = 8 + (view.reduced ? 3 : Math.random() * 7)
      ctx.beginPath(); ctx.moveTo(-R * 0.55, -4); ctx.lineTo(-R * 0.55 - len, 0); ctx.lineTo(-R * 0.55, 4); ctx.closePath(); ctx.fill()
    }
    ctx.beginPath(); ctx.moveTo(R, 0); ctx.lineTo(-R * 0.75, -R * 0.72); ctx.lineTo(-R * 0.4, 0); ctx.lineTo(-R * 0.75, R * 0.72); ctx.closePath()
    ctx.fillStyle = '#0b0a14'; ctx.fill()
    ctx.strokeStyle = look.hull; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke()
    ctx.fillStyle = look.glass; ctx.beginPath(); ctx.arc(R * 0.15, 0, 2.6, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
    if (p.shield > 0) {
      const ending = p.shield < 30 && Math.floor(p.shield / 4) % 2 === 0
      ctx.strokeStyle = CYAN; ctx.globalAlpha = ending ? 0.35 : 0.9; ctx.lineWidth = 2
      ctx.beginPath(); ctx.arc(x, y, R + 5, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1
    }
  })
  if (p.drone > 0) {
    const dx = p.x + COS[p.droneHeading] * DRONE_ORBIT, dy = p.y + SIN[p.droneHeading] * DRONE_ORBIT
    ctx.fillStyle = GREEN; ctx.beginPath(); ctx.moveTo(dx, dy - 5); ctx.lineTo(dx + 5, dy); ctx.lineTo(dx, dy + 5); ctx.lineTo(dx - 5, dy); ctx.closePath(); ctx.fill()
  }
}

function hunters(ctx: CanvasRenderingContext2D, s: BeltState, time: number) {
  for (const h of s.hunters) {
    const r = HUNTERS[h.kind].radius, color = h.kind === 'stalker' ? RED : VIOLET
    ctx.save(); ctx.translate(h.x, h.y)
    ctx.fillStyle = '#0b0a14'; ctx.strokeStyle = color; ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(0, -r * 0.1, r, Math.PI, 0)   // a hood over a ragged hem
    for (let i = 0; i <= 4; i++) ctx.lineTo(r - i * r / 2, r * (i % 2 ? 0.45 : 0.85) + Math.sin(time * 8 + i) * 1.5)
    ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.fillStyle = h.bounty ? WHITE : MUTED
    ctx.fillRect(-r * 0.45, -r * 0.25, 3, 4); ctx.fillRect(r * 0.2, -r * 0.25, 3, 4)
    ctx.restore()
  }
}

function boss(ctx: CanvasRenderingContext2D, s: BeltState, time: number, fade: number) {
  const b = s.boss
  if (!b) return
  const color = SKY[s.spec.zone].star
  ctx.save(); ctx.translate(b.x, b.y); ctx.globalAlpha = fade
  ctx.rotate(time * 0.5)
  ctx.beginPath()
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; if (i) ctx.lineTo(Math.cos(a) * BOSS_RADIUS, Math.sin(a) * BOSS_RADIUS); else ctx.moveTo(BOSS_RADIUS, 0) }
  ctx.closePath(); ctx.fillStyle = '#120d1f'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke()
  ctx.rotate(-time * 1.3)
  ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.strokeRect(-11, -11, 22, 22)
  ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
  // how much of it is left, across the top of the field
  const w = 220, x = (W - w) / 2
  ctx.fillStyle = '#000000a0'; ctx.fillRect(x - 2, 24, w + 4, 10)
  ctx.fillStyle = RED; ctx.fillRect(x, 26, Math.max(0, w * b.hp / b.maxHp), 6)
  text(ctx, `WARDEN OF ${ZONES[s.spec.zone].name.toUpperCase()}`, W / 2, 20, WHITE, 10, 'center')
}

function hud(ctx: CanvasRenderingContext2D, s: BeltState) {
  const p = s.ship
  text(ctx, `ZONE ${s.spec.zone + 1} · ${ZONES[s.spec.zone].name.toUpperCase()}`, 10, H - 9, MUTED, 12)
  // shields in store
  for (let i = 0; i < MAX_CELLS; i++) {
    ctx.strokeStyle = CYAN; ctx.lineWidth = 2; ctx.globalAlpha = i < p.cells ? 1 : 0.25
    ctx.beginPath(); ctx.arc(W - 18 - i * 18, H - 14, 6, 0, Math.PI * 2); ctx.stroke()
    if (i < p.cells) { ctx.fillStyle = CYAN; ctx.globalAlpha = 0.35; ctx.fill() }
  }
  ctx.globalAlpha = 1
  text(ctx, 'SHIELDS', W - 18 - MAX_CELLS * 18, H - 9, MUTED, 12, 'right')
  // what is running, and for how much longer
  const bars: [string, number, number, string][] = []
  if (p.shield > 0) bars.push(['SHIELD', p.shield, SHIELD_TICKS, CYAN])
  if (p.wide > 0) bars.push([PICKUPS.wide.name.toUpperCase(), p.wide, WIDE_TICKS, GOLD])
  if (p.drone > 0) bars.push([PICKUPS.drone.name.toUpperCase(), p.drone, DRONE_TICKS, GREEN])
  bars.forEach(([label, left, of, color], i) => {
    const y = 22 + i * 16
    text(ctx, label, 10, y, color, 12)
    ctx.fillStyle = '#ffffff22'; ctx.fillRect(124, y - 8, 70, 6)
    ctx.fillStyle = color; ctx.fillRect(124, y - 8, 70 * left / of, 6)
  })
  // the chain and what it multiplies by
  const mult = multiplierFor(s.chain)
  if (s.chain > 1) {
    const top = s.boss ? 56 : 22   // under the warden's bar when there is one
    text(ctx, `CHAIN ${s.chain}`, W - 10, top, mult > 1 ? GOLD : MUTED, 12, 'right')
    ctx.fillStyle = '#ffffff22'; ctx.fillRect(W - 80, top + 4, 70, 4)
    ctx.fillStyle = GOLD; ctx.fillRect(W - 80, top + 4, 70 * s.chainTicks / CHAIN_TICKS, 4)
    if (mult > 1) text(ctx, `x${mult}`, W - 10, top + 30, GOLD, 20, 'right')
  }
}

function card(ctx: CanvasRenderingContext2D, lines: [string, string, number][], y: number, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha
  ctx.fillStyle = '#05040cb0'; ctx.fillRect(0, y - 34, W, lines.length * 24 + 26)
  lines.forEach(([value, color, size], i) => text(ctx, value, W / 2, y + i * 24, color, size, 'center'))
  ctx.restore()
}

export function drawFrame(ctx: CanvasRenderingContext2D, s: BeltState, view: View) {
  const { time, reduced, fx } = view
  ctx.save()
  if (fx.shake > 0 && !reduced) ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake)
  sky(ctx, s.spec.zone, time, reduced)
  hole(ctx, holeStrength(s), time, reduced)

  const opening = s.gap === 0 ? 1 - s.intro / INTRO_TICKS : 1
  // during a wave's opening its rocks fade in: they can touch nothing yet
  const fade = s.intro > 0 ? 0.25 + 0.5 * opening * (reduced ? 1 : 0.6 + 0.4 * Math.sin(time * 18)) : 1
  for (const r of s.rocks) rock(ctx, r, reduced ? 0 : time, fade)

  for (const k of s.pickups) {
    const look = PICKUP_LOOK[k.kind], ending = k.life < 150 && Math.floor(k.life / 8) % 2 === 0
    ctx.globalAlpha = ending ? 0.4 : 1
    ctx.strokeStyle = look.color; ctx.lineWidth = 2; ctx.fillStyle = '#0b0a14'
    ctx.beginPath(); ctx.arc(k.x, k.y, PICKUP_RADIUS, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.arc(k.x, k.y, PICKUP_RADIUS + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k.life / PICKUP_TICKS); ctx.globalAlpha *= 0.5; ctx.stroke()
    ctx.globalAlpha = ending ? 0.4 : 1
    text(ctx, look.letter, k.x, k.y + 5, look.color, 13, 'center')
  }
  ctx.globalAlpha = 1

  ctx.lineCap = 'round'
  for (const shot of s.shots) {
    ctx.strokeStyle = shot.drone ? GREEN : WHITE; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(shot.x, shot.y); ctx.lineTo(shot.x - shot.vx * 0.9, shot.y - shot.vy * 0.9); ctx.stroke()
  }
  for (const e of s.enemyShots) {
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(e.x, e.y, 3, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#ffd0d8'; ctx.fillRect(e.x - 1, e.y - 1, 2, 2)
  }
  hunters(ctx, s, reduced ? 0 : time)
  boss(ctx, s, reduced ? 0 : time, s.intro > 0 ? 0.35 + 0.65 * opening : 1)
  ship(ctx, s, view)

  for (const p of fx.sparks) { ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = p.color; ctx.fillRect(p.x - 1, p.y - 1, 2, 2) }
  ctx.globalAlpha = 1
  for (const p of fx.pops) { ctx.globalAlpha = Math.min(1, p.life * 1.6); text(ctx, p.text, p.x, p.y, p.color, 12, 'center') }
  ctx.globalAlpha = 1
  ctx.restore()

  hud(ctx, s)

  /* the cards */
  const zone = ZONES[s.spec.zone]
  if (!view.running) {
    // before a run and after it the cabinet lays its own words over the screen: just dim the field for them
    ctx.fillStyle = '#05040cb0'; ctx.fillRect(0, 0, W, H)
  } else if (view.paused) {
    ctx.fillStyle = '#05040ce8'; ctx.fillRect(0, 0, W, H)
    card(ctx, [['PAUSED', GOLD, 26], ['P, ESC OR TAP TO PLAY ON', WHITE, 10]], H / 2)
  } else if (s.gap > 0) {
    const zoneDone = s.spec.boss
    card(ctx, [[zoneDone ? `${zone.name.toUpperCase()} CLEARED` : `WAVE ${s.wave} CLEARED`, GREEN, 22], [`+${(CLEAR_BONUS + (zoneDone ? ZONE_BONUS : 0)).toLocaleString('en-US')}`, GOLD, 14]],
      H / 2 - 60, Math.min(1, s.gap / 20, (CLEAR_TICKS - s.gap) / 10 + 0.2))
  } else if (s.intro > 0) {
    const first = (s.wave - 1) % WAVES_PER_ZONE === 0
    const lines: [string, string, number][] = s.spec.boss
      ? [[`WARDEN OF ${zone.name.toUpperCase()}`, RED, 22], ['IT AIMS. IT THROWS RINGS. BREAK IT.', WHITE, 10]]
      : first ? [[`ZONE ${s.spec.zone + 1} · ${zone.name.toUpperCase()}`, GOLD, 24], [zone.note.toUpperCase(), WHITE, 10]]
        : [[`WAVE ${s.wave}`, GOLD, 22], [`${s.spec.kinds.length} ROCKS${s.spec.hunters.length ? ` · ${s.spec.hunters.length} VOIDLING${s.spec.hunters.length > 1 ? 'S' : ''}` : ''}`, WHITE, 10]]
    card(ctx, lines, 110, Math.min(1, s.intro / 20))
  }
}

/** A still for the cabinet card: a wave in full swing. */
export function drawCover(ctx: CanvasRenderingContext2D) {
  const s = createBeltState(3739851986)
  for (let i = 0; i < 260; i++) tickBelt(s, { right: i > 150 && i < 175, thrust: i > 180 && i < 215, fire: i > 150 })
  s.ship.safe = 0; s.ship.thrusting = true
  drawFrame(ctx, s, { skin: 'classic', time: 2.4, reduced: true, paused: false, running: true, fx: { sparks: [], pops: [], shake: 0 } })
  ctx.fillStyle = '#05040ca0'; ctx.fillRect(0, H / 2 - 50, W, 78)
  text(ctx, 'BELT BREAKER', W / 2, H / 2, GOLD, 40, 'center')
  text(ctx, 'BREAK THE BELT. BEAT THE WARDENS.', W / 2, H / 2 + 20, WHITE, 11, 'center')
}
