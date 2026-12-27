import { BufferAttribute, type Color, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three'
import { BRAND, FOIL_STOPS } from '../../gfx/brand'
import { type BrickFrame, type CreatePart, cellX, cellY, FLOOR, subject, WELL, type World } from './contract'

/* ============================================================
   LIGHT AND DUST: everything without a surface. All of it is picture
   only and none of it is in the game: the classic has no particles.
   - The wipe: a hard bar of light at each edge of the wipe, exactly where
     the classic draws its bar, and a few sparks inside the rows being wiped.
     One to three lines: pale phosphor green. Four lines ("BRICK BY BRICK!"):
     each of the four bars takes one colour of COZMC's holographic foil
     (pink, gold, mint, sky, from the top line down) and the sparks are the
     brand's gold. Same bars, same places, same time: only the tint differs.
   - The one shared lamp: red in danger, a flash on finished lines.
   Nothing else is ever drawn over the well: a speck in an empty cell reads
   as a stray pixel, or as something the game has put there (so no dust
   when a piece locks, and none along the rising stone).
   Nothing is simulated and nothing is random: each spark follows from
   where and when it began and a fixed table. With reduced motion there
   is none of it. One draw call, at most MOST squares.
   ============================================================ */

const MOST = 64, SPARK = 1, BAR = 2
const PULL = 23                                                             // the Moon's pull in units a second squared (a unit is about 7 cm)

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
/** Phosphor green (the brand's), let down with white: the light of one to three finished lines. */
const PALE = '#d4ffc4'
const pick = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }

export const createFx: CreatePart = ({ scene, rules }) => {
  const { ROWS, HIDDEN, C } = rules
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

  const mid = WELL.x + WELL.w / 2
  function draw(f: BrickFrame, w: World) {
    const s = f.s, GREEN = w.tone(PALE), GOLD = w.tone(BRAND.gold), HOT = w.tone('#fff3d6')
    // the wipe: the classic's bar at each edge, with sparks in the gap behind it
    if (s.clearing.length && f.wipe > 0) {
      const four = s.clearing.length >= 4, half = f.wipe * WELL.w / 2, edge = Math.min(3, WELL.w / 2 - half), on = Math.min(1, edge / 1.5)
      for (let j = 0; j < s.clearing.length; j++) {
        const r = s.clearing[j]; if (r < HIDDEN) continue
        const y = cellY(r), c = four ? w.tone(FOIL_STOPS[j % 4]) : GREEN
        for (let d = 0; d < 2; d++) {
          const dir = d ? 1 : -1
          if (edge > 0.05) put(BAR, mid + dir * (half + edge / 2), y, 0.4, edge / 2, 0, C / 2, c, on)
          for (let i = 0; i < 5; i++) {
            const q = r * 13 + i * 5 + (dir > 0 ? 3 : 0), born = (i + pick(q, 4)) / 5, age = f.wipe - born
            if (age < 0 || age > 0.34 || born * WELL.w / 2 < 2) continue
            const t = age * rules.CLEAR_S, x = mid + dir * (born * WELL.w / 2 - 1.2 - 16 * t * pick(q, 5)), vy = (pick(q, 6) - 0.35) * 14
            put(SPARK, x, y + Math.max(-3, Math.min(3, (pick(q, 7) - 0.5) * 4.6 + vy * t - PULL / 2 * t * t)), 0.3, dir * (0.5 + 0.7 * pick(q, 8)), 0.25 * (pick(q, 6) - 0.5), 0.22, four ? GOLD : HOT, 1 - age / 0.34)
          }
        }
      }
    }
  }

  return {
    update(f, w) {
      n = 0
      if (!f.calm && !f.samples) draw(f, w)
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
