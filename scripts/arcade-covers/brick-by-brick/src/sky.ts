import { Color, type InstancedMesh, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'
import { createHole as gameHole } from '@game/games/moonshot3d/hazards-hole'
import { painter } from '@game/games/moonshot3d/hazards-bake'
import { NOISE } from './noise'
import type { P3, Set } from './studio'

/** GLSL `vec3 sky(vec3 d)`: the games' nebula (emerald above, a gold heart, violet below) in full detail, with its stars. Directions as the camera looks: x right, y up, -z ahead.
    `heart`: where the gold is; `lift`: brightness; `tilt`: how the band lies. */
export const nebulaSky = (o: { heart?: P3; light?: number; tilt?: number; green?: number; violet?: number; gold?: number; stars?: number; seed?: number } = {}) => /* glsl */`${NOISE}
float starField(vec3 d, float n, float rare, float size) { vec3 p = d * n, i = floor(p), best = vec3(0.0); float s = 0.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = i + vec3(x, y, z), r = h33(g + 0.5); float on = h31(g + 9.0); if (on > rare) { vec3 c = normalize(g + 0.2 + 0.6 * r); float q = length(cross(d, c)) * n / size, m = (on - rare) / (1.0 - rare); s += (0.15 + 1.6 * m * m * m * m) * exp(-q * q); } } return s; }
vec3 sky(vec3 d) {
  vec3 heart = normalize(vec3(${(o.heart ?? [-0.1, 0.35, -1]).map(v => v.toFixed(3)).join(', ')})); float t = ${(o.tilt ?? 0.35).toFixed(3)}, s = ${(o.seed ?? 0).toFixed(2)};
  vec3 q = d * 2.1 + s, w = vec3(fbm(q + 3.1), fbm(q + 11.7), fbm(q + 23.9)) - 0.48, p = d * 2.6 + w * 2.3 + s; p += 0.34 * (vec3(fbm(p * 2.7 + 2.0), fbm(p * 2.7 + 9.0), fbm(p * 2.7 + 21.0)) - 0.48); float a = fbm(p), b = fbm(p * 1.7 + w * 1.6 + 5.0), c = fbm(p * 1.1 + 31.0), lane = smoothstep(0.50, 0.66, fbm(p * 1.35 + 17.0));
  vec2 u = vec2(d.x, d.y) / max(0.05, -d.z), at_ = u - heart.xy / max(0.05, -heart.z); float thread = pow(1.0 - abs(2.0 * b - 0.98), 5.0), body = smoothstep(0.34, 0.72, a), veil = 0.22 + 0.78 * smoothstep(0.36, 0.72, c);
  /* emerald over the upper left, violet over the right and low down, gold only where the two meet */
  float side = at_.x * 0.9 - at_.y * (0.9 + t) + (w.x + w.y) * 1.1, green = smoothstep(0.45, -0.55, side), violet = smoothstep(-0.35, 0.35, side), k = exp(-dot(at_, at_) / 0.10);
  vec3 col = vec3(0.0014, 0.0012, 0.0040);
  col += vec3(0.008, 0.190, 0.072) * green * body * (0.25 + 1.9 * b * b + 0.8 * thread) * (1.0 - 0.80 * lane) * ${(o.green ?? 1).toFixed(3)};
  col += vec3(0.120, 0.022, 0.310) * violet * veil * (0.25 + 1.9 * b * b + 0.8 * thread) * (1.0 - 0.75 * lane) * ${(o.violet ?? 1).toFixed(3)};
  col += vec3(0.50, 0.13, 0.05) * smoothstep(0.40, 0.70, b) * (0.35 + 1.2 * thread) * k * (1.0 - 0.8 * lane) * ${(o.gold ?? 1).toFixed(3)};
  col *= ${(o.light ?? 1).toFixed(3)}; float dim = 1.0 - 0.5 * lane, n = ${(o.stars ?? 1).toFixed(3)};
  vec3 h = h33(floor(d * 60.0)); vec3 tint = mix(vec3(0.75, 0.85, 1.15), vec3(1.15, 0.92, 0.72), h.x);
  col += tint * n * dim * (starField(d, 130.0, 0.80, 0.055) * 0.35 + starField(d, 60.0, 0.93, 0.040) * 1.3 + starField(d, 26.0, 0.965, 0.026) * 6.0);
  return max(col, 0.0); }`

/** A thing far off that faces the camera: `frag` sets `c` (light, cover) from `at` (-1 to 1 across it). Drawn on the stage, behind everything nearer. */
export function card(set: Set, at: P3, size: number, frag: string, uniforms: Record<string, { value: unknown }> = {}, head = '') {
  const m = new ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: 5, blendSrc: 201, blendDst: 205, vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `precision highp float; varying vec2 at; ${NOISE}${head}\nvoid main() { vec4 c = vec4(0.0); ${frag}\n gl_FragColor = c; }` }), k = new Mesh(new PlaneGeometry(2, 2), m)
  k.position.set(...at); k.scale.setScalar(size); k.quaternion.copy(set.camera.quaternion); k.renderOrder = -20; set.stage.add(k); return k
}
/** The Earth, small and far. `sun`: where its light comes from, seen from the camera (x right, y up, z to us). */
export const earth = (set: Set, at: P3, size: number, sun: P3 = [-0.6, 0.5, 0.45], light = 1) => card(set, at, size * 1.6, /* glsl */`
  vec2 q = at * 1.6; float r = length(q), px = fwidth(r); vec3 S = normalize(sun); float side = dot(q / max(r, 1e-3), normalize(S.xy)); vec3 n = vec3(q, sqrt(max(0.0, 1.0 - r * r))), s = vec3(0.94 * n.x + 0.34 * n.y, -0.34 * n.x + 0.94 * n.y, n.z) ;
  vec3 g = s * 1.55 + vec3(4.3, 1.2, 0.6); float land = smoothstep(0.500, 0.525, fbm(g) + 0.10 * (vn(g * 0.8 + 3.0) - 0.5)), dry = smoothstep(0.42, 0.62, fbm(g * 1.7 + 9.0)), ice = smoothstep(0.80, 0.90, abs(s.y) + 0.10 * (fbm(g * 3.0) - 0.5));
  vec3 w = vec3(fbm(s * 2.4 + 5.0), fbm(s * 2.4 + 15.0), 0.0) - 0.48; float cloud = smoothstep(0.50, 0.74, fbm(s * vec3(2.6, 4.6, 2.6) + w * 2.2)), under = smoothstep(0.50, 0.74, fbm((s - S * 0.02) * vec3(2.6, 4.6, 2.6) + w * 2.2));
  vec3 col = mix(mix(vec3(0.010, 0.050, 0.200), vec3(0.015, 0.11, 0.30), fbm(g * 2.0)), mix(vec3(0.045, 0.125, 0.030), vec3(0.32, 0.21, 0.09), dry), land); col = mix(col, vec3(0.8), ice); col *= 1.0 - 0.35 * under; col = mix(col, vec3(0.88), cloud * 0.92);
  float day = dot(n, S), lit = smoothstep(-0.10, 0.35, day) * (0.10 + 0.95 * max(0.0, day)); col = col * lit * mix(vec3(1.3, 0.7, 0.4), vec3(1.0), smoothstep(0.0, 0.35, day)) + vec3(0.9, 0.95, 1.0) * pow(max(0.0, dot(reflect(-S, n), vec3(0.0, 0.0, 1.0))), 26.0) * 0.5 * (1.0 - land) * (1.0 - cloud);
  float rim = pow(1.0 - n.z, 2.6); col += vec3(0.10, 0.36, 1.0) * rim * (0.05 + 1.1 * smoothstep(-0.2, 0.6, day)); float in_ = smoothstep(1.0 + px, 1.0 - px, r); vec3 air = vec3(0.07, 0.25, 0.75) * exp(-max(0.0, r - 1.0) * 13.0) * smoothstep(-0.35, 0.9, side) * smoothstep(1.6, 1.15, r);
  c = vec4(mix(air, col, in_) * light, in_);`, { sun: { value: new Vector3(...sun) }, light: { value: light * 1.7 } }, 'uniform vec3 sun; uniform float light;')

/** The game's black hole as in its big picture: the black ball, the thin ring of light round it, the hot disc in front, and the disc's far side lifted over the top by the
    bent light. `size`: the ball's radius; `lean`: how round the disc looks (0 edge on, 1 from above); `disc`: how far it reaches, in balls. */
export function blackHole(set: Set, at: P3, size: number, o: { lean?: number; roll?: number; light?: number; disc?: number } = {}) {
  const wide = (o.disc ?? 4) * 1.08, m = card(set, at, size * wide, /* glsl */`
    vec2 q = at * ${wide.toFixed(3)}; float r = length(q), px = fwidth(q.x); const float LEAN = ${(o.lean ?? 0.26).toFixed(3)}, OUT = ${(o.disc ?? 4).toFixed(3)};
    vec4 far_ = disc(vec2(q.x, q.y / LEAN), OUT), near_ = far_; float front = smoothstep(px, -px, q.y);
    float lift = r + 0.10 * max(0.0, -q.y), arch = (lift - 1.06) / 0.62; vec4 over_ = disc(normalize(q + 1e-4) * (1.55 + arch * 1.9) , OUT) * smoothstep(0.0, 0.10, arch) * smoothstep(1.0, 0.25, arch); over_ *= mix(0.55, 1.0, smoothstep(-0.3, 0.6, q.y / r));
    float glow = exp(-max(0.0, r - 1.0) * 1.15) * 0.22 + 0.30 * exp(-max(0.0, r - 1.0) * 4.0), hide = smoothstep(OUT * 1.05, 1.0, r); c = vec4(vec3(1.0, 0.24, 0.04) * glow * smoothstep(OUT * 1.05, OUT * 0.45, r), 0.80 * hide * hide);
    c = far_ * (1.0 - front) + c * (1.0 - far_.a * (1.0 - front)); c = over_ + c * (1.0 - over_.a);
    float ball_ = smoothstep(1.0 + px, 1.0 - px, r); c = mix(c, vec4(0.0, 0.0, 0.0, 1.0), ball_); c.rgb += vec3(1.0, 0.70, 0.38) * 2.6 * exp(-pow((r - 1.035) / max(0.028, px), 2.0)) * (0.7 + 0.5 * smoothstep(0.6, -0.8, q.x));
    c = near_ * front + c * (1.0 - near_.a * front); c.rgb *= ${(o.light ?? 1).toFixed(3)};`, {}, /* glsl */`
    vec4 disc(vec2 p, float out_) { float r = length(p), x = (r - 1.45) / (out_ - 1.45); if (x < 0.0 || x > 1.0) return vec4(0.0); float a = atan(p.y, p.x) + 5.5 / sqrt(r); vec3 k = vec3(cos(a), sin(a), 0.0);
      float fine = fbm(vec3(k.xy * 1.6, r * 5.5)), knot = fbm(vec3(k.xy * 2.3 + 7.0, r * 1.3)), dens = smoothstep(0.0, 0.05, x) * pow(1.0 - x, 1.1) * (0.18 + 1.6 * smoothstep(0.32, 0.72, fine)) * (0.55 + 0.9 * knot), side = 1.0 - 0.42 * p.x / r, t = pow(1.0 - x, 1.5) * side * (0.75 + 0.5 * fine);
      vec3 col = mix(vec3(0.50, 0.050, 0.010), vec3(1.0, 0.27, 0.025), smoothstep(0.05, 0.45, t)); col = mix(col, vec3(1.0, 0.60, 0.14), smoothstep(0.40, 0.85, t)); col = mix(col, vec3(1.0, 0.90, 0.68), smoothstep(0.85, 1.35, t)); return vec4(col * (0.6 + 2.6 * t * t), 1.0) * clamp(dens * 1.5, 0.0, 1.0); }`)
  m.rotateZ(o.roll ?? 0); m.renderOrder = -10; return m
}
/** The hole exactly as the game's shader draws it (light followed through bent space), without the marks of play. For close looks or another taste. */
export function playedHole(set: Set, at: P3, size: number, o: { lean?: number; roll?: number; light?: number; time?: number; /** how wide the disc is, in radii of the hole */ disc?: number } = {}) {
  const kit = set.kit, h = gameHole(kit, painter(set.gl)), mesh = kit.scene.children.find(c => (c as InstancedMesh).isInstancedMesh) as InstancedMesh, m = mesh.material as ShaderMaterial, swap = (a: string, b: string) => { if (!m.fragmentShader.includes(a)) throw new Error('the hole has changed: ' + a); m.fragmentShader = m.fragmentShader.replace(a, b) }
  swap('LEAN = 0.235', `LEAN = ${(o.lean ?? 0.235).toFixed(3)}`); swap('vec4 no = barrier(r, turn, t); over(c, no.rgb / max(no.a, 1e-3), no.a);', ''); swap('c.rgb += vec3(0.05, 0.80, 0.42) * body_', 'c.rgb += vec3(0.0) * body_'); swap('+ vec3(0.30, 1.35, 0.85) * core_ * arc * arc', ''); swap('over(c, vec3(0.26, 1.45, 0.88)', 'if (false) over(c, vec3(0.26, 1.45, 0.88)'); swap('c.rgb *= 1.0 - 0.5 * smoothstep(2.2, 0.4, gone) * arc;', '')
  swap('gl_FragColor = c * whole;', `gl_FragColor = vec4(c.rgb * ${(o.light ?? 1).toFixed(2)}, c.a) * whole;`); swap('OUTER = 5.9', `OUTER = ${(o.disc ?? 9.5).toFixed(2)}`); swap('pow(INNER / r, 1.15)', 'pow(INNER / r, 0.62)'); swap('one.rgb *= cooler; two.rgb *= cooler;', ''); swap('1.05 / (r * sqrt(r))', '1.9 / (r * sqrt(r))'); m.needsUpdate = true
  h.start(); h.add(0, 124, o.time ?? 3, false, -1); h.finish(); mesh.count = 1; mesh.layers.set(0); mesh.renderOrder = -10; mesh.position.set(...at); mesh.scale.setScalar(size / 6); mesh.quaternion.copy(set.camera.quaternion); if (o.roll) mesh.rotateZ(o.roll); set.stage.add(mesh); return mesh
}
void Color
