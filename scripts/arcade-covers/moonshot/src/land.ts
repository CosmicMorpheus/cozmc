import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three'
import { chance, fbm, smooth, vn } from './noise'
import { tube, TUBE } from './neon'
import type { P3, Set } from './studio'

/* THE MOON AFTER DARK: black soil with craters and stones under the games' phosphor grid, and violet mountains with the games' neon line along their crests. */
export interface Ground { size?: number; /** units between two lines of the grid (the games: 14) */ grid?: number; light?: number; /** the middle of the near part, where the soil is finest */ at?: [number, number]; color?: string; /** how far the grid is seen */ far?: number; bumps?: number }
export function createGround(set: Set, o: Ground = {}): Mesh {
  const size = o.size ?? 1600, n = 420, [cx, cz] = o.at ?? [0, 0], g = new PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2), p = g.getAttribute('position')
  const pits = Array.from({ length: 70 }, (_, i) => { const r = 2 + 13 * chance(i, 3) ** 3, a = chance(i, 1) * 6.28, d = 14 + 260 * chance(i, 2) ** 1.4; return [cx + Math.cos(a) * d, cz + Math.sin(a) * d, r] })
  for (let i = 0; i < p.count; i++) {                                      // finer near the middle
    const sx = p.getX(i), sz = p.getZ(i), x = cx + Math.sign(sx) * Math.abs(sx) ** 2.4 * size / 2, z = cz + Math.sign(sz) * Math.abs(sz) ** 2.4 * size / 2
    let y = (fbm(x * 0.02, z * 0.02, 1, 4) - 0.47) * 5 + (fbm(x * 0.16, z * 0.16, 5, 4) - 0.47) * 1.3 * (o.bumps ?? 1)
    for (const [a, b, r] of pits) { const d = Math.hypot(x - a, z - b) / r; if (d < 2.2) y += r * (d < 1 ? -0.20 * (1 - d * d) + 0.05 * d ** 4 : 0.05 * Math.exp(-(((d - 1) / 0.35) ** 2))) }
    p.setXYZ(i, x, y, z)
  }
  g.computeVertexNormals(); const uv = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 26, p.getZ(i) / 26)
  const base = set.mats.surface({ color: o.color ?? '#2c2838', rough: 1, detail: 'soil', world: true, normal: 1.3 }), m = base.clone() as MeshStandardMaterial; m.clippingPlanes = null; m.envMapIntensity = 0.15
  const u = { uGrid: { value: o.grid ?? 14 }, uLine: { value: new Color(TUBE.green).multiplyScalar(o.light ?? 1.5) }, uFar: { value: o.far ?? 260 } }
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt3;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt3 = position;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt3; uniform float uGrid, uFar; uniform vec3 uLine;').replace('#include <emissivemap_fragment>', `{ vec2 c = vAt3.xz / uGrid, w = max(fwidth(c), vec2(1e-5)), d = abs(fract(c + 0.5) - 0.5), k = smoothstep(max(vec2(0.011), w * 0.9), max(vec2(0.004), w * 0.2), d) * min(vec2(1.0), 0.016 / w + 0.30), h = exp(-d * 13.0); float away = length(vAt3 - cameraPosition);
      totalEmissiveRadiance += uLine * (max(k.x, k.y) * 1.6 + 0.035 * max(h.x, h.y)) * exp(-away * away / (uFar * uFar)); }`) }
  m.customProgramCacheKey = () => 'cover ground'
  const mesh = new Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = false; set.stage.add(mesh); return mesh
}
export const groundY = (x: number, z: number, bumps = 1) => (fbm(x * 0.02, z * 0.02, 1, 4) - 0.47) * 5 + (fbm(x * 0.16, z * 0.16, 5, 4) - 0.47) * 1.3 * bumps

/** Stones of the moon, half in the soil. */
export function createStones(set: Set, list: readonly { at: [number, number]; r: number }[], color = '#37324a') {
  const m = set.mats.surface({ color, rough: 0.95, detail: 'rock', world: true, normal: 1.2, repeat: 1 }).clone() as MeshStandardMaterial; m.envMapIntensity = 0.2
  list.forEach(({ at: [x, z], r }, i) => { const g = new PlaneGeometry(1, 1, 60, 40), p = g.getAttribute('position'); for (let k = 0; k < p.count; k++) { const a = (p.getX(k) + 0.5) * 6.2831853, b = (p.getY(k) + 0.5) * Math.PI, X = Math.sin(b) * Math.cos(a), Y = -Math.cos(b), Z = -Math.sin(b) * Math.sin(a), q = r * (0.72 + 0.62 * fbm(X * 1.3 + i * 9, Y * 1.3, Z * 1.3, 4) - 0.10 * Math.abs(vn(X * 2.4 + i, Y * 2.4 + 7, Z * 2.4) - 0.5)); p.setXYZ(k, X * q * 1.15, Y * q * 0.75, Z * q) } g.computeVertexNormals(); const s = new Mesh(g, m); s.position.set(x, groundY(x, z) + r * 0.18, z); s.castShadow = s.receiveShadow = true; set.stage.add(s) })
}

export interface Range { /** how far away along -z, from x0 to x1 */ z: number; x: [number, number]; high: number; /** 0 to 9: another mountain */ seed?: number; light?: number; /** the crest's height by hand: x to a share of `high` */ shape?: (x: number) => number; line?: string; color?: string; wide?: number }
export function createRange(set: Set, o: Range): Group {
  const nx = 520, nz = 120, deep = o.high * 3.2, seed = (o.seed ?? 0) * 31.7, pos = new Float32Array((nx + 1) * (nz + 1) * 3), uv = new Float32Array((nx + 1) * (nz + 1) * 2), index: number[] = [], [x0, x1] = o.x, k = 1 / o.high
  const crest = (x: number) => (o.shape?.(x) ?? 1) * (0.42 + 0.95 * Math.max(0, fbm(x * k * 0.55 + seed, 3, 0, 3) - 0.28) + 0.22 * (0.5 - Math.abs(vn(x * k * 1.9 + seed, 8) - 0.5)) + 0.07 * (fbm(x * k * 6 + seed, 5, 0, 3) - 0.5)), wander = (x: number) => (vn(x * k * 0.7 + seed, 20) - 0.5) * o.high * 0.9
  const at = (x: number, t: number) => {                                   // t: -1 the foot in front, 0 the crest, 1 behind
    const c = crest(x) * o.high, a = Math.abs(t), z = o.z + wander(x) - t * deep * (t < 0 ? 0.6 : 0.4), slope = (1 - a) ** 1.25, rib = 1 - Math.abs(2 * vn(x * k * 2.6 + seed + t * 0.9, z * k * 1.2, 4) - 1), rough = (fbm(x * k * 5 + seed, z * k * 5, 2, 4) - 0.5)
    return [x, c * slope + (rib - 0.6) * o.high * 0.24 * a * (1 - a) * 2.6 + rough * o.high * 0.16 * Math.min(1, a * 5) * (1 - a) - 1.5, z] as const
  }
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const q = at(x0 + (x1 - x0) * i / nx, j / nz * 1.5 - 1), v = j * (nx + 1) + i; pos.set(q, v * 3); uv.set([q[0] * k * 3, (q[1] - q[2]) * k * 3], v * 2); if (i < nx && j < nz) index.push(v, v + 1, v + nx + 1, v + 1, v + nx + 2, v + nx + 1) }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals()
  const m = set.mats.surface({ color: o.color ?? '#2f2650', rough: 0.92, detail: 'rock', world: true, normal: 0.9, repeat: 1 }).clone() as MeshStandardMaterial; m.side = DoubleSide; m.envMapIntensity = 0.25; const mesh = new Mesh(g, m); mesh.receiveShadow = false; mesh.castShadow = false
  const line: P3[] = []; for (let i = 0; i <= 260; i++) { const x = x0 + (x1 - x0) * i / 260, q = at(x, 0); line.push([q[0], q[1] + (o.wide ?? 0.5) * 0.5, q[2]]) }
  const all = new Group(); all.add(mesh, tube(line, o.line ?? TUBE.violet, o.wide ?? 0.5, o.light ?? 2.2)); set.stage.add(all); return all
}
void smooth
