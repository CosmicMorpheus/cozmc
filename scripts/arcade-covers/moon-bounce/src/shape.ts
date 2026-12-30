import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js'

/* Soft, padded shapes: say how far any point is from the surface (a signed distance), and get a smooth mesh. For gloves, creatures, puffs. */
export type V = [number, number, number]
export type Field = (x: number, y: number, z: number) => number
export const blend = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
export const carve = (a: number, b: number, k: number) => -blend(-a, b, k)
/** a rounded stick from a to b, r1 thick at a and r2 at b, fuller in its middle by `belly` */
export const stick = (a: V, b: V, r1: number, r2: number, belly = 0): Field => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], n = bx * bx + by * by + bz * bz || 1e-6; return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / n)); return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (r1 + (r2 - r1) * t + belly * 4 * t * (1 - t)) } }
export const ball = (c: V, r: number, sx = 1, sy = 1, sz = 1): Field => { const m = Math.min(sx, sy, sz); return (x, y, z) => (Math.hypot((x - c[0]) / sx, (y - c[1]) / sy, (z - c[2]) / sz) - r) * m }
export const box = (c: V, h: V, r: number): Field => (x, y, z) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r }

/** `cell`: how fine. `paint`: colour (0 to 1 each) and shade at a point of the surface. Shade in corners is worked out from the field itself. */
export function skin(f: Field, lo: V, hi: V, cell: number, paint?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => V): BufferGeometry {
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / cell) + 1), [X, Y, Z] = n, B = 6, d = new Float32Array(X * Y * Z).fill(9), at = (i: number, j: number, k: number) => i + X * (j + Y * k)
  const reach = cell * B * 0.95
  for (let k = 0; k < Z; k += B) for (let j = 0; j < Y; j += B) for (let i = 0; i < X; i += B) {
    const m = f(lo[0] + (i + B / 2) * cell, lo[1] + (j + B / 2) * cell, lo[2] + (k + B / 2) * cell); if (Math.abs(m) > reach * 1.15) { const s = m; for (let c = k; c < Math.min(Z, k + B); c++) for (let b = j; b < Math.min(Y, j + B); b++) for (let a = i; a < Math.min(X, i + B); a++) d[at(a, b, c)] = s; continue }
    for (let c = k; c < Math.min(Z, k + B); c++) for (let b = j; b < Math.min(Y, j + B); b++) for (let a = i; a < Math.min(X, i + B); a++) d[at(a, b, c)] = f(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell)
  }
  const pos: number[] = [], index: number[] = [], seen = new Map<number, number>(), E = [[0, 0, 0, 0], [1, 0, 0, 1], [0, 1, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0], [1, 0, 1, 1], [0, 1, 1, 0], [0, 0, 1, 1], [0, 0, 0, 2], [1, 0, 0, 2], [1, 1, 0, 2], [0, 1, 0, 2]]
  const v = (i: number, j: number, k: number, e: number) => { const [a, b, c, w] = E[e], p = at(i + a, j + b, k + c), key = p * 3 + w; let id = seen.get(key); if (id !== undefined) return id; const q = p + (w === 0 ? 1 : w === 1 ? X : X * Y), t = d[p] / (d[p] - d[q]); id = pos.length / 3; pos.push(lo[0] + (i + a + (w === 0 ? t : 0)) * cell, lo[1] + (j + b + (w === 1 ? t : 0)) * cell, lo[2] + (k + c + (w === 2 ? t : 0)) * cell); seen.set(key, id); return id }
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    const p = at(i, j, k), y = X, z = X * Y; let c = 0
    if (d[p] < 0) c |= 1; if (d[p + 1] < 0) c |= 2; if (d[p + 1 + y] < 0) c |= 4; if (d[p + y] < 0) c |= 8; if (d[p + z] < 0) c |= 16; if (d[p + 1 + z] < 0) c |= 32; if (d[p + 1 + y + z] < 0) c |= 64; if (d[p + y + z] < 0) c |= 128
    if (!edgeTable[c]) continue
    for (let t = c * 16; triTable[t] !== -1; t += 3) index.push(v(i, j, k, triTable[t]), v(i, j, k, triTable[t + 1]), v(i, j, k, triTable[t + 2]))
  }
  const m = pos.length / 3, nor = new Float32Array(m * 3), col = new Float32Array(m * 3), g = new Vector3(), e = cell * 0.7; let turn = 0
  for (let i = 0; i < m; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; g.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize(); g.toArray(nor, i * 3)
    let open = 0; for (const s of [0.12, 0.3, 0.6, 1.0]) open += Math.min(1, Math.max(0, f(x + g.x * s, y + g.y * s, z + g.z * s) / s)) * 0.25
    const c = paint?.(x, y, z, g.x, g.y, g.z) ?? [1, 1, 1], o = 0.25 + 0.75 * open ** 1.3; col[i * 3] = c[0] * o; col[i * 3 + 1] = c[1] * o; col[i * 3 + 2] = c[2] * o
  }
  const a = new Vector3(), b = new Vector3(), c = new Vector3(); for (let i = 0; i < Math.min(index.length, 3000); i += 3) { a.fromArray(pos, index[i] * 3); b.fromArray(pos, index[i + 1] * 3).sub(a); c.fromArray(pos, index[i + 2] * 3).sub(a); turn += b.cross(c).dot(a.fromArray(nor, index[i] * 3)) }
  if (turn < 0) for (let i = 0; i < index.length; i += 3) { const t = index[i]; index[i] = index[i + 1]; index[i + 1] = t }
  const out = new BufferGeometry(); out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); out.setAttribute('normal', new BufferAttribute(nor, 3)); out.setAttribute('color', new BufferAttribute(col, 3)); return out.setIndex(index)
}
