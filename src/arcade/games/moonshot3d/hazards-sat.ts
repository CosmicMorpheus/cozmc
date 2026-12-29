import { BufferAttribute, type BufferGeometry, BufferGeometry as Geometry, Mesh, Quaternion, SphereGeometry, Vector2, Vector3 } from 'three'
import type { Kit } from './contract'
import { KEPT_SUN, litBy } from '../../gfx/night'
import { type Painter, patched } from './hazards-bake'
import { bar, block, chance, join, type Look, type Point, settle, tint, turned } from './helpers'

/* ============================================================
   THE SATELLITE: a bus wrapped in crinkled gold foil, two folding
   wings of dark solar cells on yokes, a dish on a bent arm, thrusters,
   a star tracker, whip aerials and a boom with the warning lamp. It
   hangs turned a little, so that it has a near and a far side.
   One mesh; one sheet of pictures carries foil, cells, paint and metal.
   ============================================================ */

/* The sheet, 2 wide and 1 high: foil on the left half, then one solar panel, then paint (below) and bare metal (above). */
type Rect = readonly [number, number, number, number]
const CELLS: Rect = [0.503, 0.004, 0.747, 0.996], PAINT: Rect = [0.756, 0.01, 0.994, 0.49], BARE: Rect = [0.756, 0.51, 0.994, 0.99]
const SHEET = /* glsl */`
const float AT = 0.0015;
float creased(vec2 p, int s) {                                            // thin foil that has been folded, crushed and smoothed out again
  float h = 0.0, a = 1.0; vec3 q = vec3(p, 0.0); q.xy += 0.35 * vec2(n3(q * 0.7, s + 20), n3(q * 0.7 + 9.0, s + 21));
  for (int i = 0; i < 5; i++) { vec3 c = cell3(q, s + i); float k = c.y - c.x; h += a * ((c.z - 0.5) * 0.5 * smoothstep(0.0, 0.5, k) + 0.62 * c.x); q = q * 1.83 + 5.1; q.xy = mat2(0.8, -0.6, 0.6, 0.8) * q.xy; a *= 0.50; }
  return h;
}
float foilAt(vec2 p) { vec2 e = abs(fract(p * vec2(1.0, 1.0)) - 0.5); return creased(p * 5.0, 1) * 0.044 + 0.012 * fbm3(vec3(p * 2.0, 3.0), 3, 9); }
struct Look { vec3 c; float ao, rough, metal; vec3 n; };
Look look(vec2 uv) {
  Look o; o.ao = 1.0; o.n = vec3(0, 0, 1); o.metal = 1.0;
  if (uv.x < 0.5) {                                                       // foil
    vec2 p = uv * 2.0; p.y *= 0.5; p = vec2(uv.x * 2.0, uv.y); float h = foilAt(p);
    vec2 s = vec2(foilAt(p + vec2(AT, 0)) - foilAt(p - vec2(AT, 0)), foilAt(p + vec2(0, AT)) - foilAt(p - vec2(0, AT))) / (2.0 * AT);
    float l = length(s); s *= 1.15 / (1.0 + 0.55 * l);
    o.n = normalize(vec3(-s, 1.0)); float age = fbm3(vec3(p * 3.0, 1.0), 4, 30);
    o.c = mix(vec3(0.92, 0.56, 0.19), vec3(1.0, 0.74, 0.36), clamp(0.5 + age, 0.0, 1.0)); o.ao = clamp(0.35 + h * 9.0, 0.35, 1.0); o.rough = 0.20 + 0.20 * clamp(0.5 + age * 1.5, 0.0, 1.0);
    vec2 g = abs(fract(p * vec2(2.0, 2.0) + 0.5) - 0.5) / 2.0;            // strips of tape along the seams, with their stitches
    float strip = 1.0 - smoothstep(0.011, 0.013, min(g.x, g.y)); o.n = normalize(mix(o.n, vec3(0, 0, 1), strip * 0.55)); o.rough = mix(o.rough, 0.42, strip); o.c *= 1.0 - 0.28 * strip;
    float edge = smoothstep(0.009, 0.0125, min(g.x, g.y)) * (1.0 - smoothstep(0.0125, 0.02, min(g.x, g.y))); o.ao *= 1.0 - 0.5 * edge;
  } else if (uv.x < 0.75) {                                               // solar panel, 4 cells by 8
    vec2 p = vec2((uv.x - 0.5) * 4.0, uv.y), g = p * vec2(4.0, 8.0), id = floor(g), f = abs(fract(g) - 0.5); vec3 r = h3(ivec3(id, 3), 5);
    float cell = (1.0 - smoothstep(0.468, 0.478, max(f.x, f.y))) * (1.0 - smoothstep(0.865, 0.88, f.x + f.y));
    float wire = max(1.0 - smoothstep(0.012, 0.022, abs(abs(fract(g.x) - 0.5) - 0.17)), 0.45 * (1.0 - smoothstep(0.05, 0.12, abs(fract(fract(g.y) * 14.0) - 0.5)))) * cell;
    vec3 blue = mix(vec3(0.014, 0.036, 0.125), vec3(0.018, 0.055, 0.19), r.x) * (0.55 + 0.4 * fbm3(vec3(p * vec2(1.5, 3.0), 1.0), 3, 7));
    o.c = mix(vec3(0.24, 0.25, 0.28), blue, cell); o.c = mix(o.c, vec3(0.20, 0.23, 0.32), wire * 0.35); o.rough = mix(0.55, 0.14 + 0.08 * r.y, cell); o.metal = mix(0.2, 0.55, cell);
    o.n = normalize(vec3((r.yz - 0.5) * 0.09, 1.0)); float rim = step(p.x, 0.02) + step(0.98, p.x) + step(p.y, 0.01) + step(0.99, p.y); if (rim > 0.0) { o.c = vec3(0.50); o.rough = 0.4; o.metal = 0.8; o.n = vec3(0, 0, 1); }
  } else {
    vec2 p = vec2((uv.x - 0.75) * 4.0, fract(uv.y * 2.0)); float worn = fbm3(vec3(p * 5.0, 2.0), 5, 40), grime = fbm3(vec3(p * vec2(14.0, 2.5), 5.0), 4, 46);
    vec2 g = p * 4.0, f = fract(g); float seam = 1.0 - smoothstep(0.012, 0.03, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))); vec2 k = abs(f - 0.5); float bolt = 1.0 - smoothstep(0.022, 0.034, length(k - 0.42));
    float cut = smoothstep(0.24, 0.27, worn + 0.5 * seam * 0.4);
    if (uv.y < 0.5) { o.c = vec3(0.90, 0.90, 0.88) * (0.86 + 0.28 * worn + 0.12 * grime); o.c = mix(o.c, vec3(0.46, 0.45, 0.44), cut); o.rough = mix(0.55 + 0.25 * worn, 0.35, cut); o.metal = cut; }
    else { o.c = vec3(0.80 + 0.22 * worn); o.rough = 0.62 + 0.55 * grime; }
    o.c *= 1.0 - 0.6 * seam; o.ao = 1.0 - 0.55 * seam; o.c *= 1.0 - 0.35 * bolt; o.n = normalize(vec3((k - 0.42) * sign(f - 0.5) * bolt * 14.0 + vec2(grime) * 0.05, 1.0));
  }
  return o;
}`
const PAINTS = [
  'vec4 paint(vec2 uv) { return vec4(clamp(look(uv).c, 0.0, 1.0), 1.0); }',
  'vec4 paint(vec2 uv) { return vec4(look(uv).n * 0.5 + 0.5, 1.0); }',
  'vec4 paint(vec2 uv) { Look o = look(uv); return vec4(o.ao, clamp(o.rough, 0.0, 1.0), o.metal, 1.0); }',
]

/* finish: how rough and how metal (times the sheet's), light of its own, how much of the sheet's relief shows */
const GOLD: Look = { c: '#ffffff', r: 1, m: 1 }, WHITE: Look = { c: '#ffffff', r: 1, m: 1 }, STEEL: Look = { c: '#aeb4bd', r: 0.62, m: 1 }, DARK: Look = { c: '#26282d', r: 0.8, m: 0.6 }, BLACK: Look = { c: '#0c0d10', r: 0.5, m: 0.2 }, PANEL: Look = { c: '#ffffff', r: 1, m: 1 }
/** Lay a shape's own 0 to 1 picture coordinates into one part of the sheet. */
function on(g: BufferGeometry, [a, b, c, d]: Rect, k = 1, mirror = false): BufferGeometry {
  const uv = g.attributes.uv, f = (v: number) => { v *= k; v -= Math.floor(v / 2) * 2; return v > 1 ? 2 - v : v }
  for (let i = 0; i < uv.count; i++) uv.setXY(i, a + (c - a) * f(mirror ? 1 - uv.getX(i) : uv.getX(i)), b + (d - b) * f(uv.getY(i)))
  return g
}
/** The bus: a box whose foil bags out between its seams. */
function bus(w: number, h: number, d: number, n: number): BufferGeometry {
  const at: number[] = [], uv: number[] = [], index: number[] = [], half = [w / 2, h / 2, d / 2]
  for (let f = 0; f < 6; f++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 - 1, b = (j / n) * 2 - 1, v = [[1, b, -a], [-1, b, a], [a, 1, -b], [a, -1, b], [a, b, 1], [-a, b, -1]][f], o = f * (n + 1) ** 2 + j * (n + 1) + i, u = o + n + 1
    const inner = Math.max(0, 1 - Math.abs(a) ** 6) * Math.max(0, 1 - Math.abs(b) ** 6), bag = inner * (0.05 + 0.17 * chance(o * 1.7)), axis = [0, 0, 1, 1, 2, 2][f], edge = Math.max(Math.abs(a), Math.abs(b)) > 0.99 ? 0.94 : 1
    at.push(...v.map((q, k) => q * half[k] * (k === axis ? edge : 1) + (k === axis ? Math.sign(q) * bag : 0)))
    uv.push((0.03 + [0.31, 0.02, 0.36, 0.1, 0.0, 0.2][f] + 0.6 * (i / n)) * 0.5, 0.02 + [0.02, 0.3, 0.36, 0.1, 0.18, 0.3][f] + 0.6 * (j / n))
    if (i < n && j < n) index.push(...((i + j) % 2 ? [o, o + 1, u + 1, o, u + 1, u] : [o, o + 1, u, o + 1, u + 1, u]))
  }
  const g = new Geometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(index); g.computeVertexNormals()
  return g
}
const aim = (g: BufferGeometry, x: number, y: number, z: number) => g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(x, y, z).normalize()))
/** A flat plate with its picture on the front, frame and back in bare metal. */
function plate(w: number, h: number, look: Look, rect: Rect, mirror = false): BufferGeometry[] {
  const n = 1, at: number[] = [], uv: number[] = []
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { at.push((i / n - 0.5) * w, (j / n - 0.5) * h, 0.075); uv.push(i / n, j / n) }
  const g = new Geometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex([0, 1, 3, 0, 3, 2]); g.computeVertexNormals()
  return [tint(on(g, rect, 1, mirror), look), tint(on(block(w + 0.05, h + 0.05, 0.13, 0.04), BARE), STEEL)]
}
function model(hi: boolean, low: boolean): BufferGeometry {
  const list: BufferGeometry[] = [], n = hi ? 12 : low ? 6 : 8, metal = (g: BufferGeometry, look = STEEL, k = 0.35) => { list.push(tint(on(g, BARE, k), look)) }, white = (g: BufferGeometry, look = WHITE, k = 1) => { list.push(tint(on(g, PAINT, k), look)) }
  list.push(tint(bus(3.7, 4.5, 3.5, hi ? 7 : low ? 3 : 5), GOLD))
  // corner posts, and the bare rings the foil is tied to
  for (const y of [-2.32, 2.32]) metal(block(3.72, 0.2, 3.52, 0.05).translate(0, y, 0), { ...STEEL, c: '#8d9299' })
  // a white cooling panel with slats and a hatch, on the front; the near side has another
  white(block(1.75, 2.1, 0.16, 0.05).translate(0.62, 0.72, 1.98))
  if (!low) for (let i = 0; i < 6; i++) metal(block(1.5, 0.07, 0.12, 0.03, true).rotateX(0.5).translate(0.62, -0.1 + i * 0.33, 2.09), { ...STEEL, c: '#d9dbdf' })
  white(block(0.16, 2.6, 2.1, 0.05).translate(1.98, 0.1, 0.1))
  // star tracker: a black hood that looks out, and a small instrument box
  metal(aim(turned([[0.36, 0], [0.36, 0.75], [0.5, 0.95], [0.44, 0.95], [0.3, 0.5], [0, 0.5]], n), -0.35, 0.25, 1).translate(-0.95, 1.2, 1.7), DARK)
  metal(block(1.1, 0.8, 0.5, 0.07).translate(-0.85, -0.55, 2.0), { ...DARK, c: '#3a3d44' }); metal(turned([[0, 0], [0.22, 0], [0.22, 0.2], [0.14, 0.22], [0.12, 0.05]], n).rotateX(Math.PI / 2).translate(-0.62, -0.5, 2.24), BLACK)
  list.push(tint(on(block(0.5, 0.16, 0.06, 0.02, true).translate(-1.1, -0.42, 2.27), PAINT), { c: '#c8371e', r: 0.8, m: 0.1 }))
  // wings
  for (const s of [-1, 1]) {
    const wing: BufferGeometry[] = []
    const rod = (a: Point, b: Point, r = 0.075) => wing.push(tint(on(bar([a, b], r, 1, hi ? 6 : 4), BARE, 0.3), STEEL))
    rod([s * 1.7, 0, 0], [s * 2.35, 0, 0], 0.17); rod([s * 2.3, 0, 0], [s * 2.95, 1.55, 0]); rod([s * 2.3, 0, 0], [s * 2.95, -1.55, 0]); rod([s * 2.93, -1.9, 0], [s * 2.93, 1.9, 0], 0.06)
    for (let i = 0; i < 2; i++) {
      wing.push(...plate(1.92, 5.3, PANEL, CELLS, s < 0).map(g => g.translate(s * (4.02 + i * 2.06), 0, 0)))
      if (i) for (const y of [-1.7, 0, 1.7]) wing.push(tint(on(block(0.24, 0.3, 0.2, 0.05, true).translate(s * 5.05, y, 0.04), BARE, 0.3), STEEL))
    }
    list.push(...wing.map(g => g.rotateX(-0.30)))
  }
  // dish on a bent arm, seen from the side it listens with
  const face = new Vector3(-0.48, 0.02, 0.88).normalize(), at = new Vector3(-0.35, -4.45, 1.35)
  metal(bar([[0, -2.2, 0], [0.1, -3.2, -0.2], [0.05, -4.1, 0.55], [at.x + 0.08, at.y + 0.05, at.z - 0.2]], 0.17, hi ? 8 : 5, 6), DARK)
  const bowl = (flip: number) => { const p: [number, number][] = [[0, 0], [0.8, 0.09], [1.5, 0.32], [2.05, 0.62], [2.38, 0.86]]; if (flip) p.reverse(); return turned(p.map(([r, y]) => [r, y - flip * 0.07]), hi ? 28 : low ? 14 : 20) }
  for (const f of [0, 1]) { const g = bowl(f); list.push(tint(on(aim(g, face.x, face.y, face.z).translate(at.x, at.y, at.z), PAINT, f ? 0.5 : 1), f ? { ...WHITE, c: '#8a8d92' } : WHITE, f ? undefined : (x, y, z) => 1.0 + 0.35 * Math.min(1, new Vector3(x, y, z).sub(at).length() / 2))) }
  metal(aim(turned([[2.36, 0.83], [2.46, 0.86], [2.38, 0.92]], hi ? 28 : low ? 14 : 20), face.x, face.y, face.z).translate(at.x, at.y, at.z), STEEL)
  const tip = at.clone().addScaledVector(face, 1.75), spin = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), face)
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, q = new Vector3(Math.cos(a) * 1.75, 0.45, Math.sin(a) * 1.75).applyQuaternion(spin).add(at); metal(bar([[q.x, q.y, q.z], [tip.x, tip.y, tip.z]], 0.045, 1, 4)) }
  metal(aim(turned([[0, 1.45], [0.2, 1.5], [0.3, 1.8], [0.12, 1.95], [0, 1.95]], n), face.x, face.y, face.z).translate(at.x, at.y, at.z), DARK)
  // thrusters underneath, and a cluster on the shoulder
  for (const [x, z] of [[1.35, 1.2], [1.35, -1.2], [-1.35, -1.2]]) metal(turned([[0.1, -3.05], [0.36, -3.05], [0.2, -2.6], [0.14, -2.3]], n).translate(x, 0, z), { ...DARK, c: '#4a4642' }, 0.6)
  metal(block(0.5, 0.5, 0.5, 0.06).translate(1.7, 2.5, 1.35), DARK); for (const [x, y, z] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) metal(aim(turned([[0.05, 0], [0.17, 0.38], [0.13, 0.38]], hi ? 8 : 6), x, y, z).translate(1.7 + x * 0.25, 2.5 + y * 0.25, 1.35 + z * 0.25), STEEL)
  // boom with the lamp, and two whips
  metal(turned([[0.42, 2.3], [0.42, 2.5], [0.2, 2.62], [0.1, 2.9], [0.075, 6.15], [0.3, 6.2], [0.3, 6.32], [0, 6.32]], hi ? 8 : 6)); for (const y of [3.6, 4.9]) metal(turned([[0.075, y - 0.08], [0.16, y - 0.05], [0.16, y + 0.05], [0.075, y + 0.08]], 6), DARK)
  metal(bar([[-1.6, 2.3, -1.2], [-2.6, 4.7, -1.5]], (u: number) => 0.055 * (1 - u * 0.6), 2, 4)); metal(bar([[-1.6, 2.3, -1.2], [-1.4, 3.9, -2.4]], 0.045, 1, 4))
  // foil brackets where the wings leave the bus
  for (const s of [-1, 1]) metal(turned([[0.55, 0], [0.5, 0.18], [0.24, 0.22]], n).rotateZ(-s * Math.PI / 2).translate(s * 1.88, 0, 0), DARK)
  return settle(join(list), [[0, 0, 0, 2.0], [at.x, at.y, at.z, 0.7]])
}

export function createSatellites({ mats, tier }: Kit, p: Painter) {
  const hi = tier.triangles > 30_000, low = tier.textures < 512, k = hi ? 384 : low ? 256 : 208, sheets = PAINTS.map((t, i) => p.flat(`hazard/sat/sheet${i}`, k * 2, k, SHEET + t)), g = model(hi, low)
  const look = patched(mats.surface({ color: '#ffffff', rough: 1, metal: 1, vertexColors: true }), 'satellite', {}, { common: '@\nattribute vec4 finish; varying vec4 vFinish;', begin_vertex: '@\nvFinish = finish;' }, {
    common: '@\nvarying vec4 vFinish;',
    roughnessmap_fragment: '@\nroughnessFactor = max(0.13, roughnessFactor * vFinish.x);', metalnessmap_fragment: '@\nmetalnessFactor *= vFinish.y;', lights_fragment_begin: litBy(`${KEPT_SUN} * 1.25`),
    emissivemap_fragment: '@\ntotalEmissiveRadiance += vColor.rgb * vFinish.z + vec3(0.80, 0.90, 1.0) * (0.035 + 0.95 * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0));',      // the rock's cool white edge, and a little more light than before the night: the sky behind it is no longer black
  })
  look.map = sheets[0].texture; look.normalMap = sheets[1].texture; look.normalScale = new Vector2(1.7, 1.7); look.aoMap = look.roughnessMap = look.metalnessMap = sheets[2].texture
  const bulb = tint(on(new SphereGeometry(0.42, 10, 8), BARE), { c: '#ff1408', r: 0.3, m: 0, g: 3 }), dark = tint(on(new SphereGeometry(0.42, 10, 8), BARE), { c: '#4a0d0a', r: 0.3, m: 0 })
  return {
    make: () => { const m = new Mesh(g, look), lamp = new Mesh(bulb, look); lamp.position.y = 6.6; m.add(lamp); return m },
    lamp(m: Mesh, lit: boolean) { (m.children[0] as Mesh).geometry = lit ? bulb : dark },
    dispose() { for (const o of [g, bulb, dark, look, ...sheets]) o.dispose() },
  }
}
