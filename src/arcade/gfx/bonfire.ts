import { BoxGeometry, BufferAttribute, BufferGeometry, CustomBlending, CylinderGeometry, Group, IcosahedronGeometry, Mesh, type MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { BRAND, FLAME_STOPS, glsl } from './brand'
import { LAYER, type Materials, type Tier } from './contract'
import { assemble, dress } from './materials'

/* ============================================================
   THE BONFIRE, as scenery: COZMC's fire, where a game has none of its
   own (Moonshot's is a pick-up and keeps its own model). Burnt logs
   leaning together with embers in their cracks, a ring of moon stones
   or of plain grey regolith bricks ("Brick by brick, we build"), one
   upright card with a flame moving in it, and a soft light on the
   ground. No smoke.

   Two draw calls: the solid part (the games' shared real() material: no
   new shader, no map) and the flame with its ground light (one small
   shader of its own, no map). It is a thing to look at, not to touch:
   put it where nothing of the game ever is.
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

export interface Bonfire {
  /** Feet on Y = 0, the fire's middle at X = 0, Z = 0; put it where you want it (move and scale only: the flame's card faces +Z). Its solid part is cut
      off below the world's Y = 0, like everything that stands on the ground. Children: [0] the solid part, [1] the flame and its light on the ground. */
  readonly object: Group
  /** Once a picture, with the seconds that have gone by. Pass 0 with reduced motion: it stands still. */
  update(seconds: number): void
  /** For the game's own shared point light (w.light()): ask for it `height` above the fire's feet, at the lowest priority. `strength` is three's
      intensity for a light a few units away, and breathes a little with update(). */
  readonly light: { readonly color: string; readonly strength: number; readonly height: number }
  /** Triangles of both parts together, without the shadow's copy of the solid part (it casts one unless detail is 'card'). */
  readonly triangles: number
  showAll(): void
  dispose(): void
}

const chance = (n: number) => { const s = Math.sin(n * 91.17 + 47.3) * 43758.5453; return s - Math.floor(s) }
/** A moon stone: an uneven lump, a little flat. */
function lump(r: number, detail: number, seed: number) {
  const g = new IcosahedronGeometry(1, detail), p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = r * (0.80 + 0.22 * Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 + seed * 2) + 0.20 * chance(Math.round(x * 5) + Math.round(y * 5) * 7 + Math.round(z * 5) * 13 + seed))
    p.setXYZ(i, x * k * 1.15, y * k * 0.78, z * k)
  }
  const out = toCreasedNormals(g, 0.6); if (out !== g) g.dispose()
  return out
}

const FLAME = /* glsl */`
uniform float uTime; varying vec3 vAt;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float lumps(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float cloud(vec2 p) { return 0.52 * lumps(p) + 0.27 * lumps(p * 2.03 + 7.1) + 0.14 * lumps(p * 4.1 + 3.3) + 0.07 * lumps(p * 8.3 + 1.7); }
void main() {
  if (vAt.z > 0.5) {                                                       // its light on the ground: soft, round, and no more
    float k = max(0.0, 1.0 - length(vAt.xy)), beat = 0.92 + 0.08 * sin(uTime * 9.0) * sin(uTime * 5.3 + 1.0);
    gl_FragColor = vec4(${glsl(BRAND.fire)} * (0.75 * k * k * (1.0 + 1.6 * k * k) * beat * 0.16) + ${glsl(BRAND.ember)} * (0.05 * k * k * k * k), 0.0); return;
  }
  float y = vAt.y, t = uTime;
  float lean = (cloud(vec2(y * 1.2 - t * 0.8, t * 0.33 + 4.0)) - 0.5) * 0.9 * y, x = vAt.x - lean;      // the whole tongue leans and comes back
  float wide = 0.60 * (1.0 - 0.78 * smoothstep(0.05, 1.0, y)) * smoothstep(-0.03, 0.10, y);
  float big = cloud(vec2(x * 2.6, y * 2.2 - t * 2.1)), fine = cloud(vec2(x * 6.5 + 3.0, y * 4.6 - t * 3.9));
  float body = 1.0 - abs(x) / max(wide, 0.02) + (big - 0.5) * (1.1 + 1.7 * y) + (fine - 0.5) * (0.4 + 0.8 * y) - 0.50 * y * y;
  float solid = smoothstep(0.0, 0.30, body) * smoothstep(1.0, 0.86, y) * smoothstep(1.0, 0.9, abs(vAt.x)), hot = clamp(0.20 + 0.85 * body - 0.50 * y + (fine - 0.5) * 0.3, 0.0, 1.0);
  // the brand's flame: red at the tip and the edge, orange, yellow at the hot foot
  vec3 c = mix(${glsl(FLAME_STOPS[2])}, ${glsl(FLAME_STOPS[1])}, smoothstep(0.10, 0.50, hot)); c = mix(c, ${glsl(FLAME_STOPS[0])}, smoothstep(0.45, 0.90, hot));
  gl_FragColor = vec4(c * (0.55 + 2.3 * hot * hot) * solid, solid * 0.55);
}`

/** `across`: how wide the ring is (9); the flame stands about one and a third times that high. `detail`: 'full' about 1,300 triangles, 'small' about
    420, 'card' about 110 (default by tier: High full, the others small). `ring`: moon stones, or plain grey regolith bricks. Call only while building. */
export function createBonfire(mats: Materials, tier: Tier, o: { across?: number; detail?: 'full' | 'small' | 'card'; ring?: 'stones' | 'bricks' } = {}): Bonfire {
  const across = o.across ?? 9, k = across / 9, detail = o.detail ?? (tier.layered ? 'full' : 'small'), full = detail === 'full', card = detail === 'card', bricks = o.ring === 'bricks'
  const parts: BufferGeometry[] = [], R = 3.7 * k
  /* ---- the ring ---- */
  const n = bricks ? (full ? 11 : card ? 6 : 8) : full ? 9 : card ? 4 : 7
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4, x = Math.cos(a) * R, z = Math.sin(a) * R * 0.86
    if (bricks) {
      const l = (card ? 2.9 : full ? 1.75 : 2.3) * k, g = new BoxGeometry(l, 0.95 * k, 1.15 * k).rotateY(-a + Math.PI / 2 + (chance(i) - 0.5) * 0.3).translate(x, 0.47 * k + 0.05 * k * chance(i + 9), z)
      parts.push(dress(g, 'regolith', { color: ['#7b7873', '#6d6a66', '#85817b'][i % 3], rough: 0.95, size: 5, dust: 0.25, grime: 0.9 }))
    } else {
      const r = (card ? 1.25 : 0.95 + 0.5 * chance(i * 3)) * k, g = lump(r, full ? 1 : 0, i * 13 + 5).rotateY(i * 1.7).translate(x, r * 0.5, z)
      parts.push(dress(g, 'rock', { color: ['#6b6864', '#5a5855', '#7a756e'][i % 3], size: 6, dust: 0.5 }))
    }
  }
  /* ---- the logs: leaning together, burnt black, embers in the cracks ---- */
  /** each: where its foot stands (x, z) and where its top is (x, y, z), for a ring 9 across */
  const logs: readonly (readonly [number, number, number, number, number])[] = card
    ? [[-2.3, 1.2, 1.9, 4.6, -0.5], [2.4, 0.9, -1.7, 4.3, -0.4]]
    : [[-2.6, 1.3, 1.5, 4.9, -0.6], [2.7, 1.1, -1.4, 4.6, -0.5], [-1.4, -1.9, 1.1, 4.1, 0.5], [0.9, 2.4, -0.7, 5.2, -0.9], ...(full ? [[2.2, -1.6, -1.0, 3.7, 0.6], [-2.4, 2.1, 2.0, 1.1, 2.6]] as const : [])]
  logs.forEach(([x0, z0, x1, y1, z1], i) => {
    const ax = (x1 - x0) * k, ay = (y1 - 0.4) * k, az = (z1 - z0) * k, l = Math.hypot(ax, ay, az), r = (0.62 + 0.14 * chance(i + 4)) * k
    const g = new CylinderGeometry(r * 0.72, r, l, full ? 9 : card ? 4 : 6, full ? 3 : 1).translate(0, l / 2, 0)
    const dressed = dress(g, 'char', { wrap: 'y', glow: 1.1, light: BRAND.ember, color: ['#2b2522', '#241b16', '#30231b'][i % 3], dust: 0.04, size: 3.6 * k, shift: [i * 0.37, i * 0.21] })
    // from "up" to the way it leans
    parts.push(dressed.rotateX(Math.acos(Math.max(-1, Math.min(1, ay / l)))).rotateY(Math.atan2(ax, az)).translate(x0 * k, 0.4 * k, z0 * k))
  })
  // what has burnt down, glowing in the middle
  if (!card) parts.push(dress(lump(1.9 * k, 0, 77).scale(1, 0.42, 1).translate(0, 0.45 * k, 0.2 * k), 'char', { glow: 2.2, light: BRAND.ember, color: '#1a0f0b', dust: 0, size: 2.6 * k }))
  const body = assemble(parts, { low: 1.2 * k, floor: 0, shade: card ? 0 : 1 })
  const solid = new Mesh<BufferGeometry, MeshStandardMaterial>(body, mats.real())
  solid.layers.set(LAYER.subject); solid.castShadow = !card; solid.receiveShadow = false

  /* ---- the flame, and its light on the ground ---- */
  const g = new BufferGeometry(), w = 4.4 * k, h = 12.4 * k, foot = 0.5 * k, far = 8.5 * k
  g.setAttribute('position', new BufferAttribute(new Float32Array([-w, foot, 0, w, foot, 0, w, foot + h, 0, -w, foot + h, 0, -far, 0.07, far * 0.8, far, 0.07, far * 0.8, far, 0.07, -far * 0.8, -far, 0.07, -far * 0.8]), 3))
  g.setAttribute('at', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1]), 3))
  g.setIndex([4, 5, 6, 4, 6, 7, 0, 1, 2, 0, 2, 3])                           // the ground's light first, the flame over it
  const uTime = { value: 0 }
  const paint = new ShaderMaterial({
    uniforms: { uTime }, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: 'attribute vec3 at; varying vec3 vAt; void main() { vAt = at; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FLAME,
  })
  const flame = new Mesh(g, paint)
  flame.layers.set(LAYER.subject); flame.castShadow = false; flame.receiveShadow = false; flame.renderOrder = 10; flame.frustumCulled = false

  const object = new Group(); object.add(solid, flame)
  const light = { color: '#ff781f', strength: 260, height: 5.5 * k }       // fire, a third of the way to ember
  return {
    object, light,
    triangles: body.attributes.position.count / 3 + 4,
    update(seconds) { uTime.value = seconds; light.strength = 260 * (seconds ? 0.92 + 0.05 * Math.sin(seconds * 11) + 0.04 * Math.sin(seconds * 23) : 1) },
    showAll() { object.visible = solid.visible = flame.visible = true },
    dispose() { body.dispose(); g.dispose(); paint.dispose() },
  }
}
