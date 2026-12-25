import { BufferAttribute, BufferGeometry, Color, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry } from 'three'
import { LAYER } from '../../gfx/contract'
import type { CreatePart } from './contract'

/* STUB (Part F replaces this file): two flat ranges of hills, the classic stars and a lit disc for the Earth. */
const TILE = 768
export const createBackdrop: CreatePart = ({ scene, rules }) => {
  const { W, H, hash } = rules
  const range = (z: number, low: number, high: number, color: string, seed: number) => {
    const wave = (x: number) => { const a = (x / TILE) * Math.PI * 2; return low + (high - low) * (0.5 + 0.28 * Math.sin(a * 3 + seed) + 0.14 * Math.sin(a * 7 + seed * 2) + 0.08 * Math.sin(a * 13)) }
    const s = new Shape(); s.moveTo(0, low - 400)
    for (let x = 0; x <= TILE * 3; x += 8) s.lineTo(x, wave(x))
    s.lineTo(TILE * 3, low - 400)
    const mesh = new Mesh(new ShapeGeometry(s), new MeshBasicMaterial({ color }))
    mesh.position.z = z; mesh.renderOrder = -20; mesh.frustumCulled = false; scene.add(mesh)       // layer 0: world
    return { mesh, plain: new Color(color) }
  }
  const ranges = [range(-3323, -168, -15, '#1c1928', 2), range(-1089, -57, -17, '#2a2a35', 5)]

  // the sky draws in screen space: the classic stars, two layers that scroll slower than the ground
  const seed: number[] = [], corner: number[] = [], index: number[] = []
  for (const [f, n, bright] of [[0.08, 30, 0.07], [0.2, 16, 0.55]]) for (let i = 0; i < n; i++) {
    const v = seed.length / 4
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { seed.push(hash(i * 7 + f * 100) * W, hash(i * 13 + f * 50) * (H - 20), f, bright); corner.push(a, b, 0) }
    index.push(v, v + 2, v + 1, v, v + 3, v + 2)
  }
  const dots = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(corner), 3)).setAttribute('seed', new BufferAttribute(new Float32Array(seed), 4)).setIndex(index)
  const view = { cam: { value: [0, 0, 0, 0] }, size: { value: [W, H] } }
  const sky = { depthTest: false, depthWrite: false }
  const stars = new Mesh(dots, new ShaderMaterial({
    ...sky, uniforms: view, side: 2,
    vertexShader: `attribute vec4 seed; uniform vec4 cam; uniform vec2 size; varying float vBright;
      void main() { vBright = seed.w; vec2 p = mod(seed.xy - cam.xy * vec2(seed.z, seed.z * 0.6), size) + position.xy * 0.6 + cam.zw;
        gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 1.0, 1.0); }`,
    fragmentShader: 'varying float vBright; void main() { gl_FragColor = vec4(vec3(vBright), 1.0); }',
  }))
  const earth = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    ...sky, uniforms: view,
    vertexShader: `uniform vec4 cam; uniform vec2 size; varying vec2 at;
      void main() { at = position.xy; vec2 p = vec2(160.0, 22.0 - cam.y * 0.04) + vec2(position.x, -position.y) * 9.5 + cam.zw;
        gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 1.0, 1.0); }`,
    fragmentShader: `varying vec2 at; void main() { float r = dot(at, at); if (r > 1.0) discard;
      vec3 n = vec3(at, sqrt(1.0 - r)); gl_FragColor = vec4(vec3(0.012, 0.045, 0.16) * (0.06 + max(0.0, dot(n, normalize(vec3(-0.7, 0.5, 0.5))))), 1.0); }`,
  }))
  for (const m of [stars, earth]) { m.frustumCulled = false; m.renderOrder = -100; m.layers.set(LAYER.sky); scene.add(m) }
  earth.renderOrder = -99

  return {
    update(f) {
      const up = Math.max(0, Math.min(1, (-f.camY - 60) / 160)), light = 1 - 0.75 * up                // from high up the hills fade, or they'd look like somewhere to land
      for (const { mesh, plain } of ranges) {
        const half = (W / 2) * (1 - mesh.position.z / 586.41)
        mesh.position.x = Math.floor((f.camX + W / 2 - half - 8) / TILE) * TILE
        mesh.material.color.copy(plain).multiplyScalar(light)
      }
      const c = view.cam.value; c[0] = f.camX; c[1] = f.camY; c[2] = f.jx; c[3] = f.jy
    },
    showAll() {},
    dispose() { for (const { mesh } of ranges) { mesh.geometry.dispose(); mesh.material.dispose() } for (const m of [stars, earth]) { m.geometry.dispose(); m.material.dispose() } },
  }
}
