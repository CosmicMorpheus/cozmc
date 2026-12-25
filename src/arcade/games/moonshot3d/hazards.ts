import {
  BufferAttribute, type BufferGeometry, CircleGeometry, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshDepthMaterial, OneFactor, OneMinusSrcAlphaFactor,
  ShaderMaterial, SphereGeometry, Vector3,
} from 'three'
import { type CreatePart, pin, pool, subject, Y } from './contract'
import { bar, block, chance, dome, IRON, join, type Look, morphing, painted, type Point, settle, STEEL, stone, tint, turned } from './helpers'

/* ============================================================
   THE COURSE'S HAZARDS: floating rocks, the satellite, the octo and
   the black hole. Outlines match what the game tests (rock 5,
   satellite 7, octo 5 about a point 6 up; claws, mast and dish may
   reach further), and the black hole's rings are drawn at exactly
   the distances that count.
   ============================================================ */

/* ---------------- rock ---------------- */
function rockModel(i: number, hi: boolean): BufferGeometry {
  // big flats and one deep bite, in the outline too: it has to read as an asteroid when it is 40 pixels wide, never as a small planet
  const bites = Array.from({ length: 5 }, (_, j) => { const a = (j / 5) * 6.283 + chance(i * 9 + j), y = (chance(i * 5 + j + 20) - 0.5) * 1.3, q = Math.sqrt(1 - y * y); return { x: Math.cos(a) * q, y, z: Math.sin(a) * q, r: 0.36 + 0.22 * chance(i + j * 3 + 60) } })
  const hollow = (x: number, y: number, z: number) => { const l = Math.hypot(x, y, z); let k = 0; for (const b of bites) k = Math.max(k, 1 - Math.hypot(x / l - b.x, y / l - b.y, z / l - b.z) / b.r); return k }
  const g = stone(5.55, hi ? 4 : 3, 3 + i * 17, 0.30, 0.42, 4.7, 5.35, (x, y, z) => 1 - 0.24 * Math.min(1, Math.max(0, hollow(x, y, z)) * 2.2)), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  for (let k = 0; k < p.count; k += 3) {                                  // the stone picture is laid on each face from its own side, so it never stretches
    const q = [0, 0, 0]; for (let j = k; j < k + 3; j++) { q[0] += n.getX(j); q[1] += n.getY(j); q[2] += n.getZ(j) }
    const [a, b, c] = q.map(Math.abs)
    for (let j = k; j < k + 3; j++) { const x = p.getX(j), y = p.getY(j), z = p.getZ(j); if (c >= a && c >= b) uv.setXY(j, x / 9, y / 9); else if (a >= b) uv.setXY(j, z / 9 + 0.4, y / 9); else uv.setXY(j, x / 9, z / 9 + 0.7) }
  }
  // hollows darker, high edges paler: the picture of a stone worn by dust
  return tint(g, { c: ['#a29d9a', '#a8a09a', '#9b9896', '#aaa097'][i], r: 0.9 }, (x, y, z) => (0.62 + 0.58 * Math.max(0, Math.min(1, (Math.hypot(x, y, z) - 4.5) / 0.9))) * (1 - 0.62 * Math.min(1, Math.max(0, hollow(x, y, z)) * 2.4)))
}

/* ---------------- satellite ---------------- */
function satModel(hi: boolean): BufferGeometry {
  const FOIL: Look = { c: '#ffba2e', r: 0.24, m: 0.72, g: 0.2, d: 0 }, FRAME: Look = { c: '#e9edf4', r: 0.38, m: 0.35 }, list: BufferGeometry[] = []
  const body = stone(1, 2, 77, 0.05, 0.05), p = body.attributes.position       // crinkled foil: a rounded box with every facet its own way
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)], most = Math.max(...v.map(Math.abs)), k = 0.35 + 0.65 / most
    p.setXYZ(i, v[0] * k * 2.35, v[1] * k * 2.85, v[2] * k * 2.2)
  }
  body.computeVertexNormals()
  const n = body.attributes.normal
  for (let i = 0; i < n.count; i++) { const j = Math.floor(i / 3), v = new Vector3(n.getX(i) + (chance(j) - 0.5) * 0.75, n.getY(i) + (chance(j + 200) - 0.4) * 0.75, n.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z) }
  list.push(tint(body, FOIL)); const c = body.attributes.color
  for (let i = 0; i < c.count; i++) { const k = 0.75 + 0.85 * chance(Math.floor(i / 3) + 400); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k) }
  for (const s of [-1, 1]) {
    list.push(tint(block(1, 0.7, 0.7, 0.2, true).translate(s * 2.4, 0, 0), STEEL))
    const wing: BufferGeometry[] = [tint(block(4.1, 5.9, 0.45, 0.18, !hi).translate(s * 4.65, 0, 0), FRAME)]
    for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) {              // cells, each tipped a hair differently so they flash one by one
      const j = a * 3 + b + (s > 0 ? 6 : 0)
      wing.push(tint(block(1.62, 1.6, 0.3, 0.14, true).rotateX((chance(j) - 0.7) * 0.22).rotateY((chance(j + 30) - 0.6) * 0.3).translate(s * 4.65 + (a - 0.5) * 1.84, (b - 1) * 1.82, 0.24), { c: j % 2 ? '#1c4bff' : '#2a66ff', r: 0.22, m: 0.3, g: 0.22, d: 0 }, (x, y) => 0.8 + (y - (b - 1) * 1.82) * 0.42 - (x - s * 4.65 - (a - 0.5) * 1.84) * 0.42 + (b - 1) * 0.12))
    }
    list.push(...wing.map(g => g.rotateX(-0.2)))
  }
  list.push(
    tint(turned([[0.3, 2.6], [0.22, 6.4]], hi ? 6 : 4), STEEL), tint(turned([[0.8, 2.6], [0.25, 3.4]], 8), STEEL),
    tint(turned([[0.38, -4.2], [0.38, -2.6]], 5), STEEL),
    tint(turned([[0, -4.1], [1.3, -4.45], [2.15, -5.15], [2.5, -6.1], [2.2, -6.05], [0, -5]].reverse().map(([r, y]) => [r, y] as const), hi ? 16 : 10), { c: '#dfe4ee', r: 0.4, m: 0.2 }),
    tint(turned([[0.14, -6.7], [0.14, -4.9]], 3), STEEL), tint(dome(0.42, 4, 4).translate(0, -6.7, 0), IRON),
    tint(block(1.6, 1.1, 0.3, 0.1, true).translate(0.3, -0.7, 2.25), { c: '#2b2d38', r: 0.3 }), tint(dome(0.42, 5, 4).translate(0.3, -0.7, 2.4), { c: '#59e6ff', r: 0.2, g: 0.7 }),
  )
  return settle(join(list), [[0, 0, 0, 2.2]])
}

/* ---------------- octo ---------------- */
const PINK: Look = { c: '#ff4a78', r: 0.24 }, DEEP: Look = { c: '#8c0c36', r: 0.42, d: 0.4 }, CLAW: Look = { c: '#ff1208', r: 0.24, g: 0.4, d: 0 }
interface Pose { sway?: number; roll?: number; snap?: number; hide?: number }
/** A pincer at `at`, opening along `dir`: two curved red jaws. `shut` 0 to 1. */
function pincer(at: Point, dir: number, size: number, shut: number, hi: boolean): BufferGeometry[] {
  const ca = Math.cos(dir), sa = Math.sin(dir), to = (u: number, v: number, z: number): Point => [at[0] + (ca * u - sa * v) * size, at[1] + (sa * u + ca * v) * size, at[2] + z * size]
  return [
    tint(new SphereGeometry(1.05 * size, hi ? 8 : 6, hi ? 6 : 4).translate(...to(0.1, 0, 0)), CLAW),
    ...[-1, 1].map(s => {
      const o = 1 - shut
      return tint(bar([to(0, s * 0.35, 0), to(1.1, s * (0.75 + 0.65 * o), 0.1), to(2.4, s * (0.65 + 0.75 * o), 0.2), to(3.35, s * (0.05 + 0.75 * o), 0.2)], u => (0.82 * (1 - u) ** 0.65 + 0.03) * size, hi ? 5 : 4, hi ? 6 : 4), CLAW)
    }),
  ]
}
/** Feet at 0. Every pose has the same corners, so the poses are morph targets of the first. */
function octoShape(hi: boolean, { sway = 0, roll = 0, snap = 0, hide = 0 }: Pose): BufferGeometry {
  const list: BufferGeometry[] = [], n = hi ? 24 : 18
  const soft = (_x: number, y: number, z: number, _a: number, ny: number) => (0.5 + 0.5 * Math.min(1, Math.max(0, y - 0.5) / 5)) * (1 + 0.1 * ny) * (z < -2 ? 0.8 : 1)
  // a big wobbly head, pulled up and back a little
  const head = turned((hi ? [[3.1, 1.2], [3.5, 2.8], [4.3, 4.5], [4.85, 6.2], [4.9, 7.4], [4.5, 8.8], [3.65, 9.95], [2.5, 10.75], [1.25, 11.12], [0, 11.2]] : [[3.4, 2], [4.6, 5.2], [4.92, 7.2], [4.45, 8.85], [3.3, 10.25], [1.7, 11], [0, 11.2]]) as [number, number][], n)
  list.push(tint(head, PINK, (x, y, z, a, b, c) => { const spot = [[-2.6, 10, 1.6, 0.95], [2.9, 9.9, 0.9, 1.1], [0.5, 10.9, 1.6, 0.7], [4.4, 7.9, 1.6, 0.8]].some(([p, q, r, s]) => Math.hypot(x - p, y - q, z - r) < s); return soft(x, y, z, a, b) * (spot ? 0.62 : 1) + c * 0.04 }))
  for (let i = 0; i < (hi ? 6 : 5); i++) {                                         // short curling feet
    const a = hi ? -0.22 + i * 0.716 : -0.12 + i * 0.845, c = Math.cos(a), s = Math.sin(a), w = Math.sin(i * 2.4) * sway * 0.7, l = Math.cos(i * 2.4) * roll * 0.8
    list.push(tint(bar([[c * 1.9, 3, s * 2], [c * 3.9, 1.7, s * 4], [c * 4.9 + w * 0.5, 0.75, s * 5.4], [c * 5.7 + w, 1.2 + Math.max(0, l), s * 6.4], [c * 5.3 + w, 2.5 + l, s * 6.3]], u => 1.25 * (1 - u * 0.55), hi ? 6 : 4, hi ? 6 : 5), PINK, (x, y, z, a, b) => soft(x, y + 1.5, z, a, b) * (b < -0.2 ? 0.62 : 1.08)))
  }
  // eyes: huge, white, cross
  for (const s of [-1, 1]) {
    const big = s < 0 ? 2.12 : 1.75                                        // one eye wider than the other: fury, slightly unhinged
    list.push(tint(dome(big, hi ? 9 : 7, hi ? 9 : 7).scale(1, 1.08, 0.75).translate(s * 1.95, 6.9, 3.75), { c: '#ffffff', r: 0.16, g: 0.22, d: 0 }))
    list.push(tint(dome(0.88, hi ? 6 : 5, hi ? 6 : 5).scale(1, 1.1, 0.5).translate(s * 1.42, 6.55, 5.02), { c: '#14020c', r: 0.16, d: 0 }))
    list.push(tint(dome(0.32, 3, 4).scale(1, 1, 0.5).translate(s * 1.42 - 0.35, 6.95, 5.45), { c: '#ffffff', r: 0.3, g: 1, d: 0 }))
    list.push(tint(bar([[s * 0.35, 7.35, 5.25], [s * 1.7, 8.45, 5.2], [s * 3.2, 9.25, 4.4], [s * 4.15, 9.5, 3.2]], u => 0.72 + 0.3 * Math.sin(u * 3.1), hi ? 6 : 4, hi ? 6 : 5), DEEP))
  }
  // a scowl full of teeth
  list.push(tint(bar([[-2.3, 3.1, 3.75], [-1.2, 4.15, 4.25], [0, 4.45, 4.4], [1.2, 4.15, 4.25], [2.3, 3.1, 3.75]], u => 0.35 + 0.65 * Math.sin(u * 3.14), hi ? 9 : 6, hi ? 6 : 5), { c: '#3a0214', r: 0.5, d: 0 }))
  for (const [x, y, h] of [[-1.2, 4.0, 0.95], [-0.4, 4.3, 1.1], [0.4, 4.5, 0.6], [1.2, 3.95, 1.15]]) list.push(tint(block(0.74, h, 0.5, 0.16, true).rotateZ(-x * 0.35).translate(x, y - 0.02, 5.3 - Math.abs(x) * 0.2), { c: '#fff6e6', r: 0.3, g: 0.2, d: 0 }))
  // two arms thrown up, claws open
  for (const s of [-1, 1]) {
    const k = 1 - hide, wav = sway * s * 0.55, up = roll * 0.7, P = (x: number, y: number, z: number): Point => [s * (3.4 + (x - 3.4) * k), 4 + (y - 4) * k, z * k]
    const wrist = P(7.7 + wav * s, 9.3 + up, 2.6)
    list.push(tint(bar([P(3.4, 4, 1.6), P(5.7, 3.7, 2.2), P(7.6, 5.4, 2.6), wrist], u => (1.35 - 0.5 * u) * (0.15 + 0.85 * k), hi ? 8 : 5, hi ? 7 : 5), PINK, (x, y, z, a, b) => soft(x, y + 1.5, z, a, b)))
    for (const [x, y, r] of [[5.6, 3.95, 0.62], [6.75, 4.8, 0.56], [7.2, 6.4, 0.5], [7.35, 7.9, 0.44]]) list.push(tint(dome(r * (0.1 + 0.9 * k), hi ? 4 : 3, hi ? 4 : 3).scale(1, 1, 0.5).translate(...P(x, y, 3.55 + (y > 5 ? -0.05 : 0))), { c: '#ffc4cf', r: 0.4, d: 0 }))   // suckers
    list.push(...pincer(wrist, Math.PI / 2 + s * 0.28 - wav * 0.12, 1.02 * (0.05 + 0.95 * k), snap, hi))
  }
  const all = settle(join(list), [[0, 5, 0, 3.6]], 0.45), p = all.attributes.position
  if (hide) for (let i = 0; i < p.count; i++) {                            // holding someone, it stretches up to glare over them
    const y = p.getY(i), u = Math.max(0, Math.min(1, (y - 2) / 3.5)); const e = u * u * (3 - 2 * u) * hide; p.setY(i, y + 11.8 * e); p.setX(i, p.getX(i) * (1 + 0.22 * e) - 2 * e)
  }
  return all
}
/** The two arms that close over the astronaut, about their middle, coming from below (the octo's side). */
function gripShape(hi: boolean, open: number): BufferGeometry {
  const list: BufferGeometry[] = [], q = 1 + open * 0.45
  for (const s of [-1, 1]) {
    const wrist: Point = [s * 6.4 * q, 3 + open * 4.5, 0]
    list.push(tint(bar([[s * 2.2, -8.5, -13], [s * 5.4 * q, -5.8, -5], [s * 7.6 * q, -1.2, -1], wrist], u => 1.55 - 0.65 * u, hi ? 12 : 7, hi ? 8 : 6), PINK, (_x, y) => 0.75 + 0.03 * (y + 8)))
    list.push(...pincer(wrist, Math.PI / 2 + s * (0.85 - open * 0.8), 0.95, 0.35 * (1 - open), hi))
    // two more feelers curl over the lower shell, suckers showing
    const lift = open * -4, tip: Point[] = [[s * 1.6, -9, -9], [s * 5.2, -8, -2], [s * 5.6, -5.4 + lift, 2.8], [s * 3.6, -4.0 + lift, 4.9], [s * 1.5, -4.3 + lift, 5.2]]
    list.push(tint(bar(tip, u => 1.3 * (1 - u) ** 0.5 + 0.18, hi ? 14 : 8, hi ? 7 : 5), PINK, (_x, y) => 0.8 + 0.03 * (y + 8)))
    for (const [x, y, z, r] of [[5.75, -5.3, 3.6, 0.5], [4.5, -4.2, 5.4, 0.44], [3.1, -3.9, 5.85, 0.36]]) list.push(tint(dome(r, 4, 3).scale(1, 1, 0.5).translate(s * x, y + lift, z), { c: '#ffc4cf', r: 0.4, d: 0 }))
  }
  return join(list)
}
/** The first shape, with the others as its morph targets. */
function posed(shapes: BufferGeometry[]): BufferGeometry {
  const [g, ...more] = shapes, a = g.attributes.position.array
  g.morphAttributes.position = more.map(m => { const b = m.attributes.position.array, d = new Float32Array(a.length); for (let i = 0; i < d.length; i++) d[i] = b[i] - a[i]; m.dispose(); return new BufferAttribute(d, 3) })
  g.morphTargetsRelative = true
  return g
}

/* ---------------- black hole ---------------- */
const HOLES = 16
/** One flat disc on the play plane; everything on it is worked out from the distance to the middle, so the rings are exact at any size.
    `now` = time, spent (0 or 1), seconds since it swallowed the astronaut (or -1). */
const holeMaterial = (reach: number, sling: number, caught: number) => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,   // colours are already times alpha
  defines: { REACH: reach.toFixed(2), SLING: sling.toFixed(2), CAUGHT: caught.toFixed(2) },
  vertexShader: 'attribute vec3 now; varying vec2 at; varying vec3 vNow; void main() { at = position.xy; vNow = now; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 at; varying vec3 vNow;
    const float TAU = 6.2831853;
    float px;
    float ring(float r, float mid, float half_) { return smoothstep(half_ + px * 0.5, half_ - px * 0.5, abs(r - mid)); }
    /** n dashes round a circle, soft-ended; arc = units per turn */
    float dashes(float turn, float n, float duty, float arc) { float d = abs(fract(turn * n) - 0.5) * arc / n, h = duty * 0.5 * arc / n; return smoothstep(h + px * 0.5, h - px * 0.5, d); }
    void over(inout vec4 c, vec3 rgb, float a) { c = vec4(rgb * a, a) + c * (1.0 - a); }
    /** the hot disc, seen flat: r from 7 to 13 */
    vec3 gas(float r, float a, float t, out float k) {
      float u = clamp((r - 7.0) / 6.0, 0.0, 1.0);
      float s = 0.5 + 0.5 * sin(a * 2.0 - r * 1.1 + t * 3.2), f = 0.5 + 0.5 * sin(a * 5.0 + r * 3.4 + t * 5.0 + sin(a * 3.0 + t) * 1.2), g = 0.5 + 0.5 * sin(r * 7.0 + sin(a * 2.0 + t * 2.0) * 1.5);
      k = smoothstep(0.0, 0.1, u) * smoothstep(1.0, 0.6, u) * (0.45 + 0.55 * s) * (0.65 + 0.35 * f) * (0.75 + 0.25 * g);
      vec3 c = mix(vec3(1.9, 1.15, 1.35), vec3(1.7, 0.32, 0.95), smoothstep(0.0, 0.3, u));
      return mix(c, vec3(0.6, 0.14, 1.55), smoothstep(0.25, 0.9, u));
    }
    void main() {
      float t = vNow.x, live = 1.0 - vNow.y, eat = vNow.z < 0.0 ? 0.0 : exp(-vNow.z * 2.2);
      float r = length(at), a = atan(at.y, at.x), turn = a / TAU + 0.5; px = max(fwidth(at.x), fwidth(at.y));
      if (r > REACH + 1.2) discard;
      vec4 c = vec4(0.0);
      // space itself dims towards it
      over(c, mix(vec3(0.03, 0.008, 0.075), vec3(0.010, 0.002, 0.022), smoothstep(26.0, 11.0, r)), live * (0.12 + 0.68 * smoothstep(REACH, 12.0, r)) + (1.0 - live) * 0.5 * smoothstep(17.0, 9.0, r));
      if (live > 0.5) {
        // streaks falling in, winding tighter as they go
        float w = turn * 14.0 + 5.2 * log(r / REACH) - t * 0.35, id = mod(floor(w), 14.0), h = fract(sin(id * 12.9898 + 4.1) * 43758.5453), x = abs(fract(w) - 0.5) * TAU * r / 14.0;
        float fall = fract((r - 16.0) / 20.0 + t * (0.32 + 0.22 * h) + h), tail = smoothstep(0.62, 0.0, fall) * smoothstep(0.0, 0.04, fall);
        float s = smoothstep(0.75, 0.0, x / (0.5 + r * 0.035)) * tail * smoothstep(REACH - 1.5, REACH - 6.0, r) * smoothstep(13.0, 19.0, r);
        c.rgb += mix(vec3(0.95, 0.30, 1.35), vec3(0.34, 0.17, 0.95), smoothstep(16.0, 32.0, r)) * s * 0.85;
        // where the pull begins, and where a pass slings you on
        c.rgb += vec3(0.24, 0.09, 0.62) * 0.35 * smoothstep(5.0, 0.0, REACH - r) * step(r, REACH);
        over(c, vec3(0.42, 0.20, 1.05), ring(r, REACH, 0.6) * dashes(turn + t * 0.012, 32.0, 0.56, TAU * REACH));
        // the good ring: arrowheads running round, in the helpers' green, their points on the exact distance
        c.rgb += vec3(0.10, 0.80, 0.08) * 0.13 * exp(-abs(r - SLING) * 0.9);
        float run = (fract((turn - t * 0.05) * 12.0) - 0.5) * TAU * SLING / 12.0, off = abs(r - SLING);
        over(c, vec3(0.02, 0.10, 0.02), smoothstep(2.7, 2.1, max(off * 1.15, abs(run - 0.2) * 0.85)) * 0.6);
        over(c, vec3(0.30, 1.35, 0.16), smoothstep(px * 0.5, -px * 0.5, max(abs(run + off * 1.05 - 1.25) - 1.0, off - 1.75)));
      }
      // the disc, tipped towards us: its far half passes behind the hole, its near half in front
      vec2 q = mat2(0.965, -0.262, 0.262, 0.965) * at; vec2 e = vec2(q.x, q.y * 3.1); float er = length(e), ea = atan(e.y, e.x), k; vec3 hot = gas(er, ea, t, k);
      float beam = 0.75 + 0.75 * smoothstep(9.0, -9.0, q.x); vec3 dead = vec3(0.075, 0.055, 0.13);
      vec4 disc = vec4(mix(dead * 1.6, hot * beam, live), k * (live > 0.5 ? 1.0 : 0.8));
      if (q.y > 0.0) over(c, disc.rgb, disc.a);
      // the disc's far side, bent up and over the hole as a bright hoop
      float hoop = smoothstep(CAUGHT + 0.55, CAUGHT + 1.25, r) * exp(-max(0.0, r - CAUGHT - 1.1) * (0.62 - 0.22 * smoothstep(-0.2, 1.0, at.y / max(r, 0.01))));
      float wave = 0.78 + 0.22 * sin(a * 3.0 - t * 4.0 + r);
      vec3 hc = mix(vec3(1.75, 0.62, 1.05), vec3(0.62, 0.13, 1.45), smoothstep(CAUGHT + 1.1, CAUGHT + 4.0, r));
      over(c, mix(dead * 2.2, hc * (1.0 + 1.6 * eat), live), clamp(hoop * wave * 0.95, 0.0, 1.0));
      // nothing gets out
      over(c, vec3(0.0), smoothstep(CAUGHT + 0.7 + px, CAUGHT + 0.7 - px, r));
      if (live > 0.5) {
        float beat = 0.8 + 0.2 * sin(t * 5.0);
        c.rgb += vec3(1.6, 0.03, 0.02) * (exp(-r * r * 0.42) * 1.2 + 0.22 * exp(-r * 0.55)) * beat * step(r, CAUGHT);
        over(c, vec3(1.35, 0.015, 0.008) * (0.9 + 0.1 * beat), smoothstep(1.75 + px, 1.75 - px, r));
        over(c, vec3(1.6, 0.42, 0.22), smoothstep(0.75 + px, 0.75 - px, length(at - vec2(-0.3, 0.35))) * 0.8);
      }
      if (q.y <= 0.0) over(c, disc.rgb, disc.a * 0.92);
      if (live > 0.5) over(c, vec3(1.4, 0.012, 0.008), ring(r, CAUGHT, 0.62));
      else over(c, vec3(0.13, 0.10, 0.21), ring(r, CAUGHT, 0.4) * 0.8);
      gl_FragColor = c;
    }`,
})

export const createHazards: CreatePart = ({ scene, mats, rules, tier }) => {
  const hi = tier.triangles > 20_000, rough = painted(mats, 'rock', 0.75), metal = painted(mats, 'metal', 0.12), skin = painted(mats, 'skin', 0.22), gripSkin = painted(mats, 'skin', 0.22), skinShade = new MeshDepthMaterial(), gripShade = new MeshDepthMaterial()
  const stones = [0, 1, 2, 3].map(i => rockModel(i, hi)), sat = satModel(hi)
  // the lamp is its own little ball, lit or not
  const bulb = tint(new SphereGeometry(0.85, 8, 6), { c: '#ff0b05', r: 0.35, g: 1.0, d: 0 }), dark = tint(new SphereGeometry(0.85, 8, 6), { c: '#7a1410', r: 0.35, d: 0 })
  const octo = posed([{}, { sway: 1 }, { roll: 1 }, { snap: 1 }, { hide: 1 }].map(p => octoShape(hi, p))), arms = posed([gripShape(hi, 0), gripShape(hi, 1)])

  const rocks = pool(16, i => subject(new Mesh(stones[i % 4], rough)), scene), octos = pool(16, () => subject(morphing(octo, skin, skinShade)), scene)
  const sats = pool(16, () => { const g = new Mesh(sat, metal), lamp = new Mesh(bulb, metal); lamp.position.y = 6.6; g.add(lamp); return subject(g, false) }, scene)
  const grip = subject(morphing(arms, gripSkin, gripShade)); scene.add(grip)

  const round = new CircleGeometry(rules.HOLE_REACH + 1.4, 48), now = new InstancedBufferAttribute(new Float32Array(HOLES * 3), 3); round.setAttribute('now', now)
  const space = holeMaterial(rules.HOLE_REACH, rules.HOLE_SLING, rules.HOLE_CATCH), holes = subject(new InstancedMesh(round, space, HOLES), false), m = new Matrix4()
  holes.renderOrder = -4; holes.frustumCulled = false; holes.instanceMatrix.setUsage(DynamicDrawUsage); now.setUsage(DynamicDrawUsage); scene.add(holes)
  const pools = [rocks, sats, octos]
  const send = (n: number) => { holes.count = n; holes.instanceMatrix.needsUpdate = now.needsUpdate = true }

  return {
    update(f, w) {
      const s = f.s
      let n = 0
      for (const p of pools) p.start()
      grip.visible = false
      for (const o of w.visible) {
        const t = s.calm ? 0 : o.t
        if (o.kind === 'rock') {                                          // no bob: the game tests the unbobbed place
          const g = rocks.take(); if (!g) continue
          g.geometry = stones[Math.floor(o.x / 37) & 3]; g.position.set(o.x, Y(o.y), 0); g.rotation.set(0.3 + t * 0.13, o.x + t * 0.45, 0.2)
          w.contact(o.x, Y(o.y), 0, 5)
        } else if (o.kind === 'sat') {
          const g = sats.take(); if (!g) continue
          g.position.set(o.x, Y(o.y), 0); g.rotation.y = Math.sin(t * 0.7) * 0.2; (g.children[0] as Mesh).geometry = s.calm || Math.floor(t * 3) % 2 ? bulb : dark
        } else if (o.kind === 'octo') {
          const g = octos.take(), held = s.hold === o && s.phase === 'grabbed', since = held ? (s.calm ? 9 : s.phaseT) : 0; if (!g) continue
          const v = g.morphTargetInfluences!, fast = held ? 2.2 : 1, breath = s.calm ? 0 : Math.sin(t * 4 * fast)
          pin(g, o.x, rules.GROUND, -10, f); g.scale.y *= 1 + 0.035 * breath; g.scale.x *= 1 - 0.02 * breath
          v[0] = s.calm ? 0 : Math.sin(t * 2.6 * fast); v[1] = s.calm ? 0 : Math.sin(t * 3.7 * fast + 1); v[3] = held && f.hero ? 1 - (1 - Math.min(1, since / 0.18)) ** 2 : 0
          v[2] = s.calm ? 0 : Math.max(0, Math.sin(t * 5.2)) ** 6           // snap, snap
          w.contact(o.x, 4, -10, 5)
          if (held && f.hero) {
            const u = Math.min(1, since / 0.22), ease = 1 - (1 - u) * (1 - u) * (1 + 1.8 * u), { x, y } = f.hero   // shuts a little too far, then holds
            grip.visible = true; pin(grip, x, y, 7, f)
            grip.rotation.z = Math.max(-1, Math.min(1, Math.atan2(o.x - x, Math.max(4, 124 - 4 - y)))) + (s.calm ? 0 : Math.sin(since * 21) * 0.05 * Math.exp(-since * 0.8))
            grip.morphTargetInfluences![0] = 1 - ease
          }
        } else if (o.kind === 'hole' && n < HOLES) {
          const eating = s.hold === o
          now.setXYZ(n, t, o.used && !eating ? 1 : 0, eating && !s.calm ? s.phaseT : -1); holes.setMatrixAt(n++, m.makeTranslation(o.x, Y(o.y), 0))
        }
      }
      for (const p of pools) p.finish()
      send(n)
    },
    showAll() {
      stones.forEach((g, i) => { const o = rocks.all[i]; o.geometry = g; o.visible = true; o.position.set(20 + i * 20, 100, 0) })
      for (const i of [0, 1]) { const o = sats.all[i]; o.visible = true; o.position.set(110 + i * 30, 90, 0); (o.children[0] as Mesh).geometry = i ? dark : bulb }
      const o = octos.all[0]; o.visible = true; o.position.set(60, 60, 0)
      grip.visible = true; grip.position.set(100, 50, 0)
      now.setXYZ(0, 0, 0, 0); holes.setMatrixAt(0, m.makeTranslation(140, 60, 0)); send(1)
    },
    dispose() { for (const o of [...stones, sat, bulb, dark, octo, arms, round, space, holes, rough, metal, skin, gripSkin, skinShade, gripShade]) o.dispose() },
  }
}
