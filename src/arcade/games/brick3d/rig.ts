import { BufferAttribute, BufferGeometry, Mesh, type MeshPhysicalMaterial, type MeshStandardMaterial, PlaneGeometry } from 'three'
import { ADVERT_COLOURS, advertFits, easePower } from '../../billboards'
import { createAdvertFace } from '../../gfx/billboard'
import { BRAND } from '../../gfx/brand'
import { assemble, type Dress, dress, type StuffName } from '../../gfx/materials'
import { bar } from '../moonshot3d/helpers'
import { createTubes, seenX, seenY, SIGN } from './tubes'
import { type CreatePart, FLOOR, PANEL, subject, WALLS, WELL } from './contract'

/* ============================================================
   THE ASSEMBLY RIG: everything that stands round the well. Two steel
   rails with a guide light on each inner edge and five arrow lamps at
   the top, a lintel over the well, an arm to each side that carries the
   racks (the held piece, the next three, the lines board), the field
   monitor at the right foot, and the matt black wall behind the bricks.
   Each stands exactly where the classic cabinet has its boxes, so the
   2D words lie on a dark board. Nothing here shows inside the well.

   Shapes are given as they lie on the screen: x across, y DOWN in
   classic pixels, and z towards the eye (0 is the bricks' front face).
   ============================================================ */

type Flat = readonly (readonly [number, number])[]
/** A flat outline (screen pixels) pushed from z `front` back to `back`: its face and its sides; the far side only when `closed` (what throws a shadow
    needs it). `bevel`: the face's edges are cut back by so much, which is what catches the sun along a steel edge. */
function prism(outline: Flat, front: number, back: number, closed = false, faceOnly = false, bevel = 0): BufferGeometry {
  let p = outline.map(([x, y]) => [x, FLOOR - y] as const)
  if (p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y }, 0) < 0) p = [...p].reverse()
  const n = p.length, out = p.map(([ax, ay], i) => { const [bx, by] = p[(i + 1) % n], l = Math.hypot(bx - ax, by - ay) || 1; return [(by - ay) / l, (ax - bx) / l] as const })      // each side's way out
  const q = bevel ? p.map(([x, y], i) => { const a = out[(i + n - 1) % n], b = out[i], k = bevel / Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]); return [x - (a[0] + b[0]) * k, y - (a[1] + b[1]) * k] as const }) : p
  const pos: number[] = [], nor: number[] = [], put = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => { pos.push(x, y, z); nor.push(nx, ny, nz) }, edge = front - bevel
  for (let i = 1; i < n - 1; i++) {
    put(q[0][0], q[0][1], front, 0, 0, 1); put(q[i][0], q[i][1], front, 0, 0, 1); put(q[i + 1][0], q[i + 1][1], front, 0, 0, 1)
    if (closed) { put(p[0][0], p[0][1], back, 0, 0, -1); put(p[i + 1][0], p[i + 1][1], back, 0, 0, -1); put(p[i][0], p[i][1], back, 0, 0, -1) }
  }
  if (!faceOnly) p.forEach(([ax, ay], i) => {
    const j = (i + 1) % n, [bx, by] = p[j], [nx, ny] = out[i], h = Math.SQRT1_2
    if (bevel) {
      put(q[i][0], q[i][1], front, nx * h, ny * h, h); put(ax, ay, edge, nx * h, ny * h, h); put(bx, by, edge, nx * h, ny * h, h)
      put(q[i][0], q[i][1], front, nx * h, ny * h, h); put(bx, by, edge, nx * h, ny * h, h); put(q[j][0], q[j][1], front, nx * h, ny * h, h)
    }
    put(ax, ay, edge, nx, ny, 0); put(ax, ay, back, nx, ny, 0); put(bx, by, back, nx, ny, 0)
    put(ax, ay, edge, nx, ny, 0); put(bx, by, back, nx, ny, 0); put(bx, by, edge, nx, ny, 0)
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  return g
}
const rect = (x0: number, y0: number, x1: number, y1: number): Flat => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
/** A straight bar `wide` across, from one point to another. */
const strut = (ax: number, ay: number, bx: number, by: number, wide: number): Flat => {
  const l = Math.hypot(bx - ax, by - ay) || 1, nx = ((by - ay) / l) * wide / 2, ny = ((ax - bx) / l) * wide / 2
  return [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]
}

/* What things are made of. Near-black paint, as the site's own cabinets have: the colour is in the tubes (tubes.ts) and the lamps. */
/* Wear reaches in from every sharp edge, up to about a unit at 1: on bars a unit wide it must stay low, or no paint is left. */
const RAIL: Dress = { color: '#16181c', wear: 0.2, dust: 0.14, size: 11 }, FRAME: Dress = { color: '#1a1b22', wear: 0.3, dust: 0.12 }, TRUSS: Dress = { color: '#3a3548', wear: 0.25, dust: 0.16 }
const CASE: Dress = { color: '#1b1a24', rough: 0.6, wear: 0.3, dust: 0.14, size: 16 }
/* The lamps are COZMC's phosphor green (the brand guide's own number); the danger arrows keep the colour and the shape they always had. */
const GREEN_LAMP = BRAND.phosphor, ARROW = '#ff5a1f'

/* The sign (billboards.ts). The cabinet has one place where nothing of the game is ever drawn and something can be read: the gap between the hold rack
   and the lines board (rows 45 to 54), between the two rods the board hangs on. A plate hangs there, four and a half times as wide as high, always:
   it covers no rack, no word, no number, not the well, the monitor or a danger lamp. Classic pixels: its middle, how wide, and how far in front of the rods. */
const ADVERT = { x: 29, y: 49.4, w: 34.2, z: -4.4 } as const
/** Shown only where the plate is at least this many CSS px wide: narrower, its two lines cannot be read. */
const ADVERT_LEAST = 95
/** Its light in play (of the face's own), in danger and after the top-out (the red lamps must be the brightest thing on the rig), and with reduced motion (one light throughout). */
const ADVERT_OWN = 0.8, ADVERT_DANGER = 0.22, ADVERT_STEADY = 0.4
/** The guide light beside the well when all is calm: under the glow pass, so that nothing of it spills over the outer columns. */
const STRIP = 0.6

export const createRig: CreatePart = ({ scene, mats, tier, rules, again }) => {
  const hi = tier.layered, lo = !tier.shadows
  const junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  /** `solid` throws the shadow and is closed all round; `fine` is detail that does not; `lit` are the arrow lamps when on. */
  const solid: BufferGeometry[] = [], fine: BufferGeometry[] = [], lit: BufferGeometry[] = []
  const S = (o: Flat, z1: number, z0: number, stuff: StuffName, d: Dress = {}, bevel = 0.16) => solid.push(dress(prism(o, z1, z0, !lo, false, lo ? 0 : Math.min(bevel, (z1 - z0) / 2)), stuff, d))
  const F = (o: Flat, z1: number, z0: number, stuff: StuffName, d: Dress = {}, faceOnly = false) => fine.push(dress(prism(o, z1, z0, false, faceOnly), stuff, d))
  const bolt = (x: number, y: number, z: number, r = 0.34) => { if (!lo) F(rect(x - r, y - r, x + r, y + r), z + 0.14, z, 'steel', { wear: 0.6 }, !hi) }
  /** Matt black boards, all one shape with the wall behind the bricks: x, y, x1, y1 on screen, z, the size of a panel on it, 1 for the wall's studs. */
  const dark: number[][] = [], black = (x0: number, y0: number, x1: number, y1: number, z: number, panel: number, studs = 0) => dark.push([x0, y0, x1, y1, z, panel, studs])
  const lamp = (o: Flat, z: number, color: string, glow: number) => F(o, z + 0.12, z, 'lamp', { color, glow }, true)

  /* ---- the two rails: a channel of web and flanges, joint plates, a zigzag of bracing, and the arrows' lamp box at the top ---- */
  const TOP = -4, LEFT = WALLS.left + 1, RIGHT = WALLS.right                 // inner edges: 60 and 132
  for (const left of [true, false]) {
    const m = (x: number) => left ? x : 192 - x, R = (x0: number, y0: number, x1: number, y1: number) => rect(m(x0), y0, m(x1), y1)
    S(R(54, TOP, 60, FLOOR), -6, -9, 'paint', { color: '#1d1f22', rough: 0.8, dust: 0.1, wear: 0.15 }, 0)                                   // web
    S(R(54, TOP, 55.1, FLOOR), 1, -6, 'paint', RAIL); S(R(58.7, TOP, 60, FLOOR), 1, -6, 'paint', RAIL)        // flanges
    S(R(55.1, 0.5, 58.7, 38.5), 0.4, -6, 'gunmetal', { color: '#26282c', dust: 0.1, wear: 0.3 })             // the lamp box
    for (let r = 0; r < WALLS.arrowRows; r++) {                                                   // an arrow beside each of the top five rows, pointing at the well
      const y = WELL.y + r * 7, tri: Flat = [[m(55.45), y + 0.55], [m(58.45), y + 3.5], [m(55.45), y + 6.45]]
      F(tri, 0.52, 0.4, 'paint', { color: '#2a130a', rough: 0.3, wear: 0, dust: 0.1 }, true); lit.push(dress(prism(tri, 0.6, 0.52, false, true), 'lamp', { color: ARROW, glow: 1.4 }))
    }
    const joints = [41, 66, 91, 116]
    for (const y of joints) {
      S(R(54, y, 58.9, y + 2.6), 1.35, -6, 'titanium', { wear: 0.3, dust: 0.2 }); bolt(m(54.9), y + 1.3, 1.35); bolt(m(57.9), y + 1.3, 1.35)
    }
    let flip = false
    for (let i = 0; i < joints.length; i++) {                                                     // bracing, two diagonals to a bay
      const a = joints[i] + 2.6, b = (joints[i + 1] ?? 139.2), mid = (a + b) / 2
      for (const [y0, y1] of [[a, mid], [mid, b]]) { F(strut(m(flip ? 58.4 : 55.4), y0 + 0.3, m(flip ? 55.4 : 58.4), y1 - 0.3, 0.75), -4.2, -6, 'steel', { color: '#8d9094', dust: 0.15, wear: 0.2 }); flip = !flip }
    }
    S(R(left ? 51.6 : 53.4, 139.2, 60, FLOOR), 1, -9, 'gunmetal', { wear: 0.5, dust: 0.5 })       // the shoe it stands in
    bolt(m(55), 140.6, 1, 0.42); bolt(m(57.6), 140.6, 1, 0.42)
    if (!lo) {                                                                                    // power, clipped down the channel
      const x = m(56.9), pts = [-2, 12, 30, 41.5, 54, 66.5, 79, 91.5, 104, 116.5, 128, 138].map((y, i) => [x + (i % 2 ? 0.35 : -0.25) * (left ? 1 : -1), FLOOR - y, i % 3 === 0 ? -5.2 : -4.6] as const)
      fine.push(dress(bar(pts, 0.3, hi ? 30 : 14, hi ? 5 : 3), 'rubber', { color: '#17181a', dust: 0.4 }))
      for (const y of hi ? [22, 54, 79, 104, 128] : [54, 104]) F(R(56.4, y - 0.45, 57.5, y + 0.45), -4.15, -6, 'steel', { dust: 0.2 })
    }
  }
  // the left rail's stabiliser: a strut down to a pad in the soil. (On the right the monitor stands there.)
  S(strut(54.6, 121, 47.6, 140.6, 1.25), -2.6, -4.4, 'paint', RAIL); S(rect(44.4, 140.7, 51, FLOOR), -0.6, -6.6, 'titanium', { wear: 0.4, dust: 0.6 })
  S(rect(53.2, 119.4, 55, 122.6), -2.2, -4.8, 'gunmetal'); bolt(54.1, 121, -2.2, 0.4); bolt(47.7, 141.3, -0.6, 0.3)
  // the two posts of the COZMC sign (site.ts), which stands behind the builder
  for (const at of [SIGN.left + 5, SIGN.right - 5]) { const x = seenX(at, SIGN.depth); S(rect(x - 0.7, FLOOR - seenY(SIGN.bottom, SIGN.depth) - 0.5, x + 0.7, FLOOR), SIGN.depth - 0.4, SIGN.depth - 1.6, 'gunmetal', FRAME) }
  // the lintel over the well, and the sill plate that lies in the dust in front of it
  S(rect(LEFT, TOP, RIGHT, 1.4), 1, -9, 'paint', RAIL)
  for (const x of hi ? [66, 78, 90, 102, 114, 126] : [66, 96, 126]) bolt(x, 0.2, 1, 0.36)
  {
    const g = new PlaneGeometry(88, 7.5).rotateX(-Math.PI / 2).translate(96, 0.05, 4.9)
    fine.push(dress(g, 'titanium', { color: '#7b7d80', wear: 0.5, dust: 0.85, size: 12 }))
  }

  /* ---- an arm to each side: a light truss, with a dark name plate where the 2D words HOLD and NEXT are written ---- */
  const arm = (x0: number, x1: number, plate: readonly [number, number], bays: readonly number[]) => {
    S(rect(x0, 0.5, x1, 2.3), -2, -5, 'titanium', TRUSS); S(rect(x0, 11.7, x1, 13.5), -2, -5, 'titanium', TRUSS)
    for (let i = 0; i < bays.length; i++) {
      const x = bays[i]
      S(rect(x - 0.55, 2.3, x + 0.55, 11.7), -2.2, -4.8, 'titanium', TRUSS)
      if (i) { const a = bays[i - 1] + 0.55, b = x - 0.55; F(strut(a, 2.5, b, 11.5, 0.7), -2.9, -4.1, 'steel', { color: '#96989b' }); if (!lo) F(strut(a, 11.5, b, 2.5, 0.7), -3.3, -4.5, 'steel', { color: '#96989b' }) }
      bolt(x, 1.4, -2); bolt(x, 12.6, -2)
    }
    S(rect(plate[0], 2.5, plate[1], 12.6), -1.4, -2.2, 'gunmetal', FRAME); black(plate[0] + 0.5, 3, plate[1] - 0.5, 12.1, -1.36, 40)
    for (const x of [plate[0] + 1.2, plate[1] - 1.2]) for (const y of [3.7, 11.4]) bolt(x, y, -1.36, 0.24)
  }
  arm(-2, 54, [4.6, 36.6], [37.4, 45.6, 53.4]); arm(138, 194, [138.6, 168.4], [169.2, 177.4, 185.6, 193])

  /* ---- a rack: a dark matt board deep in a steel tray, lit green at its inner corners as the classic screens are ---- */
  const rack = (p: { x: number; y: number; w: number; h: number }, front: number, rim: number, lamps: boolean) => {
    const x0 = p.x - rim, y0 = p.y - rim, x1 = p.x + p.w + rim, y1 = p.y + p.h + rim, back = -7.5
    S(rect(x0, y0, x1, y1), back - 0.05, back - 1, 'gunmetal', FRAME); black(p.x - 0.5, p.y - 0.5, p.x + p.w + 0.5, p.y + p.h + 0.5, back, 15)
    S(rect(x0, y0, x1, p.y), front, back, 'gunmetal', FRAME); S(rect(x0, p.y + p.h, x1, y1), front, back, 'gunmetal', { ...FRAME, dust: 0.3 })
    S(rect(x0, p.y, p.x, p.y + p.h), front, back, 'gunmetal', FRAME); S(rect(p.x + p.w, p.y, x1, p.y + p.h), front, back, 'gunmetal', FRAME)
    if (lamps) for (const [cx, sx] of [[p.x + 0.25, 1], [p.x + p.w - 0.25, -1]]) for (const [cy, sy] of [[p.y + 0.25, 1], [p.y + p.h - 0.25, -1]]) {
      lamp(rect(cx, cy, cx + sx * 3.6, cy + sy * 0.7), back, GREEN_LAMP, 0.55); lamp(rect(cx, cy + sy * 0.7, cx + sx * 0.7, cy + sy * 3.6), back, GREEN_LAMP, 0.55)
    }
    for (const [bx, by] of [[x0 + rim / 2, y0 + rim / 2], [x1 - rim / 2, y0 + rim / 2], [x0 + rim / 2, y1 - rim / 2], [x1 - rim / 2, y1 - rim / 2]]) bolt(bx, by, front, Math.min(0.3, rim * 0.32))
  }
  const hanger = (x: number, y0: number, y1: number, z: number) => { S(rect(x - 1.5, y0, x + 1.5, y1), z + 0.35, z, 'titanium', { wear: 0.3 }); bolt(x, y0 + 0.9, z + 0.35, 0.3); bolt(x, y1 - 0.9, z + 0.35, 0.3) }
  rack(PANEL.hold, 0.5, 1, true); hanger(13, 11.9, 15, 0.5); hanger(46, 11.9, 15, 0.5)
  rack(PANEL.next, 0.5, 1, true); hanger(148, 11.9, 15, 0.5); hanger(178, 11.9, 15, 0.5)
  for (const y of [43.4, 68.8]) F(rect(PANEL.next.x, y - 0.4, PANEL.next.x + PANEL.next.w, y + 0.4), -4.5, -7.5, 'gunmetal', FRAME)      // the next rack's three bays
  rack(PANEL.lines, -5.6, 1, false)
  for (const x of [10.5, 47.5]) { S(rect(x - 0.3, 45, x + 0.3, 54), -6, -6.6, 'steel', { color: '#8f9296' }); F(rect(x - 0.8, 53.2, x + 0.8, 54.6), -5.4, -6.6, 'titanium') }      // it hangs under the hold rack on two rods

  /* ---- the field monitor at the right foot: a ruggedised case round dark glass, exactly where the 2D callouts are drawn ---- */
  const v = PANEL.message, mx0 = 138, mx1 = 188, my0 = 107, my1 = FLOOR
  S(rect(mx0, my0, mx1, v.y), 1, -6, 'panel', CASE); S(rect(mx0, v.y + v.h, mx1, my1), 1, -6, 'panel', { ...CASE, dust: 0.4 })
  S(rect(mx0, v.y, v.x, v.y + v.h), 1, -6, 'panel', CASE); S(rect(v.x + v.w, v.y, mx1, v.y + v.h), 1, -6, 'panel', CASE)
  for (const [x, y] of [[mx0, my0], [mx1 - 2.2, my0], [mx0, my1 - 2.2], [mx1 - 2.2, my1 - 2.2]]) F(rect(x, y, x + 2.2, y + 2.2), 1.3, -5, 'rubber', { color: '#1b1c1e', dust: 0.5 })      // corner guards
  S(rect(153, 104.9, 173, 105.8), -1.4, -2.6, 'steel', { color: '#8c8f93' }); S(rect(153, 105.8, 154, 107), -1.4, -2.6, 'steel', { color: '#8c8f93' }); S(rect(172, 105.8, 173, 107), -1.4, -2.6, 'steel', { color: '#8c8f93' })      // carrying handle
  lamp(rect(141.2, 107.6, 143, 108.4), 1, GREEN_LAMP, 1.6); lamp(rect(144, 107.75, 152, 108.25), 1, '#1f7a5c', 0.5)
  if (!lo) {
    for (let i = 0; i < (hi ? 5 : 3); i++) F(rect(176 + i * 1.5, 107.5, 176.8 + i * 1.5, 108.5), 1.0, 0.8, 'paint', { color: '#0d0e0f', wear: 0, rough: 0.7 }, true)      // vent slots
    fine.push(dress(bar([[141, 0.5, -5], [139.6, 1.2, -1.5], [137, 0.35, 2.6], [131, 0.3, 4.4], [118, 0.32, 5.3]], 0.28, hi ? 16 : 8, hi ? 5 : 3), 'rubber', { color: '#161718', dust: 0.6 }))      // its lead, out across the sill
  }

  if (!lo) {                                                                                      // leads that hang between the racks: from the next rack down to the monitor, from the hold rack to the lines board
    const lead = (pts: readonly (readonly [number, number, number])[], r: number) => fine.push(dress(bar(pts.map(([x, y, z]) => [x, FLOOR - y, z] as const), r, hi ? 18 : 9, hi ? 5 : 3), 'rubber', { color: '#141516', dust: 0.25 }))
    lead([[150, 98.6, -3], [149.2, 101.5, -2.4], [150.5, 104.6, -2], [154.5, 105.9, -2.2], [158, 107.2, -2.6]], 0.3)
    lead([[181, 98.6, -3], [182.4, 102.4, -2.5], [181.6, 105.2, -2.4], [180.6, 107.3, -2.8]], 0.24)
    lead([[41, 44.6, -5], [41.6, 48, -4.6], [43.2, 51.6, -4.8], [44, 54.4, -5.4]], 0.24)
  }

  /* ---- into the scene ---- */
  const real = mats.real()
  const body = subject(new Mesh(keep(assemble(solid, { low: 7, floor: 0 })), real)), detail = subject(new Mesh(keep(assemble(fine, { low: 5, floor: 0 })), real), false)
  const arrows = subject(new Mesh(keep(assemble(lit, { shade: 0 })), real), false), perRow = arrows.geometry.attributes.position.count / WALLS.arrowRows / 2
  // the arrows are laid row by row, left rail first: put each row's two side by side, so that the lit ones are the first so many
  {
    const g = arrows.geometry, half = perRow * WALLS.arrowRows
    for (const key of Object.keys(g.attributes)) {
      const a = g.attributes[key], n = a.itemSize, from = a.array as Float32Array, to = new Float32Array(from.length)
      for (let r = 0; r < WALLS.arrowRows; r++) { to.set(from.subarray(r * perRow * n, (r + 1) * perRow * n), r * 2 * perRow * n); to.set(from.subarray((half + r * perRow) * n, (half + (r + 1) * perRow) * n), (r * 2 + 1) * perRow * n) }
      from.set(to)
    }
  }
  arrows.visible = false
  scene.add(body, detail, arrows)

  /* the wall behind the bricks and every board behind the 2D words: matt black that mirrors nothing. A faint seam round every panel; on the
     wall a panel is a cell, with a dim stud at its middle (the classic's dot grid) */
  black(59, TOP, 133, FLOOR, -7.5, 7, 1)
  const darkG = keep(new BufferGeometry())
  {
    const pos: number[] = [], nor: number[] = [], cell: number[] = []
    for (const [x0, y0, x1, y1, z, panel, studs] of dark) {
      const ox = studs ? WELL.x : x0, oy = studs ? FLOOR : y0
      for (const [x, y] of [[x0, y1], [x1, y1], [x1, y0], [x0, y1], [x1, y0], [x0, y0]]) { pos.push(x, FLOOR - y, z); nor.push(0, 0, 1); cell.push((x - ox) / panel, (oy - y) / panel, studs) }
    }
    darkG.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); darkG.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); darkG.setAttribute('cell', new BufferAttribute(new Float32Array(cell), 3))
  }
  const darkM = keep(mats.surface({ color: '#131514', rough: 0.95, clearcoat: 0 }).clone()) as MeshPhysicalMaterial
  darkM.specularIntensity = 0; darkM.envMapIntensity = 0.3
  darkM.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 cell; varying vec3 vCell;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = cell;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCell;').replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 c = fract(vCell.xy) - 0.5; float w = fwidth(vCell.x), seam = smoothstep(0.5 - 0.035 * (0.4 + 0.6 * vCell.z) - w, 0.5 - 0.035 * (0.4 + 0.6 * vCell.z), max(abs(c.x), abs(c.y))), stud = vCell.z * smoothstep(0.085 + w, 0.085, length(c));
        diffuseColor.rgb *= 1.0 - 0.6 * seam; diffuseColor.rgb += vec3(0.0050, 0.0058, 0.0050) * stud; }`)
  }
  const wall = subject(new Mesh(darkG, darkM)); scene.add(wall)

  /* the guide light on each rail's inner edge: phosphor green, red in danger, and dark below the row the grey stone has reached */
  const dead = { value: -1 }
  const stripM: MeshStandardMaterial = keep(mats.surface({ color: '#0b130a', rough: 0.7, emissive: BRAND.phosphor, glow: 1 }).clone())
  stripM.envMapIntensity = 0.15
  stripM.onBeforeCompile = s => {
    s.uniforms.uDead = dead
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = position.y;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp; uniform float uDead;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= step(uDead, vUp);')
  }
  const stripG = keep(assemble([dress(prism(rect(59.12, 1, 59.88, FLOOR), 1.22, 1), 'lamp'), dress(prism(rect(132.12, 1, 132.88, FLOOR), 1.22, 1), 'lamp')], { shade: 0 }))
  const strips = subject(new Mesh(stripG, stripM), false); scene.add(strips)

  /* the monitor's glass */
  const glassG = keep(new PlaneGeometry(v.w, v.h).translate(v.x + v.w / 2, FLOOR - v.y - v.h / 2, 0.15))
  // darker than the dimmest thing the 2D canvas draws on it (the meter's lines), with only a breath of the plain mirrored in it
  const glassM = keep(mats.surface({ color: '#020303', rough: 0.3, clearcoat: 0 }).clone()) as MeshPhysicalMaterial
  glassM.specularIntensity = 0.3; glassM.envMapIntensity = 0.5
  const glass = subject(new Mesh(glassG, glassM), false); scene.add(glass)

  /* the sign: a plate on a thin dark backing, hung between the lines board's two rods. Built only when the signs are on: with them off, nothing here exists. */
  const advert = createAdvertFace(mats, tier, ADVERT.w, 'plate', again)
  let advertBack: Mesh | null = null
  if (advert) {
    const hw = ADVERT.w / 2 + 0.5, hh = ADVERT.w / 9 + 0.5
    const backG = keep(assemble([dress(prism(rect(ADVERT.x - hw, ADVERT.y - hh, ADVERT.x + hw, ADVERT.y + hh), ADVERT.z - 0.08, ADVERT.z - 0.9), 'paint', { color: ADVERT_COLOURS.panel, rough: 0.85, wear: 0.15, dust: 0.1 })], { shade: 0 }))
    advertBack = subject(new Mesh(backG, real), false); scene.add(advertBack)
    advert.mesh.position.set(ADVERT.x, FLOOR - ADVERT.y, ADVERT.z); advert.setPower(ADVERT_OWN); scene.add(advert.mesh)
  }
  /* the neon: outside the well, every tube (tubes.ts). The plate's two stand at its ends, where the rods are; without a plate they are not made */
  const tubes = keep(createTubes(rules, advert ? { left: ADVERT.x - 18.4, right: ADVERT.x + 18.4, top: 46.6, bottom: 52.2, z: ADVERT.z } : null)); scene.add(tubes.mesh)
  let fitsAdvert = true, advertPower = ADVERT_OWN, advertAt = 0

  const CALM = BRAND.phosphor, RED = BRAND.blood, DULL = '#c22424'
  return {
    resize(canvas) { fitsAdvert = advertFits(canvas.clientWidth, ADVERT.w, ADVERT_LEAST) },
    update(f, w) {
      const s = f.s, over = s.overT > 0
      // the sign: always there, and calm. In danger and after the top-out it gives its light up (in half a second, not at a stroke); with reduced motion it never changes
      if (advert && advertBack) {
        advert.mesh.visible = advertBack.visible = fitsAdvert
        const want = f.calm ? ADVERT_STEADY : f.danger || over ? ADVERT_DANGER : ADVERT_OWN
        advertPower = f.calm || advertAt === 0 || f.samples ? want : easePower(advertPower, want, (f.now - advertAt) * 0.4)
        advertAt = f.now
        advert.setPower(advertPower)
      }
      tubes.update(f, advert && fitsAdvert ? advertPower : 0)
      // the classic's two reds, half a second apart; one steady red with reduced motion
      stripM.emissive.copy(w.tone(f.danger ? (f.calm || Math.sin(f.now / 240) > 0 ? RED : DULL) : CALM)); stripM.emissiveIntensity = f.danger ? 0.97 : STRIP         // red, not red hot: brighter, its glow lies over the well's outer columns and a ghost there fades
      dead.value = over ? FLOOR - (WELL.y + (f.grey - 2) * 7) : -1
      const alive = !f.danger ? 0 : Math.max(0, Math.min(WALLS.arrowRows, f.grey - 2))
      arrows.visible = alive > 0; arrows.geometry.setDrawRange(0, alive * 2 * perRow)
      w.contact(51, 2.5, -4, 5.5); w.contact(135.5, 3, -4, 5); w.contact(163, 9, -2.5, 15)
    },
    showAll() { arrows.visible = true; arrows.geometry.setDrawRange(0, Infinity); if (advert && advertBack) advert.mesh.visible = advertBack.visible = true },
    dispose() { advert?.dispose(); junk.forEach(o => o.dispose()) },
  }
}
