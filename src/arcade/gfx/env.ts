import { BackSide, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry } from 'three'
import type { BakeEnvironment } from './contract'

/* The light that comes from everywhere: a small photo studio on the Moon, painted in a shader and blurred once
   for every roughness (PMREM). Nothing is downloaded. Numbers are radiance, so they may be far above 1.
   The sun is left out: it is a real light, and would be counted twice.
   To use a photographed sky instead: new PMREMGenerator(r).fromEquirectangular(hdrTexture).texture. */
const PAINT = /* glsl */`
varying vec3 vDir;
const vec3 WARM = vec3(1.0, 0.93, 0.82), COOL = vec3(0.56, 0.75, 1.0), VIOLET = vec3(0.60, 0.40, 1.0);
/** A softbox: where the direction meets a rectangle facing the middle. x, y = half width and height as tangents; round corners, soft edge. */
float box(vec3 d, vec3 at, vec2 half_, float corner, float soft) {
  vec3 z = normalize(at), x = normalize(cross(vec3(0.0, 1.0, 0.0), z)), y = cross(z, x);
  float f = dot(d, z); if (f <= 0.0) return 0.0;
  vec2 q = abs(vec2(dot(d, x), dot(d, y)) / f) - half_ + corner;
  return 1.0 - smoothstep(-soft, soft, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner);
}
float spot(vec3 d, vec3 at, float inner, float outer) { return smoothstep(cos(outer), cos(inner), dot(d, normalize(at))); }
void main() {
  vec3 d = normalize(vDir), c;
  // the ground: sunlit dust, warm and brightest toward the horizon on the sun's side, falling to cool violet right underneath
  float far = smoothstep(-0.85, -0.04, d.y);
  vec3 ground = mix(vec3(0.040, 0.036, 0.062), vec3(0.33, 0.235, 0.155), far * far) * (1.0 + 0.45 * dot(d.xz, vec2(-0.79, 0.61)));
  // the sky: nearly black, with a breath of violet so that dark metal is never a hole
  vec3 sky = vec3(0.006, 0.006, 0.009) + VIOLET * (0.11 * spot(d, vec3(0.75, 0.25, -0.6), 0.1, 1.0) + 0.05 * spot(d, vec3(-0.8, 0.55, -0.5), 0.1, 0.9)) + COOL * 0.030 * exp(-abs(d.y) * 7.0);
  c = mix(ground, sky, smoothstep(-0.02, 0.02, d.y));
  // key: a large warm softbox, front left and above, brighter at its top, so a visor shows a window and not a blob
  float key = box(d, vec3(-0.62, 0.62, 0.72), vec2(0.36, 0.26), 0.09, 0.03);
  c += WARM * 3.8 * key * (0.65 + 0.5 * smoothstep(0.35, 0.85, d.y));
  // side: a tall warm strip on the left, so barrels, poles and rims get the long bright line that says "metal"
  c += WARM * vec3(1.0, 0.93, 0.85) * 1.9 * box(d, vec3(-0.92, 0.02, 0.38), vec2(0.13, 0.62), 0.10, 0.07);
  // front: a very wide, dim glow behind the camera; without it flat metal that faces us reflects nothing and goes grey
  c += WARM * 0.34 * exp(-pow((d.y - 0.20) * 3.4, 2.0)) * smoothstep(0.1, 0.95, d.z);
  // fill: a tall cool strip on the right, which draws the shaded edge of anything smooth
  c += mix(COOL, vec3(0.9), 0.35) * 1.5 * box(d, vec3(0.95, 0.16, 0.22), vec2(0.09, 0.60), 0.08, 0.05);
  // rim: light from behind and above, seen only at the edges
  c += mix(COOL, VIOLET, 0.35) * 1.6 * box(d, vec3(0.62, 0.42, -0.80), vec2(0.62, 0.30), 0.15, 0.12);
  // the Earth, 12 degrees across, upper right, lit from the left
  vec3 e = normalize(vec3(0.52, 0.55, 0.66)); float disc = spot(d, e, 0.095, 0.108);
  c += COOL * 4.0 * disc * smoothstep(0.08, -0.05, dot(d - e, vec3(0.79, -0.1, -0.6)));
  gl_FragColor = vec4(c, 1.0);
}`

export const bakeEnvironment: BakeEnvironment = r => {
  const scene = new Scene(), dome = new Mesh(new SphereGeometry(50, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false, fragmentShader: PAINT,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  }))
  scene.add(dome)
  const maker = new PMREMGenerator(r), target = maker.fromScene(scene, 0.012, 0.1, 100, { size: 256 })
  maker.dispose(); dome.geometry.dispose(); dome.material.dispose()
  target.texture.addEventListener('dispose', () => target.dispose())      // the caller only sees the texture; the memory belongs to its target
  return target.texture
}
