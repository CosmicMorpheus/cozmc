import { BoxGeometry, BufferAttribute, type BufferGeometry, Color, CylinderGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Quaternion, Vector3 } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FOIL_GLSL } from '@game/gfx/brand'
import { chance } from './noise'
import type { P3, Set } from './studio'

/* BRICK BY BRICK'S BRICK, cut finely: the game's cube of 7 with its bevel, its pressed frame, the shallow X in the middle and the four screws, in real
   relief instead of a map, under a coat of clear gloss. The seven colours are the game's own (brickByBrick.ts). */
export const COLOR = { I: '#59e6ff', O: '#ffd13a', T: '#b06bff', S: '#8dff6a', Z: '#ff5a6a', J: '#4a7dff', L: '#ffb020' } as const
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export function brickShape(n = 44, gap = 0.24): BufferGeometry {
  const H = 3.5 - gap, R = 0.62; let g: BufferGeometry = new BoxGeometry(2, 2, 2, n, n, 14); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4)
  const p = g.getAttribute('position'), more = new Float32Array(p.count * 2), q = new Vector3(), c = new Vector3()
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i); const front = q.z > 0.999
    const pull = (v: number) => Math.sign(v) * (1 - (1 - Math.abs(v)) ** 1.25) * H; q.set(pull(q.x), pull(q.y), q.z * H)      // more of the net where the bevel is
    c.set(Math.max(-H + R, Math.min(H - R, q.x)), Math.max(-H + R, Math.min(H - R, q.y)), Math.max(-H + R, Math.min(H - R, q.z))); q.sub(c); if (q.lengthSq() > 1e-9) q.normalize().multiplyScalar(R); q.add(c)
    if (front) {
      const d = H - Math.max(Math.abs(q.x), Math.abs(q.y)), groove = smooth(0.95, 1.12, d) * (1 - smooth(1.30, 1.50, d)), inner = smooth(1.30, 1.50, d)
      const x = Math.abs(Math.abs(q.x) - Math.abs(q.y)) * 0.7071, bar = (1 - smooth(0.14, 0.26, x)) * (1 - smooth(1.05, 1.3, Math.max(Math.abs(q.x), Math.abs(q.y))))
      q.z += -0.26 * groove + 0.10 * inner + 0.30 * Math.max(0, 1 - (q.x * q.x + q.y * q.y) / 5.2) * inner; void bar; more[i * 2] = groove
    }
    more[i * 2 + 1] = smooth(H - 0.42, H - 0.12, Math.max(Math.abs(q.x), Math.abs(q.y))) * smooth(H - 1.0, H - 0.5, q.z)
    p.setXYZ(i, q.x, q.y, q.z)
  }
  g.computeVertexNormals(); g.setAttribute('more', new BufferAttribute(more, 2)); return g
}
export interface Brick { at: P3; color: string; turn?: P3; size?: number; /** its own light: colour and strength over the whole face */ glow?: string; light?: number; /** the light in its pressed frame and along its edges */ rim?: number; rimColor?: string }
export function brickWall(set: Set, list: readonly Brick[]): InstancedMesh {
  const plain = set.mats.surface({ color: '#ffffff', rough: 0.5, detail: 'metal' }), m = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.34, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.09, envMap: plain.envMap, envMapIntensity: 0.55 })
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 more; attribute vec4 aGlow, aRim; varying vec2 vMore; varying vec4 vGlow, vRim; varying vec3 vP3, vW3;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMore = more; vGlow = aGlow; vRim = aRim; vP3 = position; vW3 = (instanceMatrix * vec4(position, 1.0)).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMore; varying vec4 vGlow, vRim; varying vec3 vP3, vW3; ' + FOIL_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = pow(diffuseColor.rgb, vec3(2.1)) * 0.66 * (1.0 - 0.45 * vMore.x);')
      .replace('#include <emissivemap_fragment>', `{ float f = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), mid = 1.0 - 0.55 * smoothstep(0.4, 3.4, length(vP3.xy));
        float ra = vRim.a > 9.0 ? vRim.a - 10.0 : vRim.a; vec3 film = cozmcFoil(vW3.x * 0.034 - vW3.y * 0.045 + 0.35 * (1.0 - f)); film = film * film * film * 1.2; vec3 rimC = vRim.a > 9.0 ? mix(vRim.rgb, film, 0.70) : vRim.rgb;
        totalEmissiveRadiance += diffuseColor.rgb * 0.05 + vGlow.rgb * vGlow.a * (0.45 + 0.75 * mid) + rimC * ra * (vMore.x * 1.1 + vMore.y * 0.8); }`)
  }
  m.customProgramCacheKey = () => 'cover brick'
  const g = brickShape(), k = new InstancedMesh(g, m, list.length), glow = new Float32Array(list.length * 4), rim = new Float32Array(list.length * 4), c = new Color(), q = new Quaternion(), bolts = new InstancedMesh(new CylinderGeometry(0.13, 0.17, 0.12, 18).rotateX(Math.PI / 2), set.mats.surface({ color: '#b9bcc2', rough: 0.28, metal: 0.9 }), list.length * 4), M = new Matrix4(), B = new Matrix4()
  list.forEach((b, i) => {
    q.set(0, 0, 0, 1); if (b.turn) q.setFromAxisAngle(new Vector3(...b.turn).normalize(), Math.hypot(...b.turn)); const s = b.size ?? 1; M.compose(new Vector3(...b.at), q, new Vector3(s, s, s)); k.setMatrixAt(i, M); const t = 0.93 + 0.14 * chance(i, 5); k.setColorAt(i, c.set(b.color).multiplyScalar(t))
    c.set(b.glow ?? '#000000'); glow.set([c.r, c.g, c.b, b.light ?? 0], i * 4); c.set(b.rimColor ?? b.color); rim.set([c.r, c.g, c.b, b.rim ?? 0], i * 4)
    for (let j = 0; j < 4; j++) bolts.setMatrixAt(i * 4 + j, B.makeTranslation((j & 1 ? 1 : -1) * 1.72, (j & 2 ? 1 : -1) * 1.72, 3.43).premultiply(M))
  })
  g.setAttribute('aGlow', new InstancedBufferAttribute(glow, 4)); g.setAttribute('aRim', new InstancedBufferAttribute(rim, 4)); for (const o of [k, bolts]) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; set.stage.add(o) } return k
}
/** Bits of foil and brick thrown out of the burst. */
export function shards(set: Set, at: P3, way: P3, n: number, far: [number, number], open: number, colors: readonly string[], size = 0.5, light = 1.2, seed = 0, clear?: (p: Vector3) => boolean): InstancedMesh {
  const m = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.22, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, envMap: set.mats.surface({ color: '#ffffff', rough: 0.5 }).envMap })
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${light.toFixed(3)};`) }; m.customProgramCacheKey = () => 'shard' + light
  const k = new InstancedMesh(new BoxGeometry(1, 1, 1), m, n), w = new Vector3(...way).normalize(), a = new Vector3(0.3, 1, 0.2).cross(w).normalize(), b = w.clone().cross(a), c = new Color(), h = (i: number, j: number) => chance(i + seed * 100, j)
  for (let i = 0; i < n; i++) { const t = h(i, 1) * 6.283, r = Math.sqrt(h(i, 2)) * open, d = w.clone().addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r).normalize().multiplyScalar(far[0] + (far[1] - far[0]) * h(i, 3) ** 1.3).add(new Vector3(...at)), s = clear?.(d) ? 1e-4 : size * (0.4 + 1.5 * h(i, 4) ** 2.5)
    k.setMatrixAt(i, new Matrix4().compose(d, new Quaternion(h(i, 5) - 0.5, h(i, 6) - 0.5, h(i, 7) - 0.5, h(i, 8) - 0.5).normalize(), new Vector3(s, s * (0.5 + 0.8 * h(i, 9)), s * (0.18 + 0.6 * h(i, 10))))); k.setColorAt(i, c.set(colors[Math.floor(h(i, 11) * colors.length)])) }
  k.castShadow = false; k.frustumCulled = false; set.stage.add(k); return k
}
/** The well: two steel rails with their bracing, a sill, and a dark glass back with the game's seams. x 0 to `wide`, floor at y 0, bricks' fronts at z 0. */
export function well(set: Set, wide: number, high: number): Group {
  const g = new Group(), steel = set.mats.surface({ color: '#2a2c36', rough: 0.42, metal: 0.75, detail: 'metal', world: true }), dark = set.mats.surface({ color: '#14151b', rough: 0.6, metal: 0.5, detail: 'metal', world: true })
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, m = steel) => { const b = new Mesh(new BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); return b }
  const bar = (a: P3, b: P3, r: number) => { const A = new Vector3(...a), B = new Vector3(...b), d = B.clone().sub(A), c = new Mesh(new CylinderGeometry(r, r, d.length(), 12), steel); c.position.copy(A).add(B).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()); c.castShadow = c.receiveShadow = true; g.add(c) }
  for (const s of [-1, 1]) { const x = s < 0 ? -1.3 : wide + 1.3, o = x + s * 6.6
    { const b = box(x, high / 2, -3.2, 2.0, high, 8.6), m = steel.clone(); (m as unknown as { envMapIntensity: number }).envMapIntensity = 0.12; m.color.set('#15161d'); b.material = m } box(o, high / 2, -3.2, 1.6, high, 6)
    for (let y = 0; y < high - 10; y += 10) { box((x + o) / 2, y, -3.2, 6, 1.2, 5); bar([x, y, 0], [o, y + 10, 0], 0.42); bar([o, y, -6], [x, y + 10, -6], 0.42); box(x, y + 5, 1.2, 2.6, 1.8, 0.7, dark) } }
  box(wide / 2, -1.2, -2.5, wide + 19, 2.4, 13); const glass = new Mesh(new BoxGeometry(wide, high, 0.3), new MeshBasicMaterial({ color: '#030308', transparent: true, opacity: 0.72, depthWrite: false })); glass.position.set(wide / 2, high / 2, -8.2); glass.renderOrder = -5; g.add(glass)
  const seam = new MeshBasicMaterial({ color: new Color('#3b2a66').multiplyScalar(0.30) }); for (let x = 0; x <= wide; x += 7) { const b = box(x, high / 2, -8, 0.10, high, 0.1); b.material = seam; b.castShadow = false } for (let y = 0; y <= high; y += 7) { const b = box(wide / 2, y, -8, wide, 0.10, 0.1); b.material = seam; b.castShadow = false }
  set.stage.add(g); return g
}
