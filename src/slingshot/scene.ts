/* ============================================================
   SLINGSHOT, the picture.
   A black hole, one ring per multiplier, and the COZMC astronaut. Nothing here decides
   anything: the page tells the scene what the chain said and the scene shows it.

   The one thing to read on screen: when the result arrives, the hole's pull (violet) spreads
   outward to a radius worked out from the roll. If it reaches the ring you chose, you are
   swallowed; if it stops short, you whip round and escape. So how close a call it was is real.

   256×192 logical pixels, scaled up with crisp edges like the rest of the arcade.
   ============================================================ */
import { astronaut, HELMETS } from '../arcade/games/space'
import { sfx } from '../arcade/sfx'

export const W = 256, H = 192
const CX = 148, CY = 94                 // the hole
const HORIZON = 10, PARK = 84           // event horizon, and the holding orbit a launch waits on
const RING_OUT = 72, RING_IN = 28       // radii of the lowest and highest multiplier on offer
const PAD_X = 24, PAD_Y = 170           // the launch pad, bottom left
const ENTRY = 2.5                       // angle at which a launch joins the holding orbit
const LABELS = 3.72                     // angle the ring names sit at (up and to the left, clear of the launch path)

/** One colour per ring, safest to wildest. */
export const RING_COLORS = ['#8dff6a', '#59e6ff', '#ffb020', '#ff8ad8', '#b06bff', '#ff5a1f', '#f1efe6']

export interface Result { won: boolean; pull: number }
export interface SceneHandle {
  setTiers(multipliers: number[]): void
  setChoice(multiplier: number): void
  setSkin(id: string): void
  /** the wallet is being asked to sign */
  arm(): void
  /** the bet is on its way: lift off and wait in orbit */
  launch(): void
  /** 0 to 1: how near the deciding block is */
  progress(p: number): void
  /** the result is in: play it, then call `done` */
  resolve(result: Result, done: () => void): void
  /** show a finished result without the flight (reduced motion, or a launch settled while away) */
  show(result: Result): void
  reset(): void
  destroy(): void
}

type Phase = 'idle' | 'armed' | 'liftoff' | 'orbit' | 'dive' | 'whip' | 'exit' | 'fall' | 'result'
interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string }

const ease = (t: number) => t * t * (3 - 2 * t)
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }

/* ---------------- artwork ----------------
   Painted layers that replace the code-drawn starfield, launch pad and black hole once they have loaded.
   Each is drawn at the game's own 256 × 192 scale from art made at 4× in 4 × 4 blocks, so nearest-neighbour
   sampling keeps it crisp. If one fails to load, that layer stays drawn by code. */
export interface SceneArt { backdrop?: string; pad?: string; hole?: string; holeStrip?: string }
export const SCENE_ART: SceneArt = {
  backdrop: '/assets/slingshot/backdrop.webp',   // 1024 × 768
  pad: '/assets/slingshot/pad.png',              // 128 × 64; the deck touches down at (64, 16)
  hole: '/assets/slingshot/hole.png',            // 192 × 192, centred; the still, and the reduced-motion version
  holeStrip: '/assets/slingshot/hole-strip.png', // 8 frames of 192 × 192 in a row, turning clockwise at 8 a second
}
const loaded = new Map<string, { img: HTMLImageElement; ok: boolean; waiting: Set<() => void> }>()
function artImage(url: string | undefined, onReady: () => void): HTMLImageElement | null {
  if (!url || typeof Image === 'undefined') return null
  let entry = loaded.get(url)
  if (!entry) {
    const img = new Image(), e = { img, ok: false, waiting: new Set<() => void>() }
    loaded.set(url, e)
    img.decoding = 'async'
    img.onload = () => { e.ok = img.naturalWidth > 0; e.waiting.forEach(f => f()); e.waiting.clear() }
    img.onerror = () => { e.waiting.clear() }
    img.src = url
    entry = e
  }
  if (entry.ok) return entry.img
  entry.waiting.add(onReady)
  return null
}

export function createScene(canvas: HTMLCanvasElement, opts: { skin?: string; cover?: boolean; art?: SceneArt } = {}): SceneHandle {
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const urls = opts.art ?? SCENE_ART
  const redraw = () => { if (opts.cover) draw() }        // the animated scene picks new art up on its next frame
  const art = () => ({
    backdrop: artImage(urls.backdrop, redraw), pad: artImage(urls.pad, redraw),
    hole: artImage(urls.hole, redraw), strip: still ? null : artImage(urls.holeStrip, redraw),
  })

  let tiers = [2, 5, 10, 100], choice = 2, skin = opts.skin ?? 'classic'
  let phase: Phase = 'idle', phaseT = 0, clock = 0
  let angle = ENTRY, radius = PARK, near = 0          // where the astronaut is, and how near the deciding block is
  let x = PAD_X, y = PAD_Y - 9, look = 1, stretch = 1
  let vx = 0, vy = 0, turned = 0, diveFrom = PARK
  let result: Result | null = null, halo = 0, onDone: (() => void) | null = null
  let flash = 0, lastTick = -1
  const bits: Bit[] = [], trail: { x: number; y: number }[] = []
  const stars = Array.from({ length: 70 }, (_, i) => ({ x: Math.floor(hash(i) * W), y: Math.floor(hash(i + 99) * H), f: hash(i + 7), big: hash(i + 31) > 0.9 }))

  /* ---- where a multiplier sits: the rings on offer are evenly spaced, anything else is placed between them by ratio ---- */
  function ringRadius(i: number) { return tiers.length < 2 ? (RING_OUT + RING_IN) / 2 : lerp(RING_OUT, RING_IN, i / (tiers.length - 1)) }
  function radiusOf(multiplier: number) {
    if (!Number.isFinite(multiplier)) return HORIZON + 2
    const pts: [number, number][] = [[Math.min(0.97, tiers[0] / 2), PARK - 2], ...tiers.map((m, i): [number, number] => [m, ringRadius(i)]), [tiers[tiers.length - 1] * 100, HORIZON + 3]]
    if (multiplier <= pts[0][0]) return pts[0][1]
    for (let i = 1; i < pts.length; i++) {
      if (multiplier <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], Math.log(multiplier / pts[i - 1][0]) / Math.log(pts[i][0] / pts[i - 1][0]))
    }
    return HORIZON + 3
  }
  const chosen = () => Math.max(0, tiers.indexOf(choice))
  const chosenRadius = () => ringRadius(chosen())
  const colorOf = (i: number) => RING_COLORS[i % RING_COLORS.length]

  function go(next: Phase) { phase = next; phaseT = 0 }
  function spark(n: number, colors: string[], speed: number, px = x, py = y) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random())
      bits.push({ x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.5 + Math.random() * 0.7, color: colors[i % colors.length] })
    }
  }
  const finish = () => { const f = onDone; onDone = null; go('result'); f?.() }

  /* ---------------- motion ---------------- */
  function update(dt: number) {
    clock += dt; phaseT += dt
    flash = Math.max(0, flash - dt * 2.2)
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]
      b.life += dt; b.x += b.vx * dt; b.y += b.vy * dt
      if (phase === 'fall' || phase === 'result') {          // loose bits drift into the hole
        const dx = CX - b.x, dy = CY - b.y, d = Math.hypot(dx, dy) || 1
        b.vx += (dx / d) * 60 * dt; b.vy += (dy / d) * 60 * dt
      }
      if (b.life > b.max) bits.splice(i, 1)
    }
    const onOrbit = () => { x = CX + Math.cos(angle) * radius; y = CY + Math.sin(angle) * radius; look = Math.sin(angle) > 0 ? -1 : 1 }

    if (phase === 'idle' || phase === 'armed') {
      x = PAD_X; y = PAD_Y - 9 + (phase === 'armed' ? Math.sin(clock * 40) * 0.6 : Math.sin(clock * 2) * 1.2); look = 1; stretch = 1
      if (phase === 'armed' && Math.random() < 0.5) bits.push({ x: PAD_X - 2 + Math.random() * 4, y: PAD_Y - 2, vx: (Math.random() - 0.5) * 14, vy: 18 + Math.random() * 20, life: 0, max: 0.35, color: Math.random() < 0.5 ? '#ffd13a' : '#ff5a1f' })
    } else if (phase === 'liftoff') {
      const t = ease(clamp(phaseT / 1.15)), ex = CX + Math.cos(ENTRY) * PARK, ey = CY + Math.sin(ENTRY) * PARK
      x = lerp(PAD_X, ex, t); y = lerp(PAD_Y - 9, ey, t) - Math.sin(t * Math.PI) * 14; look = 1
      if (Math.random() < 0.8) bits.push({ x, y: y + 5, vx: -20 + (Math.random() - 0.5) * 16, vy: 24 + Math.random() * 16, life: 0, max: 0.4, color: Math.random() < 0.5 ? '#ffd13a' : '#ff5a1f' })
      if (phaseT >= 1.15) { angle = ENTRY; radius = PARK; go('orbit') }
    } else if (phase === 'orbit') {
      radius = lerp(radius, PARK - 12 * near, clamp(dt * 2))
      angle += (0.95 + 1.1 * near) * dt
      onOrbit()
      const beat = Math.floor(near * 8)                       // a blip for each block that passes
      if (beat !== lastTick) { if (lastTick >= 0) sfx.tone(330 + beat * 48, 0.05, 'square', 0.035); lastTick = beat }
    } else if (phase === 'dive') {
      const T = 2.3, t = clamp(phaseT / T), target = chosenRadius()
      radius = lerp(diveFrom, target, ease(t))
      angle += (1.6 + 3.2 * t) * (PARK / radius) ** 0.6 * dt
      onOrbit()
      if (result) halo = lerp(HORIZON, radiusOf(result.pull), 1 - (1 - clamp((phaseT - 0.25) / 1.7)) ** 3)
      if (t >= 1 && result) {
        if (result.won) { turned = 0; flash = 1; sfx.pickup(); go('whip') } else { diveFrom = radius; sfx.hit(); go('fall') }
      }
    } else if (phase === 'whip') {
      const w = 7.5 * (PARK / radius) ** 0.5
      angle += w * dt; turned += w * dt
      onOrbit()
      if (Math.random() < 0.7) spark(1, [colorOf(chosen()), '#ffffff'], 26)
      // leave along the tangent once it points up and to the right
      const tx = -Math.sin(angle), ty = Math.cos(angle)
      if (turned > Math.PI * 1.2 && tx > 0.55 && ty < -0.2) { vx = tx * 150; vy = ty * 150; look = 1; spark(22, [colorOf(chosen()), '#ffffff', '#ffd13a'], 70); sfx.level(); go('exit') }
    } else if (phase === 'exit') {
      vx *= 1 + 2.4 * dt; vy *= 1 + 2.4 * dt
      x += vx * dt; y += vy * dt
      if (x > W + 16 || y < -16 || phaseT > 1.6) finish()
    } else if (phase === 'fall') {
      const T = 1.25, t = clamp(phaseT / T)
      radius = lerp(diveFrom, 2, t * t)
      angle += (6 + 16 * t) * dt
      stretch = 1 + 2.2 * t
      onOrbit()
      if (Math.random() < 0.6) bits.push({ x, y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, life: 0, max: 0.5, color: Math.random() < 0.5 ? '#ff8ad8' : '#ffb020' })
      if (t >= 1) { flash = 1; spark(34, ['#ff5a1f', '#ffb020', '#ff8ad8', '#b06bff'], 55, CX, CY); sfx.over(); finish() }
    }
    if (phase !== 'idle' && phase !== 'armed' && phase !== 'result') { trail.push({ x, y }); if (trail.length > 26) trail.shift() } else if (trail.length) trail.shift()
  }

  /* ---------------- drawing ---------------- */
  const px = (col: string, ax: number, ay: number, w = 1, h = 1) => { ctx.fillStyle = col; ctx.fillRect(Math.round(ax), Math.round(ay), w, h) }
  function circle(r: number, col: string, gap: number, spin = 0, alpha = 1) {
    const n = Math.max(8, Math.floor((Math.PI * 2 * r) / gap))
    ctx.globalAlpha = alpha
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + spin; px(col, CX + Math.cos(a) * r, CY + Math.sin(a) * r) }
    ctx.globalAlpha = 1
  }
  function label(s: string, ax: number, ay: number, col: string, align: CanvasTextAlign = 'left') {
    ctx.font = '8px Silkscreen, monospace'; ctx.textBaseline = 'top'; ctx.textAlign = align
    const w = Math.ceil(ctx.measureText(s).width), left = Math.round(align === 'right' ? ax - w : align === 'center' ? ax - w / 2 : ax)
    ctx.fillStyle = '#020104'; ctx.fillRect(left - 2, Math.round(ay) - 1, w + 3, 10)      // a dark plate, so a ring behind never cuts through the text
    ctx.fillStyle = col; ctx.fillText(s, Math.round(ax), Math.round(ay))
  }

  /** The black hole as drawn before the painted one: a rotating speckle, hot inside, round a black horizon. */
  function drawDisc() {
    const hot = ['#fff4c2', '#ffd13a', '#ff8ad8', '#ff8ad8', '#b06bff', '#b06bff', '#5b2a99', '#3a1a66', '#3a1a66']
    for (let r = HORIZON + 1; r < HORIZON + 10; r++) {
      const n = 26 + r * 2, turn = Math.floor(clock * (34 - r * 2))
      for (let i = 0; i < n; i++) {
        if ((i * 7 + r * 13 + turn) % 11 > 4 + (r - HORIZON) * 0.45) continue
        const a = (i / n) * Math.PI * 2
        px(hot[r - HORIZON - 1], CX + Math.cos(a) * r, CY + Math.sin(a) * r * 0.86)
      }
    }
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(CX, CY, HORIZON, 0, Math.PI * 2); ctx.fill()
    circle(HORIZON, '#b06bff', 1.4, 0, 0.9)
  }
  /** The launch pad as drawn before the painted one, with its running lights. */
  function drawPad() {
    px('#3d3833', PAD_X - 14, PAD_Y, 28, 3); px('#6e655c', PAD_X - 12, PAD_Y - 1, 24, 1); px('#8dff6a', PAD_X - 14, PAD_Y + 3, 2, 6); px('#8dff6a', PAD_X + 12, PAD_Y + 3, 2, 6)
    for (let i = 0; i < 6; i++) px(Math.floor(clock * 4 + i) % 6 === 0 ? '#8dff6a' : '#2c6b1f', PAD_X - 10 + i * 4, PAD_Y + 1, 2, 1)
  }

  function draw() {
    const img = art()
    ctx.imageSmoothingEnabled = false
    if (img.backdrop) ctx.drawImage(img.backdrop, 0, 0, W, H)
    else {
      ctx.fillStyle = '#020104'; ctx.fillRect(0, 0, W, H)
      for (const s of stars) {
        const tw = 0.5 + 0.5 * Math.sin(clock * (0.6 + s.f * 2) + s.f * 40)
        ctx.globalAlpha = 0.25 + 0.6 * tw * s.f
        px(s.f > 0.8 ? '#bff3ff' : '#f1efe6', s.x, s.y, s.big ? 2 : 1, 1)
      }
      ctx.globalAlpha = 1
    }

    // the holding orbit, faint
    circle(PARK, '#2c2c2c', 5, clock * 0.05)

    // the hole's pull, once known: dotted fill out to its edge
    if (result && halo > HORIZON + 1) {
      for (let r = HORIZON + 3; r < halo - 1; r += 3) circle(r, '#b06bff', 4, clock * 0.9 + r, 0.22 + 0.2 * Math.sin(clock * 5 + r))
      circle(halo, result.won ? '#ff8ad8' : '#ff2d2d', 1.2)
      if (phase === 'result' || phase === 'whip' || phase === 'exit' || phase === 'fall') {
        const text = `PULL ${Number.isFinite(result.pull) ? (result.pull >= 100 ? Math.floor(result.pull) : result.pull.toFixed(2)) : 'NONE'}×`
        label(text, CX, Math.max(2, CY - halo - 11), result.won ? '#ff8ad8' : '#ff8a7a', 'center')
      }
    }

    // the rings on offer
    tiers.forEach((m, i) => {
      const r = ringRadius(i), on = m === choice, col = colorOf(i)
      circle(r, col, on ? 1.6 : 6, on ? clock * 0.5 : 0, on ? 1 : 0.5)
    })
    // their names, stepping up and to the left so no two share a line
    tiers.forEach((m, i) => {
      const r = ringRadius(i), on = m === choice
      label(`${m}×`, CX + Math.cos(LABELS) * r - 3, CY + Math.sin(LABELS) * r - 4, on ? colorOf(i) : '#a3a199', 'right')
    })

    // the black hole: the painted one, turning (or still), else the accretion disc drawn here
    if (img.strip) ctx.drawImage(img.strip, (Math.floor(clock * 8) % 8) * 192, 0, 192, 192, CX - 24, CY - 24, 48, 48)
    else if (img.hole) ctx.drawImage(img.hole, CX - 24, CY - 24, 48, 48)
    else drawDisc()

    // the pad
    if (img.pad) ctx.drawImage(img.pad, PAD_X - 16, PAD_Y - 4, 32, 16)
    else drawPad()
    // where the launch will go: dots from the pad up to the holding orbit
    if (phase === 'idle' || phase === 'armed') {
      const ex = CX + Math.cos(ENTRY) * PARK, ey = CY + Math.sin(ENTRY) * PARK
      for (let i = 1; i < 9; i++) { const t = i / 9; if ((i + Math.floor(clock * 6)) % 3) px('#7d7c76', lerp(PAD_X, ex, t), lerp(PAD_Y - 9, ey, t) - Math.sin(t * Math.PI) * 14) }
    }

    // trail, bits, astronaut
    const tcol = HELMETS[skin]?.trail ?? '#f1efe6'
    trail.forEach((p, i) => { ctx.globalAlpha = (i / trail.length) * 0.7; px(tcol, p.x, p.y) })
    ctx.globalAlpha = 1
    for (const b of bits) { ctx.globalAlpha = 1 - b.life / b.max; px(b.color, b.x, b.y) }
    ctx.globalAlpha = 1
    const gone = phase === 'result' || (phase === 'exit' && (x > W + 8 || y < -8)) || (phase === 'fall' && radius < HORIZON - 2)
    if (!gone) {
      const tangent = phase === 'fall' ? stretch : 1
      astronaut(ctx, x, y, Math.abs(Math.sin(angle)) * (tangent - 1) / 2.2 + 1 / Math.sqrt(tangent), Math.abs(Math.cos(angle)) * (tangent - 1) / 2.2 + 1 / Math.sqrt(tangent), look, skin, clock)
    }
    if (flash > 0) { ctx.globalAlpha = flash * 0.5; ctx.fillStyle = result?.won ? colorOf(chosen()) : '#ff2d2d'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1 }
  }

  let raf = 0, last = performance.now()
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)     // first, so one bad frame can never stop the animation for good
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    try { update(dt); draw() } catch (e) { console.error('Slingshot scene:', e) }
  }
  if (opts.cover) {
    // one still frame, mid-flight on the widest ring: the arcade floor's cover
    phase = 'orbit'; clock = 2.4; angle = 4.1; radius = PARK
    x = CX + Math.cos(angle) * radius; y = CY + Math.sin(angle) * radius; look = 1
    for (let i = 12; i > 0; i--) trail.push({ x: CX + Math.cos(angle - i * 0.045) * radius, y: CY + Math.sin(angle - i * 0.045) * radius })
    draw()
    document.fonts?.load('8px Silkscreen').then(draw, () => {})
  } else {
    raf = requestAnimationFrame(frame)
    document.fonts?.load('8px Silkscreen').catch(() => {})
  }

  return {
    setTiers(multipliers) { if (multipliers.length) tiers = [...multipliers].sort((a, b) => a - b); if (!tiers.includes(choice)) choice = tiers[0] },
    setChoice(multiplier) { choice = multiplier },
    setSkin(id) { skin = id },
    arm() { if (phase === 'idle' || phase === 'result') { result = null; halo = 0; trail.length = 0; go('armed') } },
    launch() {
      result = null; halo = 0; near = 0; lastTick = -1; stretch = 1
      if (still) { angle = ENTRY; radius = PARK; go('orbit'); return }
      sfx.start(); go('liftoff')
    },
    progress(p) { near = clamp(p) },
    resolve(r, done) {
      result = r; onDone = done
      if (still) { halo = radiusOf(r.pull); finish(); return }
      if (phase !== 'orbit') { angle = ENTRY; radius = PARK - 12 }
      diveFrom = radius
      sfx.tone(180, 0.5, 'sawtooth', 0.05, 420)
      go('dive')
    },
    show(r) { result = r; halo = radiusOf(r.pull); onDone = null; go('result') },
    reset() { result = null; halo = 0; near = 0; stretch = 1; bits.length = 0; trail.length = 0; onDone = null; go('idle') },
    destroy() { cancelAnimationFrame(raf); onDone = null },
  }
}
