import { BufferAttribute, BufferGeometry, Mesh, type MeshDepthMaterial, type MeshStandardMaterial } from 'three'
import { map, type Painter, patched, shadowOf } from './hazards-bake'
import type { Kit } from './contract'
import { litBy } from '../../gfx/night'

/* ============================================================
   FLOATING ROCKS: small asteroids. Broken flat faces, worn craters
   with raised rims, cracks, boulders and grit, with grey dust lying
   in the hollows. The outline stays within 0.4 of the radius 5 that
   the game tests.
   ============================================================ */

/** A ball made from a cube: even triangles, no poles. n = steps along each edge of the cube; `lean` pulls its corners towards the camera. */
export function ball(n: number, lean = 0): BufferGeometry {
  const at: number[] = [], index: number[] = []
  for (let f = 0; f < 6; f++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const a = Math.tan((i / n - 0.5) * Math.PI / 2), b = Math.tan((j / n - 0.5) * Math.PI / 2)
    const v = [[1, b, -a], [-1, b, a], [a, 1, -b], [a, -1, b], [a, b, 1], [-a, b, -1]][f], l = Math.hypot(...v), w = [v[0] / l, v[1] / l, v[2] / l + lean], k = Math.hypot(...w)
    at.push(w[0] / k, w[1] / k, w[2] / k)
    if (i < n && j < n) { const o = f * (n + 1) ** 2 + j * (n + 1) + i, u = o + n + 1; index.push(...((i + j) % 2 ? [o, o + 1, u + 1, o, u + 1, u] : [o, o + 1, u, o + 1, u + 1, u])) }
  }
  const g = new BufferGeometry(), p = new Float32Array(at)
  g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('normal', new BufferAttribute(p, 3)); g.setIndex(index)
  return g
}

/* Distances here are in rock sizes: 1 = 5 units. Heights stay between 0.88 and 1.10; the picture's alpha holds 0.80 to 1.16. */
const SHAPE = /* glsl */`
uniform float seed;
/** Craters at one size. x: height, y: how deep inside one we are (0 to 1), z: on a rim */
vec3 craters(vec3 d, float scale, float share, int s) {
  vec3 p = d * scale + seed * 3.7; ivec3 c = ivec3(floor(p)); vec3 o = vec3(0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 k = c + ivec3(x, y, z); vec3 r = h3(k, s), q = h3(k, s + 50); if (q.x > share) continue;
    vec3 at = vec3(k) + 0.2 + 0.6 * r - seed * 3.7; float off = length(at); if (abs(off - scale) > 0.5) continue;
    float size = mix(0.24, 0.66, q.y * q.y), e = distance(at / off * scale, d * scale) / size; if (e > 1.7) continue;
    float worn = mix(0.55, 1.0, q.z), bowl = 1.0 - smoothstep(0.0, 1.0, e);
    o.x += size / scale * worn * (-0.42 * (1.0 - e * e) * step(e, 1.0) + 0.13 * exp(-sq((e - 1.03) / 0.17)));
    o.y = max(o.y, bowl * worn); o.z = max(o.z, worn * exp(-sq((e - 1.03) / 0.15)));
  }
  o.x = clamp(o.x, -0.20 / scale, 0.055 / scale);                         // craters that overlap don't add up to a pit or a spike
  return o;
}
float height(vec3 d, bool fine, out vec3 mark) {
  vec3 w = d + 0.10 * vec3(n3(d * 2.1 + seed, 1), n3(d * 2.1 + seed, 2), n3(d * 2.1 + seed, 3));
  vec3 axes = vec3(1.09, 0.985, 1.02) + 0.03 * sin(seed * vec3(1.0, 2.0, 3.0));
  float h = (1.02 + 0.16 * n3(w * 1.5 + seed * 5.0, 4)) / length(w / axes);
  for (int i = 0; i < 9; i++) {                                           // broken faces: flat cuts, a little rounded where they meet
    vec3 r = h3(ivec3(i, int(seed * 10.0), 5), 6), n = normalize(r - 0.5); float k = dot(w, n);
    if (k > 0.35) h = smin(h, (0.885 + 0.10 * h3(ivec3(i, int(seed * 10.0), 9), 7).x + 0.035 * n3(w * 3.3 + float(i) * 5.0, 8)) / k, 0.05);
  }
  vec3 a = craters(normalize(w), 1.5, 0.62, 11), b = craters(normalize(w), 3.4, 0.55, 12);
  h += a.x * 0.80 + b.x * 0.95;
  mark = vec3(max(a.y, b.y * 0.8), max(a.z, b.z), 0.0);
  float ridge = 1.0 - abs(n3(w * 2.6 + 7.0, 21)) * 2.6; ridge = smoothstep(0.90, 1.0, ridge) * smoothstep(0.05, 0.3, n3(w * 1.7 + 3.0, 22));   // cracks, here and there
  h -= 0.007 * ridge; mark.z = ridge;
  h = 0.995 + (h - 0.995) / sqrt(1.0 + sq((h - 0.995) / 0.115));          // keeps to the outline the game tests
  if (fine) {
    vec3 c = craters(d, 8.0, 0.40, 13); mark.x = max(mark.x, c.y * 0.6); mark.y = max(mark.y, c.z * 0.7);
    float smooth_ = smoothstep(0.25, 0.7, max(a.y, b.y)), chunk = 1.0 - smoothstep(0.0, 0.62, cell3(d * 11.0, 31).x), grit = 1.0 - smoothstep(0.0, 0.7, cell3(d * 27.0, 32).x);
    h += c.x + (1.0 - 0.75 * smooth_) * (0.030 * chunk * chunk * step(0.55, cell3(d * 11.0, 31).z) + 0.0055 * grit + 0.045 * abs(n3(w * 5.5, 33)) + 0.026 * abs(n3(w * 12.0, 34)) + 0.012 * abs(n3(d * 26.0, 36)) + 0.005 * n3(d * 52.0, 35));
  }
  return h - 0.004;
}`
const SURFACE = SHAPE + /* glsl */`
vec4 paint(vec3 d) {
  vec3 m, s = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), t = cross(d, s); const float e = 0.0045;
  float h = height(d, true, m), hs = height(normalize(d + s * e), true, m) - height(normalize(d - s * e), true, m), ht = height(normalize(d + t * e), true, m) - height(normalize(d - t * e), true, m);
  return vec4(normalize(d * h - (s * hs + t * ht) / (2.0 * e)) * 0.5 + 0.5, clamp((h - 0.80) / 0.36, 0.0, 1.0));
}`
/** r: shade of the stone, g: light that reaches the hollows, b: dust, a: rust */
const STAIN = SHAPE + /* glsl */`
vec4 paint(vec3 d) {
  vec3 m, z, s = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), t = cross(d, s);
  float h = height(d, true, m), low = 0.0, wide = 0.0;
  for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; vec3 o = cos(a) * s + sin(a) * t; low += height(normalize(d + o * 0.045), true, z) - h; wide += height(normalize(d + o * 0.17), false, z) - h; }
  low /= 6.0; wide /= 6.0;
  float light = clamp(1.0 - max(0.0, low) * 17.0 - max(0.0, wide) * 5.0, 0.15, 1.0);
  float tone = 0.44 + 1.05 * fbm3(d * 1.7 + seed, 5, 41) + 0.35 * fbm3(d * 13.0, 3, 45) + 0.05 * m.y - 0.10 * m.x - 0.12 * m.z - clamp(low * 9.0, -0.2, 0.3);
  float dust = clamp(0.35 + max(wide, 0.0) * 14.0 + 0.9 * fbm3(d * 3.1 + 4.0, 3, 51) + 0.35 * m.x, 0.0, 1.0);
  return vec4(clamp(tone, 0.0, 1.0), light, dust, clamp(0.35 + 1.3 * fbm3(d * 1.9 + seed * 2.0, 4, 61), 0.0, 1.0));
}`

/* Read a hair to the side: some graphics cards go wrong exactly on the edges and corners of a cube picture. */
const RAISE = 'transformed = normalize(position) * 5.0 * (0.80 + 0.36 * textureLod(uForm, normalize(position + vec3(0.011, 0.017, 0.023)), 2.6).a);'
export function createRocks({ mats, tier, gl: _ }: Kit, p: Painter) {
  const hi = tier.triangles > 30_000, low = tier.textures < 512, g = ball(hi ? 11 : low ? 6 : 7), looks: MeshStandardMaterial[] = [], shades: MeshDepthMaterial[] = [], pictures: { dispose(): void }[] = []
  const base = mats.surface({ color: '#ffffff', rough: 1 })
  for (let i = 0; i < 4; i++) {
    const seed = { seed: { value: [1.3, 2.9, 4.1, 7.7][i] } }, form = p.cube(`hazard/rock${i}/form`, hi ? 192 : low ? 96 : 128, SURFACE, seed), stain = p.cube(`hazard/rock${i}/stain`, hi ? 128 : low ? 48 : 64, STAIN, seed)
    const u = { uForm: map(form), uStain: map(stain) }, common = '@\nuniform highp samplerCube uForm; varying vec3 vDir;'
    looks.push(patched(base, 'rock', u, { common, begin_vertex: `@\nvDir = position; ${RAISE}` }, {
      common: '@\nuniform highp samplerCube uForm, uStain; uniform mat3 normalMatrix; varying vec3 vDir;',
      map_fragment: `vec4 stain = textureCube(uStain, vDir); vec3 stone = mix(vec3(0.036, 0.032, 0.030), vec3(0.40, 0.365, 0.335), stain.r);
        stone *= mix(vec3(1.0), vec3(1.12, 0.96, 0.84), stain.a); diffuseColor.rgb = mix(stone, vec3(0.31, 0.30, 0.295), stain.b * 0.42) * mix(0.55, 1.0, stain.g);`,
      roughnessmap_fragment: 'float roughnessFactor = mix(0.72, 0.98, stain.b);',
      normal_fragment_maps: 'normal = normalize(normalMatrix * (textureCube(uForm, vDir).xyz * 2.0 - 1.0));',
      lights_fragment_begin: litBy(),
      // a cool white edge all the way round: a grey stone would sink into the neon sky. White is what knocks you about; red is what ends a run
      emissivemap_fragment: '@\n{ float edge_ = pow(1.0 - saturate(dot(normalize(mix(normal, normalize(normalMatrix * vDir), 0.6)), normalize(vViewPosition))), 2.4); totalEmissiveRadiance += vec3(0.80, 0.90, 1.0) * edge_ * 0.80; }',
      aomap_fragment: 'reflectedLight.indirectDiffuse *= stain.g * 0.42; reflectedLight.indirectSpecular *= stain.g * stain.g; reflectedLight.directDiffuse *= mix(0.45, 1.0, smoothstep(0.1, 0.8, stain.g)); reflectedLight.directSpecular *= stain.g;',
    }))
    shades.push(shadowOf('rock', u, { common, begin_vertex: `@\n${RAISE}` })); pictures.push(form, stain)
  }
  return {
    make: (i: number) => { const m = new Mesh(g, looks[i % 4]); m.customDepthMaterial = shades[i % 4]; return m },
    dress(m: Mesh, i: number) { m.material = looks[i]; m.customDepthMaterial = shades[i] },
    dispose() { for (const o of [g, ...looks, ...shades, ...pictures]) o.dispose() },
  }
}
