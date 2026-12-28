import { W, R, POCKETS, RAILS, DT, strike, step, type Ball } from './physics'
import { Spheres, type Ctx } from './spheres'
import { speedFor, type Session } from './session'

export const X = 65, Y = 161, S = 1070 / W, BR = R * S
export const tau = 2 * Math.PI, lime = '#95ff76', sky = '#66e9ff', milk = '#fafaf1', gray = '#a5becd'
export function round(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, stroke?: string, width = 1) {
  c.beginPath(); c.roundRect(x, y, w, h, r)
  c.fillStyle = fill; c.fill()
  if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke() }
}
function gradient(c: Ctx, x: number, y: number, dx: number, dy: number, ...colors: string[]) {
  const g = c.createLinearGradient(x, y, x + dx, y + dy)
  colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s))
  return g
}
export function circle(c: Ctx, x: number, y: number, r: number, fill?: string | CanvasGradient, edge?: string, sw = 1) {
  c.beginPath(); c.arc(x, y, r, 0, tau)
  if (fill) { c.fillStyle = fill; c.fill() }
  if (edge) { c.strokeStyle = edge; c.lineWidth = sw; c.stroke() }
}
export function line(c: Ctx, x: number, y: number, b: number, d: number, color: string, w = 1) {
  c.beginPath(); c.moveTo(x, y); c.lineTo(b, d); c.lineWidth = w; c.strokeStyle = color; c.stroke()
}
export function label(c: Ctx, text: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left', max = 1200) {
  c.font = weight + ' ' + size + 'px Saira, "Segoe UI", sans-serif'
  c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color
  c.fillText(text, x, y, max)
}
function rand(seed: number) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 } }
function cloth(c: Ctx) {
  const noise = rand(9252)
  const tile = document.createElement('canvas')
  tile.width = tile.height = 384
  const t = tile.getContext('2d')!
  const image = t.createImageData(384, 384)
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (noise() + noise() - 1) * .57 + 1
    image.data[i] = 10 * n; image.data[i + 1] = 74 * n; image.data[i + 2] = 102 * n; image.data[i + 3] = 255
  }
  t.putImageData(image, 0, 0)
  c.save(); c.translate(X, Y)
  c.beginPath(); c.rect(-18, -18, 1106, 571); c.clip()
  c.save(); c.scale(.85, .85)
  c.fillStyle = c.createPattern(tile, 'repeat')!; c.fillRect(-30, -30, 1400, 760); c.restore()
  c.save(); c.scale(1, .58)
  const g = c.createRadialGradient(485, 421, 25, 535, 450, 662)
  g.addColorStop(0, '#2794b894'); g.addColorStop(.63, '#0751727d'); g.addColorStop(.86, '#01182885'); g.addColorStop(1, '#000811c2')
  c.fillStyle = g; c.fillRect(-25, -40, 1120, 1080); c.restore()
  // Faint star chart woven into the cloth, separate from the shot guides.
  c.save(); c.globalAlpha = .21
  for (let i = 0; i < 620; i++) {
    const x = noise() * 1070, y = noise() * 535, r = noise() ** 4 * 1.2 + .3
    circle(c, x, y, r, '#d0f5ff')
    if (r > 1.42) {
      line(c, x - r * 3, y, x + r * 3, y, '#c9f5ff', .75)
      line(c, x, y - r * 3, x, y + r * 3, '#c9f5ff', .75)
    }
  }
  for (const x of [-53, 1123]) {
    for (const r of [224, 331, 345, 490]) {
      circle(c, x, 267.5, r, undefined, '#93dfff', .8)
      const a = (x < 0 ? -.45 : Math.PI - .48) + (noise() - .5) * .48
      circle(c, x + Math.cos(a) * r, 267.5 + Math.sin(a) * r, 3, '#ccf5ff')
    }
  }
  // Very low-contrast navigation marks leave the active lime ring unambiguous.
  c.globalAlpha = .33
  for (const points of [
    [[50, 212], [103, 250], [126, 306], [168, 283], [183, 203], [103, 250]],
    [[870, 315], [938, 286], [953, 246], [992, 218], [985, 173], [926, 196], [953, 246]],
  ]) {
    points.forEach(([x, y], i) => {
      if (i) line(c, points[i - 1][0], points[i - 1][1], x, y, '#80cce699', 1.25)
      const star = c.createRadialGradient(x, y, .1, x, y, 10)
      star.addColorStop(0, '#b1f5ff'); star.addColorStop(.3, '#55c8f877'); star.addColorStop(1, '#31bdff00')
      circle(c, x, y, 10, star); circle(c, x, y, i % 2 ? 1.8 : 1.2, '#d1f7ff')
    })
  }
  c.restore()
  for (const sy of [0, 535]) {
    const h = sy ? -35 : 35
    c.fillStyle = gradient(c, 0, sy, 0, h, '#000c1acd', '#00091635', '#00152300')
    c.fillRect(0, sy, 1070, h)
  }
  for (const sx of [0, 1070]) {
    const w = sx ? -35 : 35
    c.fillStyle = gradient(c, sx, 0, w, 0, '#000c1ac9', '#000d1830', '#00152300')
    c.fillRect(sx, 0, w, 535)
  }
  c.restore()
}
function cushion(c: Ctx, x: number, y: number, angle: number, l: number, from: number, to: number) {
  c.save(); c.translate(x, y); c.rotate(angle)
  const d = 22
  c.beginPath(); c.moveTo(0, 0); c.lineTo(from, -d); c.lineTo(l - to, -d); c.lineTo(l, 0); c.closePath()
  c.fillStyle = gradient(c, 0, -d, 0, d, '#020e1b', '#114962', '#18617a', '#10506a', '#092d43')
  c.fill(); c.lineJoin = 'round'; c.strokeStyle = '#030b15'; c.lineWidth = 1.8; c.stroke()
  line(c, 0, -1, l, -1, '#4cb5ce8c', 1.25)
  c.shadowColor = '#0acbff'; c.shadowBlur = 7
  line(c, from, -d, l - to, -d, '#08afe4', 2.3)
  line(c, from, -d, l - to, -d, '#affcff', .8)
  c.restore()
}
function bed(c: Ctx) {
  round(c, 11, 109, 1178, 645, 48, '#01050a', '#264051', 1)
  const metal = gradient(c, 22, 103, 1180, 650, '#fed7ac', '#506378', '#0e1c2b', '#8bb7c9', '#23384b', '#0b121b', '#688fa3')
  round(c, 14, 110, 1172, 636, 46, metal)
  round(c, 17, 113, 1166, 629, 43, gradient(c, 0, 110, 0, 628, '#293c4c', '#101e2d', '#101823', '#314153', '#0e1928', '#04090f'), '#050b15', 2)
  round(c, 21, 117, 1158, 621, 40, gradient(c, 0, 0, 1160, 660, '#594839', '#12222e', '#08131e', '#122131', '#0e1c27', '#273945'), '#47607a', 1)
  round(c, 38, 134, 1124, 589, 25, '#020713', '#0b2f3d', 1.4)
  const noise = rand(7)
  for (let j = 0; j < 64; j++) {
    const y = 118 + noise() * 17
    line(c, 76, y, 1124, y, '#c1deff11', .5)
    line(c, 76, 855 - y, 1124, 855 - y, '#a3bed111', .5)
  }
  cloth(c)
  for (const [i, p] of POCKETS.entries()) {
    const x = X + p.x * S, y = Y + p.y * S
    const middle = i % 3 === 1
    const dx = middle ? 0 : i % 3 === 0 ? -3 : 3
    const dy = middle ? 0 : i < 3 ? -3 : 3
    const r = middle ? 26 : 31
    circle(c, x + dx, y + dy, r + 6, gradient(c, x - r, y - r, 2 * r, 2 * r, '#809bae', '#111927', '#455364', '#080d18', '#78929e'), '#081019', 1.5)
    circle(c, x + dx, y + dy, r + 3, '#02050b', '#050a10')
    circle(c, x + dx, y + dy, r, gradient(c, x, y - r, 0, 2 * r, '#142638', '#020508', '#000103', '#000', '#0b1926'), '#233449', 1)
    circle(c, x + dx, y + dy + 2, r * .78, '#010306')
  }
  for (const [i, r] of RAILS.slice(0, 6).entries()) {
    const flip = i === 2 || i === 3 || i === 4
    const { ax, ay, bx, by } = r
    const angle = Math.atan2(by - ay, bx - ax) + (flip ? Math.PI : 0)
    const left = i === 0 || i === 3 || i >= 4
    const right = i === 1 || i === 2 || i >= 4
    cushion(c, X + (flip ? bx : ax) * S, Y + (flip ? by : ay) * S, angle, Math.hypot(bx - ax, by - ay) * S, left ? -28 : -5.5, right ? -28 : -5.5)
  }
  function sight(x: number, y: number) {
    c.save(); c.translate(x, y); c.rotate(Math.PI / 4)
    round(c, -3.6, -3.6, 7.2, 7.2, .7, gradient(c, 0, -4, 0, 8, '#fffdec', '#aac9d4', '#71879a'), '#03070c', .9); c.restore()
  }
  for (let i = 1; i < 8; i++)if (i !== 4) for (const y of [126, 730]) sight(X + 1070 * i / 8, y)
  for (let i = 1; i < 4; i++)for (const x of [30, 1170]) sight(x, Y + 535 * i / 4)
}
function guides(s: Session) {
  const balls = s.frame.balls.map(b => ({ ...b }))
  const q = balls[0], { angle, top, side, power } = s.shot
  const pts = [{ x: q.x, y: q.y }]
  strike(q, angle, speedFor(power, s.breaking), side, top)
  let contact = false, rails = 0, other = -1, clustered = false
  let length = 0, after = 0
  // Same solver, same shot. Only the first portion is visible to the player.
  for (let i = 0; i < 460; i++) {
    const cur = contact ? balls.find(b => b.id === other)! : q
    const x = cur.x, y = cur.y
    const moving = step(balls, e => {
      if (e.kind === 'ball' && contact) clustered = true
      if (e.kind === 'ball' && !contact && (e.id === 0 || e.other === 0)) {
        contact = true; other = e.id === 0 ? e.other : e.id
        const target = balls.find(b => b.id === other)!
        const d = Math.hypot(q.x - target.x, q.y - target.y)
        pts.push({ x: target.x + (q.x - target.x) * 2 * R / d, y: target.y + (q.y - target.y) * 2 * R / d })
      }
      if (e.kind === 'rail' && e.id === 0) rails++
    })
    const d = Math.hypot(cur.x - x, cur.y - y)
    if (cur === q) length += d; else after += d
    if (!contact && i % 4 === 0) pts.push({ x: q.x, y: q.y })
    if (!moving || clustered || cur.pocket >= 0 || after > .245 || length > 1.72 || rails > 0 && !contact) break
  }
  let outgoing: Ball | undefined
  if (contact && !clustered) outgoing = balls.find(b => b.id === other)
  return { pts, contact, outgoing, other }
}
function aiming(c: Ctx, s: Session, path: ReturnType<typeof guides>) {
  const { pts, contact, outgoing } = path
  const last = pts[pts.length - 1]
  c.save(); c.lineWidth = 2.1; c.strokeStyle = '#ecfffee0'; c.setLineDash([6, 7])
  c.beginPath()
  for (const p of pts) c.lineTo(X + p.x * S, Y + p.y * S)
  c.stroke(); c.setLineDash([])
  const xx = X + last.x * S, yy = Y + last.y * S
  if (contact) {
    circle(c, xx, yy, BR, '#cefaff20', '#faffffac', 1.65)
    const orig = s.frame.balls.find(b => b.id === outgoing?.id)
    if (orig && outgoing) line(c, X + orig.x * S, Y + orig.y * S, X + outgoing.x * S, Y + outgoing.y * S, '#fff8c9ca', 2.1)
  }
  c.restore()
  stick(c, s.cue, s.shot.angle, 16 + s.shot.power * .31, 1)
}

function stick(c: Ctx, cue: Ball, angle: number, offset: number, opacity: number) {
  c.save()
  c.globalAlpha = opacity
  c.translate(X + cue.x * S, Y + cue.y * S); c.rotate(angle + Math.PI)
  c.translate(offset, 0)
  c.shadowColor = '#000a'; c.shadowBlur = 6; c.shadowOffsetY = 3
  c.beginPath(); c.moveTo(0, -2.6); c.lineTo(424, -6); c.lineTo(424, 6); c.lineTo(0, 2.6); c.closePath()
  c.fillStyle = gradient(c, 0, -5, 0, 10, '#9f733b', '#fff7d2', '#cc9c5d', '#553722'); c.fill()
  c.shadowBlur = 0; c.shadowOffsetY = 0
  round(c, 0, -2.9, 4, 5.8, 1, '#80dfee'); round(c, 4, -2.9, 10, 5.8, .5, '#fffdf0')
  round(c, 140, -4.4, 284, 8.8, 1, gradient(c, 0, -5, 0, 10, '#303d5c', '#101728', '#090d13'))
  for (const x of [140, 148, 150, 176, 297, 335]) round(c, x, -4.8, 2, 9.6, 0, x < 149 ? sky : '#d7b178')
  c.restore()
}

export class Table {
  get target() { return this.preview?.other ?? -1 }
  private cached?: HTMLCanvasElement
  private spheres = new Spheres()
  private preview?: ReturnType<typeof guides>
  private stamp = ''
  private frame?: object
  draw(c: Ctx, s: Session) {
    const scale = Math.max(1, Math.min(3.2, Math.hypot(c.getTransform().a, c.getTransform().b)))
    const width = Math.ceil(1200 * scale)
    if (this.cached?.width !== width) {
      const plate = document.createElement('canvas'); plate.width = width; plate.height = Math.ceil(660 * scale)
      const b = plate.getContext('2d')!; b.scale(scale, scale); b.translate(0, -100); bed(b)
      this.cached = plate
    }
    c.drawImage(this.cached, 0, 100, 1200, 660)
    c.save(); c.beginPath(); c.rect(0, 104, 1200, 650); c.clip()
    if (!s.practice) {
      const { zone, pocket } = s.card, p = POCKETS[pocket]
      const px = X + p.x * S, py = Y + p.y * S
      c.save(); c.shadowColor = lime; c.shadowBlur = 9
      circle(c, px, py, pocket % 3 === 1 ? 26 : 30, '#88ff771c', lime, 3)
      c.restore()
      if (zone) {
        const x = X + zone.x * S, y = Y + zone.y * S, r = zone.r * S
        circle(c, x, y, r, '#8dff6a20', lime, 2.1)
        circle(c, x, y, r * .77, undefined, '#aeff8e66', 1.3)
        for (const i of [-1, 1]) {
          line(c, x + i * (r - 3), y, x + i * (r + 6), y, lime, 2)
          line(c, x, y + i * (r - 3), x, y + i * (r + 6), lime, 2)
        }
      }
    }
    if (s.phase === 'aim' || s.lining) {
      const key = Object.values(s.shot).join('|')
      if (this.frame !== s.frame || key !== this.stamp) {
        this.preview = guides(s); this.stamp = key; this.frame = s.frame
      }
      aiming(c, s, this.preview!)
    } else {
      this.frame = undefined
      if (s.replaying || s.phase === 'result' && !s.practice && !s.cleared) {
        c.save(); c.setLineDash([4, 6]); c.strokeStyle = '#c3ecff9c'; c.lineWidth = 2
        c.beginPath(); for (const p of s.trail) c.lineTo(X + p.x * S, Y + p.y * S)
        c.stroke(); c.restore()
      }
      if (s.phase === 'rolling' && s.last && s.ticks * DT < .23) {
        const t = s.ticks * DT / .23
        stick(c, s.last.frame.balls[0], s.last.shot.angle, 12 - 19 * Math.sin(t * Math.PI) + 50 * t * t, 1 - t * t)
      }
    }
    const { balls, rotations } = s.frame
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i]
      if (b.pocket >= 0) continue
      const x = X + b.x * S, y = Y + b.y * S
      const g = c.createRadialGradient(x, y + 5, BR * .35, x, y + 5, BR * 1.55)
      g.addColorStop(0, '#000e'); g.addColorStop(.5, '#0009'); g.addColorStop(1, '#0000')
      circle(c, x, y + 5, BR * 1.55, g)
    }
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i]
      let x = X + b.x * S, y = Y + b.y * S, r = BR
      if (b.pocket >= 0) {
        const t = s.drops.get(b.id)
        if (t === undefined) continue
        const k = (s.ticks - t) * DT / .22
        if (k >= 1) continue
        const p = POCKETS[b.pocket]; x += (p.x - b.x) * S * k; y += (p.y - b.y) * S * k
        r *= 1 - k * k; c.globalAlpha = 1 - k * k
      }
      this.spheres.draw(c, b.id, rotations[i], x, y, r)
      circle(c, x, y, r, undefined, '#02060d88', .8)
      circle(c, x - r * .36, y - r * .46, r * .13, '#ffffff99')
      c.globalAlpha = 1
    }
    c.restore()
  }
}
