import {
  BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, Euler, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor,
  PlaneGeometry, Quaternion, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three'
import { bake } from './backdrop'
import { type CreatePart, DIST, subject } from './contract'

/* ============================================================
   THE GROUND: moon soil, stones, the bright landing line, the landing
   marker and the craters you can fall into. The shape of the soil
   (small craters, drifts, the hollows and shadows round stones) is one
   picture drawn while loading, 512 units long, lit by the game's lights.
   The fine grain, and the founder's own moon maps, come from the 'soil'
   detail in gfx/bakes.ts, repeated every GRAIN units.
   ============================================================ */

const WIDE = 256, LONG = WIDE * 2, NEAR = 61, DEEP = 128, GRAIN = 64, LINES = 8, HOLES = 6
/** A crater's opening: 14 either side where it crosses the play line. */
const HOLE = { x: 18.3, z: 14, at: 9 }
export const profile = (z: number) => z > 7 ? -(z - 7) * Math.tan((20 * Math.PI) / 180) : z > -20 ? 0 : -((z + 20) ** 2) / 60
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
/** Slow swells, at most 0.5 high; dead flat where things stand. */
const swell = (x: number, z: number) => {
  const u = (x / LONG) * Math.PI * 2, w = smooth(9, 18, Math.abs(z))
  return w * 0.25 * (Math.sin(u * 9 + z * 0.11) + 0.6 * Math.sin(u * 23 - z * 0.17 + 1) + 0.4 * Math.sin(u * 14 + z * 0.3 + 2))
}
const land = (x: number, z: number) => profile(z) + swell(x, z)
/** Height inside and just outside a crater, 0 to 1.4 from its middle. */
const bowl = (r: number, z: number) => r < 1 ? 0.9 * smooth(0.72, 1, r) * rimAt(z) - (1 - r ** 2.4) * (1.5 + 4.5 * smooth(0, 9, z)) : 0.9 * rimAt(z) * (1 - smooth(1, 1.34, r)) - 0.25 * smooth(1.15, 1.4, r)
const rimAt = (z: number) => 0.8 + 0.5 * smooth(-1, 8, z)

const HEIGHT = /* glsl */`uniform vec4 stones[STONES];
void main() {
  vec2 p = vUv, m = p * vec2(${LONG}.0, ${DEEP}.0); float z = ${NEAR}.0 - m.y, calm = mix(0.35, 1.0, smoothstep(5.0, 13.0, abs(z)));
  // calm plains of dust, and between them stretches where things fell: a few wide soft hollows, some craters, many tiny pocks
  float wild = smoothstep(-0.05, 0.40, noise(p * vec2(11.0, 3.0) + 0.3, ivec2(11, 64), 22)), open = smoothstep(9.0, 24.0, z);
  float h = 1.7 * fbm(p * vec2(12.0, 3.0), ivec2(12, 64), 1, 3) + 0.35 * fbm(p * vec2(48.0, 12.0), ivec2(48, 64), 5, 2);
  h += open * pits(p * vec2(10.0, 2.5) + 0.2, ivec2(10, 64), 14, 0.5).x * 51.0 * 0.32;
  h += calm * (open * (0.25 + 0.75 * wild) * pits(p * vec2(30.0, 7.5), ivec2(30, 64), 11, 0.34).x * 17.0 * 0.85 + (0.15 + 0.85 * wild) * pits(p * vec2(72.0, 18.0) + 0.4, ivec2(72, 64), 12, 0.34).x * 7.1);
  h += (0.35 + 0.65 * wild) * pits(p * vec2(170.0, 42.0), ivec2(170, 64), 13, 0.30).x * 3.0 * 0.8;
  h += 0.09 * fbm(p * vec2(256.0, 64.0), ivec2(256, 64), 31, 3);
  for (int i = 0; i < STONES; i++) {
    vec2 d = vec2(mod(m.x - stones[i].x + ${WIDE}.0, ${LONG}.0) - ${WIDE}.0, z - stones[i].y); float r = stones[i].z, q = length(d) / r;
    h += q < 1.0 ? r * 1.25 * sqrt(1.0 - q * q) : -0.16 * r * exp(-(q - 1.0) * 3.0);
  }
  gl_FragColor = vec4(h, 0.0, 0.0, 1.0);
}`
/** rg: slope across and towards us. b: reached by the sun. a: how light the dust is. */
const SHADE = /* glsl */`uniform sampler2D map; uniform vec2 texel;
float h(vec2 p) { return texture2D(map, p).r; }
void main() {
  vec2 size = vec2(${LONG}.0, ${DEEP}.0), p = vUv; float o = h(p);
  vec2 g = vec2(h(p + vec2(texel.x, 0.0)) - h(p - vec2(texel.x, 0.0)), h(p - vec2(0.0, texel.y)) - h(p + vec2(0.0, texel.y))) / (2.0 * texel * size);
  float sun = 1.0, round = 0.0;
  for (int i = 1; i <= 28; i++) { float t = 0.25 + 9.0 * pow(float(i) / 28.0, 1.7); vec2 at = p + vec2(-0.795, -0.607) * t / size; sun = min(sun, 1.0 - smoothstep(-0.03, 0.05 + t * 0.05, h(at) - o - t * 0.40)); }
  for (int i = 0; i < 16; i++) { float a = float(i) * 2.4, r = 0.6 + 2.4 * float(i) / 16.0; round += clamp((h(p + vec2(cos(a), sin(a)) * r / size) - o) / r, -0.6, 0.6) / 16.0; }
  float young = pits(p * vec2(30.0, 7.5), ivec2(30, 64), 11, 0.34).y * 0.20 + pits(p * vec2(72.0, 18.0) + 0.4, ivec2(72, 64), 12, 0.34).y * 0.14;
  float dust = 0.60 + 0.42 * noise(p * vec2(5.0, 1.5) + 0.2, ivec2(5, 64), 43) + 0.22 * fbm(p * vec2(14.0, 4.0), ivec2(14, 64), 41, 4) + young - 0.8 * max(round, -0.12);
  gl_FragColor = vec4(clamp(g * 0.25 + 0.5, 0.0, 1.0), mix(0.42, 1.0, sun), clamp(dust * 0.6, 0.0, 1.0));
}`

export const createTerrain: CreatePart = ({ scene, mats, tier, gl }) => {
  const fine = tier.triangles > 20_000, small = tier.textures < 512, junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  let seed = 41
  const chance = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

  /* ---- stones: where they lie decides the shadows drawn into the soil ---- */
  const COUNT = 88, stones = Array.from({ length: COUNT }, (_, i) => {
    const back = i % 9 === 0, big = i % 6 === 1, z = back ? -11 - chance() * 7 : 12 + chance() * 36, r = back ? 0.5 + chance() * 0.3 : big ? 1.2 + chance() * 0.3 : 0.4 + 0.55 * chance() ** 2
    return new Vector4((i + chance() * 0.95) * (LONG / COUNT), z, r, chance())
  })
  const w = small ? 1024 : 2048, h = w / 4
  const heightMap = bake(gl, w, h, 'height', HEIGHT.replaceAll('STONES', String(COUNT)), { stones: { value: stones } })
  const shape = keep(bake(gl, w, h, 'picture', SHADE, { map: { value: heightMap.texture }, texel: { value: new Vector2(1 / w, 1 / h) } }))
  heightMap.dispose()

  /* ---- soil ---- */
  const uniforms = { shape: { value: shape.texture }, spots: { value: Array.from({ length: 12 }, () => new Vector4()) }, spotCount: { value: 0 }, holes: { value: Array.from({ length: HOLES }, () => new Vector3(1e6, 0, 0)) }, holeCount: { value: 0 } }
  const soilOf = (hole: boolean) => {
    const m: MeshStandardMaterial = keep(mats.surface({ color: '#55555e', rough: 0.95, detail: 'soil', normal: 0.45, world: true }).clone())      // a copy: the shader below is this part's own
    m.envMapIntensity = 0.25; if (hole) m.defines = { ...m.defines, IN_HOLE: '' }
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vRel; varying vec2 vShape;
        #ifdef IN_HOLE
          attribute float shift; varying vec2 vIn;
        #else
          attribute vec2 place;
        #endif`).replace('#include <project_vertex>', `#include <project_vertex>
        vRel = mvPosition.xyz;                                           // measured from the eye, so it stays exact 70,000 units along
        #ifdef IN_HOLE
          vShape = vec2(shift + position.x / ${LONG}.0, (${NEAR}.0 - position.z) / ${DEEP}.0); vIn = vec2(position.x / ${HOLE.x}, (position.z - ${HOLE.at}.0) / ${HOLE.z}.0);
        #else
          vShape = place;
        #endif`)
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRel; varying vec2 vShape; uniform sampler2D shape; uniform vec4 spots[12]; uniform int spotCount; uniform vec3 holes[${HOLES}]; uniform int holeCount; vec4 soil; float sunny;
        #ifdef IN_HOLE
          varying vec2 vIn;
        #endif`)
        .replace('#include <map_fragment>', `float thrown = 0.0;
        #ifndef IN_HOLE
          bool gone = false;                                             // cut away below, once every picture has been read: phones guess wrong at the edge otherwise
          for (int i = 0; i < ${HOLES}; i++) {
            if (i >= holeCount) break;
            vec2 d = (vRel.xz - holes[i].xz) / vec2(${HOLE.x}, ${HOLE.z}.0); float r = length(d); if (r < 1.0) gone = true;
            if (r < 2.1) { float a = atan(d.y, d.x); thrown += smoothstep(2.1, 1.05, r) * (0.55 + 0.45 * sin(a * 13.0 + 2.0 * sin(a * 5.0))); }
          }
        #endif
        #include <map_fragment>
        soil = texture2D(shape, vShape); sunny = soil.b; diffuseColor.rgb *= min(soil.a / 0.6 * (1.0 + 0.45 * thrown), 1.35) * vec3(0.96, 0.97, 1.12);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 slope = (soil.rg - 0.5) * 4.0;
        #ifdef IN_HOLE
          float r2 = dot(vIn, vIn), inside = 1.0 - smoothstep(0.96, 1.02, sqrt(r2)); slope *= mix(1.0, 0.45, inside); sunny = mix(sunny, 1.0, inside * 0.6);
          vec2 s = vec2(-0.795, 0.607) / vec2(${HOLE.x}, ${HOLE.z}.0); float b = dot(vIn, s), a = dot(s, s), t = (-b + sqrt(max(0.0, b * b - a * (r2 - 1.0)))) / a;       // how far to the rim, towards the sun
          float under = (1.0 - pow(r2, 1.2)) * mix(1.5, 6.0, smoothstep(0.0, 9.0, vIn.y * ${HOLE.z}.0 + ${HOLE.at}.0)) + 1.0;
          sunny *= mix(1.0, 1.0 - smoothstep(-0.25, 0.35, under - t * 0.42), inside); float lit = smoothstep(0.50, 1.0, dot(vIn, vec2(0.94, -0.34)));                                                  // the wall that faces the sun
          diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.03, 0.03, 0.05), vec3(3.4, 3.2, 3.1), max(lit, 0.18 * r2 * r2 * r2 * r2)), inside) * (1.0 + 1.1 * smoothstep(0.88, 1.0, sqrt(r2)) * smoothstep(1.34, 1.04, sqrt(r2)));
        #endif
        normal = normalize(normal + (viewMatrix * vec4(-slope.x * 2.8, 0.0, -slope.y * 2.8, 0.0)).xyz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= sunny; reflectedLight.directSpecular *= sunny;`)
        .replace('#include <opaque_fragment>', `
        #ifndef IN_HOLE
          if (gone) discard;
        #endif
        float toUs = ${NEAR}.0 - vShape.y * ${DEEP}.0;
        outgoingLight *= mix(vec3(1.22, 1.20, 1.18), vec3(0.34, 0.35, 0.46), pow(smoothstep(-2.0, 50.0, toUs), 0.8));          // bright by the play line, falling away into the dark towards us
        for (int i = 0; i < 12; i++) {                                   // soft dark where something is close above the ground
          if (i >= spotCount) break;
          vec3 to = spots[i].xyz - vRel; float d2 = max(dot(to, to), 0.01);
          float reach = spots[i].w * 1.45; outgoingLight *= 1.0 - 0.90 * clamp(to.y * 1.4 / sqrt(d2), 0.0, 1.0) * min(1.0, reach * reach / d2);
        }
        #ifdef IN_HOLE
          float edge = length(vIn), lip = smoothstep(0.93, 1.0, edge) * smoothstep(1.11, 1.02, edge) * (0.55 + 0.45 * smoothstep(-0.6, 0.9, dot(normalize(vIn), vec2(0.5, 0.86))));
          outgoingLight *= mix(0.55, 1.0, smoothstep(0.55, 0.98, edge));
        #endif
        outgoingLight += vec3(0.0008, 0.0010, 0.0045) * (1.0 - sunny);     // shade on the Moon is cold
        outgoingLight /= pow(1.0 + pow(max(outgoingLight.r, outgoingLight.g) / 0.118, 6.0), 1.0 / 6.0);      // never brighter than what stands on it
        #ifdef IN_HOLE
          outgoingLight = mix(outgoingLight, vec3(0.215, 0.208, 0.232), lip);      // a pale lip all round, as bright as the landing line: this is somewhere you fall in
        #endif
        #include <opaque_fragment>`)
    }
    return m
  }
  const across = fine ? 48 : 22, rows = fine ? [60, 51, 43, 36, 30, 25, 20, 16, 12.5, 9.5, 7, 0, -9, -13, -17, -21, -27, -36, -50, -80] : [60, 46, 35, 26, 18, 12, 7, 0, -9, -15, -21, -30, -46, -80]
  const soil = soilOf(false)
  const chunks = [0, WIDE].map(start => {                                // two different stretches of ground, laid in turn
    const at: number[] = [], up: number[] = [], uv: number[] = [], place: number[] = [], index: number[] = [], e = 0.5
    rows.forEach((z, j) => {
      for (let i = 0; i <= across; i++) {
        const x = start + (i / across) * WIDE, n = new Vector3(land(x - e, z) - land(x + e, z), 2 * e, land(x, z - e) - land(x, z + e)).normalize()
        at.push(x - start, land(x, z), z); up.push(n.x, n.y, n.z); uv.push(x / GRAIN, (NEAR - z) / GRAIN); place.push(x / LONG, (NEAR - z) / DEEP)
        if (i < across && j < rows.length - 1) { const a = j * (across + 1) + i, b = a + across + 1; index.push(a, a + 1, b, a + 1, b + 1, b) }
      }
    })
    const g = keep(new BufferGeometry()), put = (name: string, list: number[], n: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(list), n))
    put('position', at, 3); put('normal', up, 3); put('uv', uv, 2); put('place', place, 2); g.setIndex(index)
    const m = new Mesh(g, soil); m.receiveShadow = true; m.renderOrder = -20; m.frustumCulled = false; scene.add(m); return m
  })

  /* ---- craters ---- */
  const ringRadii = fine ? [0, 0.35, 0.62, 0.82, 0.95, 1.03, 1.16, 1.4] : [0, 0.5, 0.8, 0.95, 1.04, 1.4], spokes = fine ? 30 : 24
  const dish = keep(new BufferGeometry()), shift = new InstancedBufferAttribute(new Float32Array(HOLES), 1).setUsage(DynamicDrawUsage)
  {
    const at: number[] = [], up: number[] = [], uv: number[] = [], index: number[] = [], e = 0.05
    const top = (x: number, z: number) => profile(z) + bowl(Math.hypot(x / HOLE.x, (z - HOLE.at) / HOLE.z), z)
    ringRadii.forEach((r, j) => {
      for (let i = 0; i <= spokes; i++) {
        const a = (i / spokes) * Math.PI * 2, x = Math.cos(a) * r * HOLE.x, z = HOLE.at + Math.sin(a) * r * HOLE.z, n = new Vector3(top(x - e, z) - top(x + e, z), 2 * e, top(x, z - e) - top(x, z + e)).normalize()
        at.push(x, top(x, z), z); up.push(n.x, n.y, n.z); uv.push(x / GRAIN, -z / GRAIN)
        if (i < spokes && j < ringRadii.length - 1) { const p = j * (spokes + 1) + i, q = p + spokes + 1; if (j) index.push(p, p + 1, q); index.push(p + 1, q + 1, q) }
      }
    })
    const put = (name: string, list: number[], n: number) => dish.setAttribute(name, new BufferAttribute(new Float32Array(list), n))
    put('position', at, 3); put('normal', up, 3); put('uv', uv, 2); dish.setIndex(index); dish.setAttribute('shift', shift)
  }
  const pits = keep(new InstancedMesh(dish, soilOf(true), HOLES)); pits.receiveShadow = true; pits.renderOrder = -20; pits.frustumCulled = false; scene.add(pits)

  /* ---- stones you can see ---- */
  const rock = keep(new IcosahedronGeometry(1, 1)), rp = rock.attributes.position, v = new Vector3()
  for (let i = 0; i < rp.count; i++) {
    v.fromBufferAttribute(rp, i)
    const k = 1 + 0.16 * Math.sin(v.x * 5 + 1) * Math.sin(v.y * 4 + 2) + 0.13 * Math.sin(v.z * 6 + v.x * 3); v.multiplyScalar(k); v.y = Math.min(v.y, 0.78 + 0.1 * v.x)      // a flat, chipped top
    rp.setXYZ(i, v.x, v.y * 0.86, v.z)
  }
  rock.computeVertexNormals()                                            // no shared corners, so every face stays a clean facet
  const MOST = fine ? 44 : 23, pebbles = keep(new InstancedMesh(rock, mats.surface({ color: '#605f69', rough: 0.92, world: true }), MOST))
  pebbles.receiveShadow = true; pebbles.renderOrder = -20; pebbles.frustumCulled = false; scene.add(pebbles)
  const poses = stones.map(s => new Matrix4().compose(new Vector3(0, land(s.x, s.y) + s.z * 0.3, s.y), new Quaternion().setFromEuler(new Euler(s.w * 0.7 - 0.35, s.w * 40, s.w * 0.5 - 0.25)), new Vector3(s.z * (1.05 + 0.3 * s.w), s.z * (s.y < 0 ? 0.85 : 0.98), s.z)))

  /* ---- landing line and marker ---- */
  const strip = keep(new PlaneGeometry(1, 1)), m = new Matrix4()
  const flat = { depthTest: false, depthWrite: false }
  const line = keep(subject(new InstancedMesh(strip, keep(new ShaderMaterial({
    ...flat, uniforms: { shape: uniforms.shape, spots: uniforms.spots, spotCount: uniforms.spotCount }, vertexShader: 'varying float v, along; varying vec2 rel; void main() { v = uv.y; along = (instanceMatrix * vec4(position, 1.0)).x / 512.0; vec4 p = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); rel = p.xy; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform sampler2D shape; uniform vec4 spots[12]; uniform int spotCount; varying float v, along; varying vec2 rel; void main() {
      float open = 1.0; for (int i = 0; i < 12; i++) { if (i >= spotCount) break; float up = spots[i].y - rel.y, r = spots[i].w * 1.25; open *= 1.0 - 0.62 * smoothstep(1.0, 0.25, abs(spots[i].x - rel.x) / r) * smoothstep(13.0, 5.0, up) * smoothstep(-12.0, -2.0, spots[i].z + ${DIST.toFixed(2)}); }      // things stand on it, so it is dark under them
      vec4 dust = texture2D(shape, vec2(along, (56.0 + v * 2.0) / ${DEEP}.0)); float edge = smoothstep(0.10, 0.45, v + (dust.a - 0.42) * 0.7);
      gl_FragColor = vec4(mix(vec3(0.085, 0.085, 0.105), vec3(0.305, 0.300, 0.340), edge) * (0.80 + 0.45 * dust.a) * mix(0.8, 1.0, dust.b) * open, 1.0); }`,      // about #85858f, crumbling along its lower edge
  })), LINES), false))
  const under = keep(new ShaderMaterial({
    ...flat, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: { half_: { value: 6 }, high: { value: 0 } },
    // the shade under them, joined to the landing line and soft below it, and on the line itself a green light that fades as they touch down
    vertexShader: 'uniform float half_; varying vec2 at; void main() { at = vec2(position.x * 2.0 * (half_ + 3.0), (position.y - 0.5) * 6.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 0.0, 1.0); }',
    fragmentShader: `uniform float half_, high; varying vec2 at; void main() {
      float x = abs(at.x), below = smoothstep(-0.7, -1.3, at.y), r = length(vec2(at.x / (half_ + 2.2), (at.y + 1.0) / 4.4)), e = fwidth(at.y);
      float shade = 0.84 * below * smoothstep(1.0, 0.25, r), on = (1.0 - below) * smoothstep(half_ + 0.5, half_ - 0.4, x) * high * smoothstep(-1.0 - e * 0.5, -1.0 + e * 0.5, at.y);
      gl_FragColor = vec4(vec3(0.002, 0.002, 0.004) * shade + vec3(0.30, 0.95, 0.20) * on, max(shade, on * 0.8)); }`,
  })), marker = subject(new Mesh(strip, under), false)
  line.renderOrder = -10; marker.renderOrder = -9; line.frustumCulled = false
  scene.add(line, marker)
  for (const o of [line, pits, pebbles]) o.instanceMatrix.setUsage(DynamicDrawUsage)

  let from = 0, n = 0, heroX = 0
  const inHole = (o: { x: number }) => Math.abs(o.x - heroX) < 14           // no safe landing to point at there
  const bar = (a: number, b: number) => { if (b > a && n < LINES) line.setMatrixAt(n++, m.makeScale(b - a, 1, 1).setPosition((a + b) / 2, -0.5, 0)) }
  return {
    update(f, w) {
      const first = Math.floor((f.camX - 16) / WIDE), odd = ((first % 2) + 2) % 2, eyeX = f.camX + 96 - f.jx, eyeY = 52 - f.camY + f.jy
      chunks[0].position.x = (odd ? first + 1 : first) * WIDE; chunks[1].position.x = (odd ? first : first + 1) * WIDE
      const near = f.camY > -60                                            // from higher up no ground is in the picture
      chunks[0].visible = chunks[1].visible = near
      uniforms.spotCount.value = w.contacts.count
      const c = w.contacts.data
      for (let i = 0; i < w.contacts.count; i++) uniforms.spots.value[i].set(c[i * 4] - eyeX, c[i * 4 + 1] - eyeY, c[i * 4 + 2] - DIST, c[i * 4 + 3])

      from = f.camX - 20; n = 0
      let k = 0
      for (const { x } of w.craters) {
        bar(from, x - 14); from = Math.max(from, x + 14)
        if (k < HOLES) { pits.setMatrixAt(k, m.makeTranslation(x, 0, 0)); shift.setX(k, (((x % LONG) + LONG) % LONG) / LONG); uniforms.holes.value[k++].set(x - eyeX, 0, HOLE.at - DIST) }
      }
      bar(from, f.camX + 212)
      line.count = n; pits.count = k; line.instanceMatrix.needsUpdate = pits.instanceMatrix.needsUpdate = shift.needsUpdate = true
      uniforms.holeCount.value = k; line.visible = near && n > 0; pits.visible = near && k > 0

      let p = 0
      const left = f.camX - 6, base = Math.floor(left / LONG), begin = Math.max(0, Math.floor(((left - base * LONG) / LONG) * COUNT) - 1)
      for (let i = begin; near && i < begin + COUNT && p < MOST; i++) {
        const s = stones[i % COUNT], x = s.x + (base + (i >= COUNT ? 1 : 0)) * LONG
        if (x < left - 4) continue
        if (x > f.camX + 198) break
        let clear = true
        for (const o of w.craters) if (Math.hypot((x - o.x) / HOLE.x, (s.y - HOLE.at) / HOLE.z) < 1.35) { clear = false; break }
        if (clear) { m.copy(poses[i % COUNT]); m.elements[12] = x; pebbles.setMatrixAt(p++, m) }
      }
      pebbles.count = p; pebbles.visible = p > 0; pebbles.instanceMatrix.needsUpdate = true

      const hero = f.hero
      marker.visible = near && !!hero && hero.y < 124
      if (hero) { const up = 118 - hero.y; heroX = hero.x; marker.position.set(hero.x, 0, 0); under.uniforms.half_.value = Math.max(1, Math.round(6 - (124 - hero.y) / 22)) + 0.5; under.uniforms.high.value = smooth(1, 14, up) * (w.craters.some(inHole) ? 0 : 0.85) }
    },
    showAll() {
      for (const o of [...chunks, line, pits, pebbles, marker]) o.visible = true
      line.count = pits.count = pebbles.count = 1; uniforms.holeCount.value = 1; marker.position.set(96, 0, 0)
      line.setMatrixAt(0, m.makeScale(100, 1, 1).setPosition(96, -0.5, 0)); pits.setMatrixAt(0, m.makeTranslation(150, 0, 0)); pebbles.setMatrixAt(0, m.makeTranslation(60, 1, 20))
    },
    dispose() { for (const o of junk) o.dispose() },
  }
}
