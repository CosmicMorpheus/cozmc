import { BufferAttribute, type Color, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three'
import { type BrickFrame, type CreatePart, cellX, cellY, FLOOR, subject, WELL, type World } from './contract'

/* ============================================================
   LIGHT AND DUST: everything without a surface. All of it is picture
   only and none of it is in the game: the classic has no particles.
   - Lock dust: a few grey motes out of the joints when a piece locks,
     a quarter of a second, falling as slowly as things fall on the Moon.
     They are behind the bricks' faces, so they show only beside the piece.
   - The wipe: a hard bar of light at each edge of the wipe, exactly where
     the classic draws its bar, and a few sparks in the gap it leaves.
   - Top out: a little dust along the edge of the grey stone as it climbs.
   - The one shared lamp: red in danger, a flash on finished lines.
   Nothing is simulated and nothing is random: each mote follows from
   where and when it began and a fixed table. With reduced motion there
   is none of it. One draw call, at most MOST squares.
   ============================================================ */

const MOST = 128, LOCKS = 4, MOTE = 0, SPARK = 1, BAR = 2
const DUST_S = 0.25, PULL = 23                                              // seconds a lock's dust lasts; the Moon's pull in units a second squared (a unit is about 7 cm)

const VERT = /* glsl */`attribute vec4 spot, axis; attribute vec3 tint;      // spot: place and half width. axis: the long half axis, what it is, how strong
varying vec2 at; varying vec3 vTint; varying vec2 vKind;
void main() {
  float l = max(length(axis.xy), 0.0001); vec2 along = axis.xy / l, p = position.xy;
  at = p; vTint = tint; vKind = axis.zw;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(spot.xy + along * p.x * l + vec2(-along.y, along.x) * p.y * spot.w, spot.z, 1.0);
}`
/* Colours leave multiplied by how solid they are, so dust covers, light adds, and one blend does for both. */
const FRAG = /* glsl */`varying vec2 at; varying vec3 vTint; varying vec2 vKind;
void main() {
  float r = length(at), solid = 0.0; vec3 light = vec3(0.0);
  if (vKind.x < 0.5) {                                                      // a mote of dust, lit from the sun's side
    solid = smoothstep(1.0, 0.25, r) * vKind.y; light = vTint * solid * (0.55 + 0.6 * smoothstep(-0.6, 0.8, dot(at, vec2(-0.55, 0.7))));
  } else if (vKind.x < 1.5) {                                               // a spark: a thin streak
    float w = abs(at.y); light = (vTint * exp(-w * w * 7.0) + vec3(1.0, 0.97, 0.9) * exp(-w * w * 40.0)) * smoothstep(1.0, 0.5, abs(at.x)) * smoothstep(1.0, 0.7, w) * vKind.y;
  } else {                                                                  // the wipe's bar: hard edged, white hot along its middle
    float core = smoothstep(1.0, 0.1, abs(at.x)); solid = 0.92 * vKind.y; light = mix(vTint, vec3(1.0, 1.0, 0.97), 0.75 * core) * (1.25 + 0.75 * core) * vKind.y;
  }
  gl_FragColor = vec4(light, solid);
}`

/** The same "chance" every time for piece i of moment k. */
const pick = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }

export const createFx: CreatePart = ({ scene, rules }) => {
  const { COLS, ROWS, HIDDEN, C } = rules
  const g = new InstancedBufferGeometry(), make = (n: number) => new InstancedBufferAttribute(new Float32Array(MOST * n), n).setUsage(DynamicDrawUsage)
  const spot = make(4), axis = make(4), tint = make(3)
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('spot', spot); g.setAttribute('axis', axis); g.setAttribute('tint', tint)
  const paint = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
  const mesh = subject(new Mesh(g, paint), false); mesh.frustumCulled = false; mesh.renderOrder = 11; mesh.visible = false; scene.add(mesh)

  let n = 0
  const put = (what: number, x: number, y: number, z: number, ax: number, ay: number, half: number, c: Color, k: number) => {
    if (n >= MOST || k <= 0.004) return
    const i = n * 4, j = n * 3, s = spot.array, a = axis.array, t = tint.array
    s[i] = x; s[i + 1] = y; s[i + 2] = z; s[i + 3] = half; a[i] = ax; a[i + 1] = ay; a[i + 2] = what; a[i + 3] = k; t[j] = c.r; t[j + 1] = c.g; t[j + 2] = c.b; n++
  }

  /* ---- what has just happened, read off the pictures: the part's own memory ---- */
  const had = new Uint8Array(COLS * ROWS), locks = Array.from({ length: LOCKS }, () => ({ at: -1e9, count: 0, cells: new Int8Array(8), open: new Uint8Array(4) }))
  let next = 0, last = -1, lastCur: BrickFrame['s']['cur'] = null
  const forget = () => { for (const l of locks) l.at = -1e9 }
  function notice(f: BrickFrame) {
    const s = f.s, l = locks[next % LOCKS]
    let fresh = 0, gone = 0, any = 0
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const now = s.board[r][c] ? 1 : 0, i = r * COLS + c
      if (now) any++
      if (now && !had[i]) { if (fresh < 4) { l.cells[fresh * 2] = c; l.cells[fresh * 2 + 1] = r } fresh++ } else if (!now && had[i]) gone++
    }
    // a piece has locked: up to four new bricks, none gone, and the falling piece is another one. Anything else (a new run, rows dropping) is no lock
    const locked = fresh > 0 && fresh <= 4 && !gone && s.cur !== lastCur && last >= 0 && f.now > last && !f.still
    if (!any || f.now < last) forget()
    if (locked) {
      l.at = f.now; l.count = fresh; next++
      for (let k = 0; k < fresh; k++) { const c = l.cells[k * 2], r = l.cells[k * 2 + 1]; l.open[k] = (c > 0 && !s.board[r][c - 1] ? 1 : 0) | (c + 1 < COLS && !s.board[r][c + 1] ? 2 : 0) }
    }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) had[r * COLS + c] = s.board[r][c] ? 1 : 0
    last = f.now; lastCur = s.cur
  }

  const mid = WELL.x + WELL.w / 2
  function draw(f: BrickFrame, w: World) {
    const s = f.s, DUSTY = w.tone('#7d7b75'), GREEN = w.tone('#d4ffc4'), GOLD = w.tone('#ffe27a'), HOT = w.tone('#fff3d6')
    // lock dust: out of the foot of each new brick, to the sides that are open
    for (let e = 0; e < LOCKS; e++) {
      const l = locks[e], age = (f.now - l.at) / 1000
      if (age < 0 || age >= DUST_S) continue
      const fade = 1 - age / DUST_S
      for (let k = 0; k < l.count; k++) {
        const c = l.cells[k * 2], r = l.cells[k * 2 + 1]; if (r < HIDDEN) continue
        for (let side = 0; side < 2; side++) {
          if (!(l.open[k] & (1 << side))) continue
          const dir = side ? 1 : -1, x0 = cellX(c) + dir * C / 2, y0 = cellY(r) - C / 2
          for (let i = 0; i < 3; i++) {
            const q = e * 31 + k * 7 + side * 3 + i, vx = dir * (3.5 + 6 * pick(q, 1)), vy = 2 + 7 * pick(q, 2), x = x0 + vx * age + dir * (0.25 + 0.5 * pick(q, 12)), y = y0 + 0.4 + 5.2 * pick(q, 11) * pick(q, 13) + vy * age - PULL / 2 * age * age
            if (x > WELL.x + 0.6 && x < WELL.x + WELL.w - 0.6 && y > 0.4) put(MOTE, x, y, -1.5, 0.38 + 0.3 * pick(q, 3) + 0.5 * age, 0, 0.38 + 0.3 * pick(q, 3) + 0.5 * age, DUSTY, 0.42 * fade)
          }
        }
      }
    }
    // the wipe: the classic's bar at each edge, with sparks in the gap behind it
    if (s.clearing.length && f.wipe > 0) {
      const four = s.clearing.length >= 4, c = four ? GOLD : GREEN, half = f.wipe * WELL.w / 2, edge = Math.min(3, WELL.w / 2 - half), on = Math.min(1, edge / 1.5)
      for (let j = 0; j < s.clearing.length; j++) {
        const r = s.clearing[j]; if (r < HIDDEN) continue
        const y = cellY(r)
        for (let d = 0; d < 2; d++) {
          const dir = d ? 1 : -1
          if (edge > 0.05) put(BAR, mid + dir * (half + edge / 2), y, 0.4, edge / 2, 0, C / 2, c, on)
          for (let i = 0; i < 5; i++) {
            const q = r * 13 + i * 5 + (dir > 0 ? 3 : 0), born = (i + pick(q, 4)) / 5, age = f.wipe - born
            if (age < 0 || age > 0.34 || born * WELL.w / 2 < 2) continue
            const t = age * rules.CLEAR_S, x = mid + dir * (born * WELL.w / 2 - 1.2 - 16 * t * pick(q, 5)), vy = (pick(q, 6) - 0.35) * 14
            put(SPARK, x, y + (pick(q, 7) - 0.5) * 4.6 + vy * t - PULL / 2 * t * t, 0.3, dir * (0.5 + 0.7 * pick(q, 8)), 0.25 * (pick(q, 6) - 0.5), 0.22, four ? GOLD : HOT, 1 - age / 0.34)
          }
        }
      }
    }
    // top out: dust shaken loose along the edge of the stone as it climbs, in the gaps of the row above it
    if (s.overT > 0 && f.grey < ROWS && f.grey > HIDDEN) {
      const step = (s.overT * 18) % 1, r = f.grey - 1
      for (let c = 0; c < COLS; c++) {
        if (s.board[r][c]) continue
        for (let i = 0; i < 2; i++) { const q = c * 9 + i + f.grey * 3; put(MOTE, cellX(c) + (pick(q, 9) - 0.5) * 5, cellY(f.grey) + C / 2 + 0.4 + step * (1.5 + 2.5 * pick(q, 10)), -1.5, 0.7, 0, 0.7, DUSTY, 0.34 * (1 - step)) }
      }
    }
  }

  return {
    update(f, w) {
      n = 0
      if (f.calm || f.samples) { forget(); last = -1 } else { notice(f); draw(f, w) }
      g.instanceCount = n; mesh.visible = n > 0
      if (n) spot.needsUpdate = axis.needsUpdate = tint.needsUpdate = true

      /* the one lamp: over the lintel in danger, so that it reddens the rig and not the bricks' colours; at the lines when they are finished */
      const s = f.s
      if (s.clearing.length && !f.calm) w.light(2, mid, cellY(s.clearing[0]), 16, s.clearing.length >= 4 ? '#ffe27a' : '#d4ffc4', 700 * (1 - f.wipe))
      else if (s.overT > 0) w.light(1, mid, FLOOR + 6, 12, '#8a1c14', 260 * Math.max(0, (f.grey - HIDDEN) / (ROWS - HIDDEN)))
      else if (f.danger) w.light(1, mid, FLOOR + 6, 12, '#ff2d2d', f.calm || Math.sin(f.now / 240) > 0 ? 420 : 320)
    },
    showAll() { g.instanceCount = 1; mesh.visible = true },
    dispose() { g.dispose(); paint.dispose() },
  }
}
