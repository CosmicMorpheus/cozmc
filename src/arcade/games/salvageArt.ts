/** Nightshift Salvage: everything drawn in 2D. The chase camera's arithmetic (shared with the 3D scene, so the
 * instruments line up with it), the instruments themselves, drawn sharp over the low-resolution 3D picture, and a
 * plain 2D view of the lane, used for the cabinet's cover, while the 3D scene loads, and on a device that
 * can't draw it. Nothing here changes the game: it only reads the state. */
import {
  meets, sighted, WAYLIGHT, STRAIGHT_AT, PULSES, LASER, CRUISE, APPROACH_FROM, CARGO_RADIUS, FERRY_TICKS, GATE_RADIUS, HAZARD_RADIUS, LANE, MODULES, TUG_RADIUS, GATE_AT, ahead, createSalvageState, gateAhead, lockable, nextModule, tickSalvage, timeLeft, type Hazard, type Module, type SalvageState,
} from './salvageEngine'

export const W = 640, H = 480
/* the brand kit's own colours (brand/brand-kit.html): --phos, --ember, --cyan, --blood, --text, --gold and --dim in src/styles.css */
export const PHOS = '#8dff6a', AMBER = '#ffb020', CYAN = '#59e6ff', RED = '#ff2d2d', WHITE = '#f1efe6', GOLD = '#f2c45c', DIM = '#7d7c76'

/** The chase camera: behind and above the tug, tipped down a little, never rolling (the horizon stays level). */
export const CAM = { back: 26, up: 9, pitch: 0.2, focal: 416 } as const
/** With a load on, it stands further back and higher, so the tug and what swings behind it are both in view. */
export const TOW_CAM = { back: 32, up: 13 } as const
const SIN = Math.sin(CAM.pitch), COS = Math.cos(CAM.pitch)
/** Where the camera is across the lane, and how far behind the tug (CAM.back if not given). It follows the tug loosely (the cabinet eases it). */
export interface Eye { x: number; y: number; back?: number }
export interface Dot { x: number; y: number; scale: number; depth: number }
/** A point in the lane, `dz` ahead of the tug, as a point on the 640 × 480 screen (null: behind the camera). */
export function project(eye: Eye, x: number, y: number, dz: number): Dot | null {
  const dx = x - eye.x, dy = y - eye.y, back = dz + (eye.back ?? CAM.back)
  const depth = back * COS - dy * SIN
  if (depth < 0.6) return null
  const scale = CAM.focal / depth
  return { x: W / 2 + dx * scale, y: H / 2 - (dy * COS + back * SIN) * scale, scale, depth }
}
/** How far ahead of the tug a module is, wherever it is. */
export const moduleAhead = (s: SalvageState, m: Module) => m.state === 'adrift' ? ahead(m.z, s.tug.z) : m.z - s.tug.z
/** Where the ferry is: waiting beside the lane, then crossing it once the lane is clear. */
export function ferryPose(s: SalvageState): { x: number; y: number; dz: number; crossing: number } {
  const side = s.seed & 1 ? 1 : -1, wait = LANE.halfWidth + 12
  if (s.ferry === 0) return { x: side * wait, y: 6, dz: ahead(LANE.leg * (MODULES - 1) + GATE_AT - 25, s.tug.z), crossing: 0 }
  const t = s.ferry / FERRY_TICKS
  // it comes up from behind, close alongside, and is a little way ahead when the shift ends
  return { x: side * (wait - (wait - 15) * Math.min(1, t * 3)), y: 6 - 2 * Math.min(1, t * 3), dz: -50 + t * 95, crossing: t }
}

/** How far the load is in front of the tug on the screen: 0 clear of it, 1 right over it. The load is drawn see-through by this much. */
export function covering(s: SalvageState, eye: Eye): number {
  if (s.towing < 0) return 0
  const m = s.modules[s.towing], dz = m.z - s.tug.z, t = project(eye, s.tug.x, s.tug.y, 0), c = project(eye, m.x, m.y, dz)
  if (!t || !c) return 0
  const d = Math.sqrt((c.x - t.x) ** 2 + (c.y - t.y) ** 2), rc = CARGO_RADIUS * c.scale, rt = TUG_RADIUS * t.scale
  const near = Math.max(0, Math.min(1, (rc * 0.95 + rt * 0.8 - d) / (rt * 0.8 + rc * 0.25))), front = Math.max(0, Math.min(1, (2.5 - dz) / 3))
  return near * near * (3 - 2 * near) * front
}
/** How solid a load that far in front is drawn: never quite gone. */
export const solidity = (cover: number) => 1 - 0.76 * cover

export interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; hot: boolean }

export interface Message { text: string; color: string; life: number }
export interface Recoil { direction: -1 | 1; life: number }
/** `lines` are short enough for a phone (CARD_LINE). */
export interface Card { paid: string; title: string; lines: { text: string; color: string }[]; go: string }
export const CARD_LINE = 38
export interface View {
  eye: Eye
  /** seconds, for things that only move for show */
  time: number
  reduced: boolean
  running: boolean
  paused: boolean
  /** the words for the tow control on this device: 'SPACE', 'TOW' or a pad's button */
  prompt: string
  /** and for the laser: 'F', 'FIRE' or a pad's button */
  fire?: string
  /** Controls were interrupted with a charge in progress. Press again before releasing. */
  carry?: boolean
  /** bits of what the laser has just broken, where they are in the lane (z as the tug's) and how much longer they glow, 1 to 0 */
  sparks?: readonly Spark[]
  message?: Message
  /** The impulse at release, even if the shot goes wide. */
  recoil?: Recoil
  /** the radio line showing now */
  radio?: { speaker: string; text: string; life: number }
  /** what to do next, for a pilot who has yet to deliver anything */
  hint?: string
  /** page pixels to one unit of the layout (see `reading`) */
  reading?: number
  /** only what is out in the lane: no counters, scope or messages (the introduction's clips) */
  bare?: boolean
  /** the highest line of the layout still in sight, when the picture is moved up behind the introduction */
  top?: number
  /** between two levels: what the last one paid, the next one, and what changes */
  card?: Card
  /** a line for the bottom of the screen: the view's size, the rules check */
  foot?: string
}

/** How many of the page's pixels one unit of the 640 × 480 layout covers just now: about 0.6 on an upright phone, 1.4 on a computer. */
let reading = 1.4
/** The size a label is drawn at. On a small screen it grows, so the least of them stays about 12 pixels tall on the page. */
export const sized = (size: number) => size >= 24 ? Math.round(size / 8) * 8 : size < 14 ? Math.max(size + 3, Math.min(20, 11.5 / reading)) : Math.max(size, Math.min(24, 14 / reading))
/** The brand kit's two faces: Silkscreen for the few big words only, on its 8-pixel grid, and Saira for every label. */
export const font = (size: number) => `700 ${sized(size)}px ${size >= 24 ? 'Silkscreen, ui-monospace, monospace' : 'Saira, system-ui, sans-serif'}`
export function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left') {
  ctx.font = font(size); ctx.textAlign = align; ctx.textBaseline = 'middle'
  ctx.strokeStyle = '#000c'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeText(value, x, y)   // a dark edge, so words read over rock, Earth and stars alike
  ctx.fillStyle = color; ctx.fillText(value, x, y)
}

/* ---------- the lesson ---------- */

/** What a new pilot should do right now, in a few words. `prompt` is the tow control on this device. */
export function lesson(s: SalvageState, prompt: string, fire = 'F'): string {
  if (s.over || s.ferry > 0) return ''
  const small = s.towing < 0 && s.delivered === 0 ? s.hazards.find(h => h.kind === 'rock' && !h.gone && h.z < LANE.leg) : undefined
  if (small) {
    const dz = ahead(small.z, s.tug.z)
    if (dz > 6 && dz < 130) {
      const tap = fire === 'LEFT MOUSE' ? 'CLICK' : `TAP ${fire}`
      return s.shots.length || sighted(s)?.at === small ? `${tap} TO BURST ROCK · OPTIONAL` : 'OPTIONAL · AIM AT THE SMALL ROCK'
    }
  }
  if (s.towing >= 0) {
    const { distance } = gateAhead(s)
    return distance > 150 ? 'LATCHED. IT SWINGS WIDE BEHIND YOU' : distance > 0 ? 'SMALL TURNS: AIM FOR THE BLUE RING' : 'HOLD STEADY: BRING THE LOAD THROUGH'
  }
  if (lockable(s)) return `PRESS ${prompt} TO LATCH IT`
  const m = nextModule(s)
  const far = m ? moduleAhead(s, m) : -1
  return far <= 0 || far > 320 ? '' : far > 110 ? 'STEER TO THE BLUE CIRCLE' : `GET READY TO PRESS ${prompt}`
}

/* ---------- the instruments ---------- */

const VIEW_AHEAD = 520
function brackets(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, width = 2) {
  const c = Math.max(4, r * 0.45)
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath()
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(x + sx * r, y + sy * (r - c)); ctx.lineTo(x + sx * r, y + sy * r); ctx.lineTo(x + sx * (r - c), y + sy * r)
  }
  ctx.stroke()
}
function chevron(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath()
  ctx.moveTo(x - size, y - size * 0.6); ctx.lineTo(x, y + size * 0.4); ctx.lineTo(x + size, y - size * 0.6); ctx.stroke()
}
const clock = (ticks: number) => { const s = Math.max(0, Math.ceil(ticks / 60)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** Is this wreckage about to be in the way of the tug, or of what it tows? */
export function threat(s: SalvageState, h: Hazard): 'tug' | 'cargo' | '' {
  const dz = ahead(h.z, s.tug.z), r = HAZARD_RADIUS[h.kind]
  if (dz < 2 || dz > 75) return ''
  const dx = s.tug.x - h.x, dy = s.tug.y - h.y, reach = r + TUG_RADIUS + 2
  if (dx * dx + dy * dy < reach * reach) return 'tug'
  if (s.towing >= 0) {
    const m = s.modules[s.towing], cx = m.x - h.x, cy = m.y - h.y, room = r + CARGO_RADIUS + 2
    if (cx * cx + cy * cy < room * room) return 'cargo'
  }
  return ''
}

export function drawHud(ctx: CanvasRenderingContext2D, s: SalvageState, v: View) {
  reading = v.reading ?? 1.4
  const tug = s.tug, playing = v.running && !s.over, small = sized(11), large = sized(18)
  const row = 19 + small * 1.2, top = row + small, clear = small * 0.7 + 1   // the second row; where the lesson goes; a label's distance from what it names
  const inSight = (y: number) => Math.max(y, (v.top ?? 0) + clear)   // a label never leaves the top of the picture
  ctx.save()
  const aim = playing ? sighted(s) : null, marked = aim && (aim.takes === 'tap' || aim.at.kind === 'marked') ? aim.at : null   // what the sights point out themselves
  if (playing && s.ferry === 0) {
    sights(ctx, s, v, aim)
    /* wreckage in the way: amber, with a chevron (a shape as well as a colour) */
    for (const h of s.hazards) {
      const who = h.gone ? '' : threat(s, h); if (!who || h === marked) continue
      const p = project(v.eye, h.x, h.y, ahead(h.z, tug.z)); if (!p) continue
      const r = Math.max(10, HAZARD_RADIUS[h.kind] * p.scale)
      brackets(ctx, p.x, p.y, r + 4, AMBER)
      chevron(ctx, p.x, p.y - r - 14, 8, AMBER)
      if (who === 'cargo') text(ctx, 'LOAD', p.x, p.y - r - 20 - clear, 10, AMBER, 'center')
    }
    if (s.towing < 0) {
      /* the next module: a cyan ring until it can be latched, then green brackets and the control to press */
      const m = nextModule(s), lock = lockable(s)
      if (m) {
        const dz = moduleAhead(s, m), p = dz > 0 && dz < VIEW_AHEAD ? project(v.eye, m.x, m.y, dz) : null
        if (p) {
          const r = Math.max(9, CARGO_RADIUS * 1.6 * p.scale)
          if (lock === m) { brackets(ctx, p.x, p.y, r, PHOS, 3); text(ctx, `${v.prompt}: LATCH`, p.x, inSight(p.y - r - clear), 12, PHOS, 'center') }
          else { ctx.strokeStyle = CYAN; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke(); text(ctx, `${Math.round(dz)}`, p.x, inSight(p.y - r - clear), 10, CYAN, 'center') }
        } else text(ctx, dz > 0 ? `NEXT SATELLITE ${Math.round(dz)} AHEAD` : 'NEXT SATELLITE: NEXT TIME ROUND', W / 2, top + small / 2, 10, CYAN, 'center')
      }
    } else {
      /* the gate to bring the load through */
      const { gate, distance } = gateAhead(s), p = distance < VIEW_AHEAD ? project(v.eye, gate.x, gate.y, distance) : null
      if (p) {
        const r = GATE_RADIUS * p.scale
        ctx.strokeStyle = CYAN; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(6, r), 0, 7); ctx.stroke(); ctx.setLineDash([])
        ctx.beginPath(); ctx.moveTo(p.x - 5, p.y); ctx.lineTo(p.x + 5, p.y); ctx.moveTo(p.x, p.y - 5); ctx.lineTo(p.x, p.y + 5); ctx.stroke()
        text(ctx, distance > 0 ? `RECYCLER ${Math.round(distance)}` : 'BRING THE LOAD THROUGH', p.x, inSight(p.y - Math.max(6, r) - clear), 10, CYAN, 'center')
      }
      if (!v.bare) scope(ctx, s, v.recoil)
    }
  }
  if (v.bare) { ctx.restore(); return }
  /* the contract: modules cleared, and the time left on the shift */
  for (let i = 0; i < MODULES; i++) {
    ctx.fillStyle = i < s.delivered ? PHOS : '#0009'; ctx.strokeStyle = i < s.delivered ? PHOS : DIM; ctx.lineWidth = 2
    ctx.fillRect(14 + i * 20, 12, 13, 13); ctx.strokeRect(14 + i * 20, 12, 13, 13)
  }
  text(ctx, s.ferry > 0 ? 'LANE CLEAR' : `SATELLITES ${s.delivered}/${MODULES}`, 14 + MODULES * 20 + 4, 19, 11, s.ferry > 0 ? PHOS : WHITE)
  if (playing && s.ferry === 0) text(ctx, `${s.chain ? `LEVEL ${s.level} · ` : ''}${LASER[s.tier].toUpperCase()} · SPEED ${Math.round(s.tug.vz / CRUISE * 100)}%`, 14, row, 10, WHITE)
  const left = timeLeft(s)
  text(ctx, `SHIFT ${clock(left)}`, W - 14, 19, 11, left < 30 * 60 && s.ferry === 0 ? AMBER : WHITE, 'right')
  if (playing && s.bumps > 0) text(ctx, `BUMPS ${s.bumps}`, W - 14, row, 10, AMBER, 'right')

  if (playing && v.hint) {
    ctx.font = font(18)
    const wide = ctx.measureText(v.hint).width + 24
    ctx.fillStyle = '#000000b0'; ctx.fillRect((W - wide) / 2, top, wide, large + 12)
    text(ctx, v.hint, W / 2, top + large / 2 + 6, 18, GOLD, 'center')
  }
  if (v.message && v.message.life > 0) {
    ctx.globalAlpha = Math.min(1, v.message.life * 2)
    text(ctx, v.message.text, W / 2, top + large * (v.hint ? 2 : 1.5) + (v.hint ? 14 : 8), 18, v.message.color, 'center')
    ctx.globalAlpha = 1
  }
  if (v.radio && v.radio.life > 0 && playing) {
    ctx.globalAlpha = Math.min(1, v.radio.life * 2)
    // large enough to read on a phone, where 640 becomes about 390; every line said during a tow ends short of the load scope
    const said = H - 14 - large * 0.9, name = said - large * 1.4
    ctx.font = font(18); ctx.fillStyle = '#000000b0'; ctx.fillRect(6, name - large * 0.8, ctx.measureText(v.radio.text).width + 16, large * 3)
    text(ctx, v.radio.speaker, 14, name, 14, CYAN); text(ctx, v.radio.text, 14, said, 18, WHITE)
    ctx.globalAlpha = 1
  }
  if (v.card) {
    const { paid, title, lines, go } = v.card, step = large * 1.7, tall = step * (lines.length + 2) + 56
    let y = (H - tall) / 2 + large / 2
    ctx.fillStyle = '#000000e6'; ctx.fillRect(0, 0, W, H)
    text(ctx, paid, W / 2, y, 18, GOLD, 'center'); y += 56
    text(ctx, title, W / 2, y, 40, PHOS, 'center'); y += 28 + step * 0.7
    for (const l of lines) { text(ctx, l.text, W / 2, y, 18, l.color, 'center'); y += step }
    text(ctx, go, W / 2, y + step * 0.3, 18, WHITE, 'center')
  }
  if (v.running && v.paused) {
    ctx.fillStyle = '#000c'; ctx.fillRect(0, 0, W, H)
    text(ctx, 'PAUSED', W / 2, H / 2 - 14, 28, GOLD, 'center')
    text(ctx, 'P OR TAP TO PLAY ON', W / 2, H / 2 + 6 + small, 14, WHITE, 'center')
  }   // (before and after a run the cabinet lays its own dark panel over the screen)
  if (v.foot) text(ctx, v.foot, W / 2, H - small * 0.75, 10, WHITE, 'center')
  ctx.restore()
}

// Keep the existing 38-unit release margin. Compare at impact, since a bolt moves on its
// release tick, then spends several more ticks in flight while the tug keeps approaching.
const RELEASE_MARGIN = 38
const flightTicks = (dz: number) => Math.max(1, Math.ceil((dz - HAZARD_RADIUS.marked) / WAYLIGHT.speed))
const IMPACT_MARGIN = RELEASE_MARGIN - (flightTicks(RELEASE_MARGIN) - 1) * CRUISE

/** At impact this is a warning about the time left for the halves to part, never a promise of safe passage. */
export function lateSplit(s: SalvageState, z: number, ticksToImpact = 0): boolean {
  return ahead(z, s.tug.z) - ticksToImpact * s.tug.vz < IMPACT_MARGIN
}

/** The shot keeps its own aim as the tug moves. Only a charged bolt with a clear path to this rock supersedes the normal guidance. */
export function advice(s: SalvageState, h: Hazard, fire: string, sightedNow: boolean, carry = false): string {
  const dz = ahead(h.z, s.tug.z), room = HAZARD_RADIUS.marked + WAYLIGHT.aim, x = h.x - s.tug.x, y = h.y - s.tug.y
  for (const b of s.shots) {
    if (b.big && meets(s, b.x, b.y, b.z, b.left) === h) {
      return lateSplit(s, h.z, flightTicks(ahead(h.z, b.z))) ? 'LATE SHOT' : 'ON TARGET'
    }
  }
  if (s.towing < 0 && dz > WAYLIGHT.range) return ''   // there is a satellite to latch first
  if (s.tier < 3) return 'GO WIDE'
  // The tug moves before it fires. Leave room for the release tick and the full flight.
  const need = IMPACT_MARGIN + (s.cool + WAYLIGHT.charge - s.charge + flightTicks(RELEASE_MARGIN)) * s.tug.vz + (s.charge ? 0 : 12)
  if (dz < need) return 'GO WIDE'
  if (s.cool) return 'COOLING'
  if (carry) return fire === 'FIRE' ? 'PRESS FIRE AGAIN' : fire === 'LEFT MOUSE' ? 'HOLD MOUSE AGAIN' : `HOLD ${fire} AGAIN`
  if (!s.charge) return fire === 'FIRE' ? 'HOLD DOWN FIRE' : `HOLD ${fire}`
  if (s.charge < WAYLIGHT.charge) return 'KEEP HOLDING'
  if (sightedNow) return fire === 'FIRE' ? 'LIFT OFF FIRE' : fire === 'LEFT MOUSE' ? 'RELEASE MOUSE' : `LET GO OF ${fire}`
  if (x * x + y * y > room * room) return 'AIM AT ROCK'
  return dz > WAYLIGHT.range + HAZARD_RADIUS.marked ? 'KEEP HOLDING' : 'GO WIDE'
}

/** Waylight's sights: a small cross straight ahead of the tug, a mark on whatever it would hit and what that takes, and the ring that
 * closes as a shot charges. A shape and a word for each, so none of it needs colour or sound. What can be shot is red and what must be
 * steered around is amber: green brackets are only ever a satellite to latch. */
function sights(ctx: CanvasRenderingContext2D, s: SalvageState, v: View, aim: ReturnType<typeof sighted>) {
  const tug = s.tug, fire = v.fire ?? 'F', full = s.charge >= WAYLIGHT.charge
  const labels: { word: string; colour: string; at: number; y: number }[] = []
  /* the marked asteroid ahead is always pointed out, in the sights or not */
  for (const h of s.hazards) {
    if (h.gone || h.kind !== 'marked') continue
    const dz = ahead(h.z, tug.z), p = dz > 6 && dz < 210 ? project(v.eye, h.x, h.y, dz) : null; if (!p) continue
    const r = HAZARD_RADIUS.marked * p.scale + 5
    const word = advice(s, h, fire, aim?.at === h, v.carry), colour = s.tier < 3 || word === 'GO WIDE' || word === 'LATE SHOT' ? AMBER : RED
    brackets(ctx, p.x, p.y, r, colour)
    if (word) labels.push({ word, colour, at: p.x, y: p.y + r + 16 })
  }
  if (aim && aim.takes === 'tap') {
    const p = project(v.eye, aim.at.x, aim.at.y, ahead(aim.at.z, tug.z)), left = (PULSES[aim.at.kind] ?? 1) - aim.at.hits
    if (p) { const r = Math.max(10, HAZARD_RADIUS[aim.at.kind] * p.scale + 4); brackets(ctx, p.x, p.y, r, RED); text(ctx, left > 1 ? `${fire} ×${left}` : fire, p.x, p.y + r + sized(12) * 0.85, 12, RED, 'center') }
  }
  const c = project(v.eye, tug.x, tug.y, 80)
  if (c) cross(ctx, s, c, aim, full)
  for (const { word, colour, at, y } of labels) {   // last, so the closing ring never runs through the words
    ctx.font = font(15)
    const width = ctx.measureText(word).width + 14, x = Math.max(width / 2, Math.min(W - width / 2, at))
    ctx.fillStyle = '#000000db'; ctx.fillRect(x - width / 2, y - sized(15) * 0.75, width, sized(15) * 1.5)
    text(ctx, word, x, y, 15, colour, 'center')
  }
}
/** The cross straight ahead of the tug, with the ring that closes as a shot charges, or how far the laser has cooled. */
function cross(ctx: CanvasRenderingContext2D, s: SalvageState, c: { x: number; y: number }, aim: ReturnType<typeof sighted>, full: boolean) {
  ctx.strokeStyle = aim && aim.takes !== 'nothing' ? RED : '#f1efe6b0'; ctx.lineWidth = 2; ctx.beginPath()
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(c.x + x * 5, c.y + y * 5); ctx.lineTo(c.x + x * 11, c.y + y * 11) }
  ctx.stroke()
  if (s.charge) {
    const k = Math.min(1, s.charge / WAYLIGHT.charge)
    ctx.strokeStyle = RED; ctx.lineWidth = full ? 4 : 2; ctx.beginPath(); ctx.arc(c.x, c.y, 16 + (1 - k) * 44, 0, 7); ctx.stroke()
  } else if (s.cool) { ctx.strokeStyle = DIM; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(c.x, c.y, 16, -Math.PI / 2, -Math.PI / 2 + (1 - s.cool / WAYLIGHT.cool) * Math.PI * 2); ctx.stroke() }
}

/** The load scope: the tug in the middle, seen from behind; the dot is the load, the ring the gate coming up.
 * It answers "will the load clear it?" when the load has swung out of sight. */
function scope(ctx: CanvasRenderingContext2D, s: SalvageState, recoil?: Recoil) {
  const m = s.modules[s.towing], tug = s.tug, cx = W - 62, cy = H - 70, half = 46, unit = half / 22
  const strain = s.tension > 0.6
  ctx.fillStyle = '#000000cc'; ctx.fillRect(cx - half, cy - half, half * 2, half * 2)
  ctx.strokeStyle = strain ? AMBER : DIM; ctx.lineWidth = 2; ctx.strokeRect(cx - half, cy - half, half * 2, half * 2)
  ctx.save(); ctx.beginPath(); ctx.rect(cx - half, cy - half, half * 2, half * 2); ctx.clip()
  const { gate, distance } = gateAhead(s)
  const mx = (m.x - tug.x) * unit, my = -(m.y - tug.y) * unit
  let through = false
  if (distance < 260) {
    const gx = (gate.x - tug.x) * unit, gy = -(gate.y - tug.y) * unit, r = GATE_RADIUS * unit
    through = (mx - gx) * (mx - gx) + (my - gy) * (my - gy) < r * r
    ctx.strokeStyle = through ? PHOS : CYAN; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx + gx, cy + gy, r, 0, 7); ctx.stroke()
  }
  ctx.strokeStyle = strain ? AMBER : DIM; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + mx, cy + my); ctx.stroke()
  ctx.fillStyle = WHITE; ctx.beginPath(); ctx.moveTo(cx, cy - 5); ctx.lineTo(cx + 5, cy + 4); ctx.lineTo(cx - 5, cy + 4); ctx.fill()
  ctx.fillStyle = through ? PHOS : GOLD; ctx.fillRect(cx + mx - 4, cy + my - 4, 8, 8)
  ctx.restore()
  text(ctx, `LOAD ${Math.round(m.condition * 100)}%`, cx + half, cy - half - sized(11) * 0.7, 11, strain || m.condition < 0.6 ? AMBER : WHITE, 'right')
  if (strain) { chevron(ctx, cx + half - 10, cy - half + 10, 5, AMBER) }
  // A brief, stationary arrow ties the sideways kick to the shot, separate from cable strain.
  if (recoil && recoil.life > 0) {
    const d = recoil.direction, y = cy - half - 16 - sized(11) * 1.3, x = cx + d * 47
    ctx.save(); ctx.globalAlpha = Math.min(1, recoil.life * 5)
    ctx.fillStyle = '#000000eb'; ctx.fillRect(cx - 56, y - 13, 112, 26)
    text(ctx, 'RECOIL', cx - d * 15, y, 13, AMBER, 'center')
    ctx.strokeStyle = AMBER; ctx.lineWidth = 3; ctx.beginPath()
    ctx.moveTo(x - d * 18, y); ctx.lineTo(x, y)
    ctx.moveTo(x - d * 7, y - 6); ctx.lineTo(x, y); ctx.lineTo(x - d * 7, y + 6)
    ctx.stroke(); ctx.restore()
  }
  // tension, as a bar under the scope
  ctx.fillStyle = '#0009'; ctx.fillRect(cx - half, cy + half + 4, half * 2, 5)
  ctx.fillStyle = strain ? AMBER : PHOS; ctx.fillRect(cx - half, cy + half + 4, half * 2 * Math.min(1, s.tension), 5)
}

/* ---------- the plain 2D view of the lane ---------- */

/** Pairs of tall lights either side of the lane: where the open straight begins, and where the slowdown for a gate does. */
export const MARKER_X = 31
export const MARKERS: readonly (readonly [number, string])[] = [[STRAIGHT_AT, '#bfe4ff'], [GATE_AT - APPROACH_FROM, AMBER]]
const STARS = (() => { const o = { seed: 77 }, list: [number, number, number][] = []; const next = () => { o.seed = (Math.imul(o.seed, 1664525) + 1013904223) >>> 0; return o.seed / 4294967296 }; for (let i = 0; i < 110; i++) list.push([next() * W, next() * H * 0.8, next()]); return list })()
export const HAZARD_COLOR: Record<Hazard['kind'], string> = { booster: '#c9c4d6', asteroid: '#7d6f66', truss: '#9aa0b5', fragment: '#d9b25a', rock: '#8f8378', marked: '#8a7466', half: '#8a7466' }

function sky(ctx: CanvasRenderingContext2D, v: View) {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#05050f'); g.addColorStop(1, '#0a1024')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  for (const [x, y, b] of STARS) { ctx.fillStyle = b > 0.8 ? '#ffffff' : '#8d93b8'; ctx.fillRect(Math.round((x - v.eye.x * 0.6 + W) % W), Math.round(y + v.eye.y * 0.4), b > 0.9 ? 2 : 1, b > 0.9 ? 2 : 1) }
  // Earth's limb, low in the frame: it barely moves, which is what makes the rest feel fast
  const ex = W * 0.3 - v.eye.x * 1.2, ey = H + 560 + v.eye.y * 1.2
  const e = ctx.createRadialGradient(ex, ey, 600, ex, ey, 700); e.addColorStop(0, '#16407a'); e.addColorStop(0.93, '#2d7fd0'); e.addColorStop(1, '#9ad8ff00')
  ctx.fillStyle = e; ctx.beginPath(); ctx.arc(ex, ey, 700, 0, 7); ctx.fill()
}

export function drawWire(ctx: CanvasRenderingContext2D, s: SalvageState, v: View) {
  sky(ctx, v)
  const tug = s.tug, things: { depth: number; draw: () => void }[] = []
  const add = (p: Dot | null, draw: (p: Dot) => void) => { if (p && p.x > -200 && p.x < W + 200) things.push({ depth: p.depth, draw: () => draw(p) }) }
  /* lane lights: red until the lane is clear, then green */
  const first = Math.floor(tug.z / 40) * 40
  for (let z = first - 40; z < first + VIEW_AHEAD; z += 40) for (const side of [-1, 1]) {
    for (const edge of [-1, 1]) add(project(v.eye, side * LANE.halfWidth, edge * LANE.halfHeight, z - tug.z), p => { ctx.fillStyle = s.ferry > 0 ? PHOS : '#d0524f'; const r = Math.max(1, 0.5 * p.scale); ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2) })
  }
  for (const g of s.gates) {
    const dz = ahead(g.z, tug.z); if (dz < -10 || dz > VIEW_AHEAD) continue
    add(project(v.eye, g.x, g.y, dz), p => { ctx.strokeStyle = CYAN; ctx.lineWidth = Math.max(2, 0.7 * p.scale); ctx.beginPath(); ctx.arc(p.x, p.y, GATE_RADIUS * p.scale, 0, 7); ctx.stroke() })
  }
  for (const h of s.hazards) {
    const dz = ahead(h.z, tug.z); if (h.gone || dz < -15 || dz > VIEW_AHEAD) continue
    add(project(v.eye, h.x, h.y, dz), p => {
      const r = HAZARD_RADIUS[h.kind] * p.scale, spin = v.time * 0.5 + h.z
      ctx.fillStyle = HAZARD_COLOR[h.kind]; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath()
      const sides = h.kind === 'booster' ? 4 : h.kind === 'fragment' ? 3 : h.kind === 'truss' ? 4 : 7
      for (let i = 0; i < sides; i++) {
        const a = spin + (i / sides) * Math.PI * 2, squash = h.kind === 'booster' || h.kind === 'truss' ? (i % 2 ? 0.45 : 1) : 0.85 + ((i * 37) % 10) / 40
        ctx.lineTo(p.x + Math.cos(a) * r * squash, p.y + Math.sin(a) * r * squash)
      }
      ctx.closePath(); ctx.fill(); ctx.stroke()
      if (PULSES[h.kind] || h.kind === 'marked') { ctx.strokeStyle = '#ffb04a'; ctx.lineWidth = Math.max(1, 0.4 * p.scale); ctx.beginPath(); ctx.moveTo(p.x, p.y - r * 0.8); ctx.lineTo(p.x + r * 0.2, p.y - r * 0.2); ctx.lineTo(p.x - r * 0.15, p.y + r * 0.2); ctx.lineTo(p.x, p.y + r * 0.8); ctx.stroke() }   // the crack
    })
  }
  for (const [at, colour] of MARKERS) for (let leg = 0; leg < MODULES; leg++) {
    const dz = ahead(leg * LANE.leg + at, tug.z); if (dz < -10 || dz > VIEW_AHEAD) continue
    for (const side of [-1, 1]) add(project(v.eye, side * MARKER_X, 0, dz), p => { ctx.fillStyle = colour; ctx.fillRect(p.x - Math.max(1, 0.6 * p.scale), p.y - 6 * p.scale, Math.max(2, 1.2 * p.scale), 12 * p.scale) })
  }
  for (const b of s.shots) add(project(v.eye, b.x, b.y, b.z - tug.z), p => { ctx.fillStyle = PHOS; const r = (b.big ? 1.2 : 0.4) * p.scale; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2) })
  for (const k of v.sparks ?? []) add(project(v.eye, k.x, k.y, k.z - tug.z), p => { ctx.fillStyle = k.hot ? '#ffcf7a' : PHOS; const r = Math.max(1, 0.35 * k.life * p.scale); ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2) })
  for (const m of s.modules) {
    if (m.state === 'delivered') continue
    const dz = moduleAhead(s, m); if (dz < -(v.eye.back ?? CAM.back) || dz > VIEW_AHEAD) continue
    add(project(v.eye, m.x, m.y, dz), p => {
      ctx.globalAlpha = s.towing === m.id ? solidity(covering(s, v.eye)) : 1
      const r = CARGO_RADIUS * p.scale
      ctx.fillStyle = '#2c5fae'; ctx.fillRect(p.x - r * 2.1, p.y - r * 0.35, r * 4.2, r * 0.7)
      ctx.fillStyle = GOLD; ctx.fillRect(p.x - r * 0.7, p.y - r * 0.7, r * 1.4, r * 1.4)
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(p.x - r * 0.7, p.y - r * 0.7, r * 1.4, r * 1.4); ctx.globalAlpha = 1
    })
  }
  const f = ferryPose(s)
  if (f.dz > -CAM.back && f.dz < VIEW_AHEAD) add(project(v.eye, f.x, f.y, f.dz), p => {
    const w = 5 * p.scale, h = 4 * p.scale
    ctx.fillStyle = '#d8d6e6'; ctx.fillRect(p.x - w, p.y - h, w * 2, h * 2)
    ctx.fillStyle = GOLD; for (let i = -2; i <= 2; i++) ctx.fillRect(p.x + i * w * 0.36 - w * 0.1, p.y - h * 0.3, w * 0.2, h * 0.4)
  })
  const t = project(v.eye, tug.x, tug.y, 0)
  if (s.towing >= 0 && t) {
    const m = s.modules[s.towing], c = project(v.eye, m.x, m.y, m.z - tug.z)
    if (c) things.push({ depth: (t.depth + c.depth) / 2, draw: () => { ctx.strokeStyle = s.tension > 0.6 ? AMBER : '#c9c4d6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(c.x, c.y); ctx.stroke() } })
  }
  add(t, p => {
    const r = TUG_RADIUS * p.scale, lean = v.reduced ? 0 : tug.vx * 0.9
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(lean)
    ctx.fillStyle = !s.over && tug.safe > 0 && Math.floor(v.time * 12) % 2 ? '#ffffff' : '#d5d2e2'
    ctx.fillRect(-r * 1.2, -r * 0.5, r * 2.4, r)                                   // the broad hull, from behind
    ctx.fillStyle = PHOS; ctx.fillRect(-r * 0.9, -r * 0.2, r * 1.8, r * 0.22)        // the stern stripe
    ctx.fillStyle = '#ff9d4a'; ctx.fillRect(-r * 0.95, r * 0.15, r * 0.5, r * 0.3); ctx.fillRect(r * 0.45, r * 0.15, r * 0.5, r * 0.3)   // engines
    ctx.restore()
  })
  things.sort((a, b) => b.depth - a.depth).forEach(thing => thing.draw())
}

/** The cabinet's thumbnail: the tug bringing a module up on a gate, the wreckage it has just threaded behind the title. */
export function drawCover(ctx: CanvasRenderingContext2D) {
  const s = createSalvageState(20261223)
  // put the tug on a module, latch it, and fly on until the load is swinging behind and the ring is coming up
  s.tug.z = s.modules[0].z - 12; s.tug.x = s.modules[0].x; s.tug.y = s.modules[0].y
  tickSalvage(s, { tow: true })
  for (let i = 0; i < 420; i++) tickSalvage(s, { x: Math.sign(s.gates[0].x + 6 - s.tug.x) * (Math.abs(s.gates[0].x + 6 - s.tug.x) > 1 ? 1 : 0), y: i < 60 ? 1 : i > 330 ? -1 : 0 })
  const v: View = { eye: { x: s.tug.x * 0.8, y: s.tug.y * 0.8 + CAM.up }, time: 3, reduced: false, running: true, paused: false, prompt: 'SPACE' }
  drawWire(ctx, s, v)
  ctx.fillStyle = '#05050fb0'; ctx.fillRect(0, 22, W, 92)
  text(ctx, 'NIGHTSHIFT SALVAGE', W / 2, 58, 34, GOLD, 'center')
  text(ctx, 'THE SCRAP BELT', W / 2, 92, 14, WHITE, 'center')
}
