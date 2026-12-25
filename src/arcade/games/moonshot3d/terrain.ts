import { CircleGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Vector3, Vector4 } from 'three'
import { type CreatePart, subject } from './contract'

/* STUB (Part F replaces this file): the ground's profile, contact shadows, landing line, landing marker and flat dark craters. */
const WIDE = 256, LINES = 8
export const profile = (z: number) => z > 7 ? -(z - 7) * Math.tan((20 * Math.PI) / 180) : z > -20 ? 0 : -((z + 20) ** 2) / 60

export const createTerrain: CreatePart = ({ scene, mats }) => {
  const ground = new PlaneGeometry(WIDE, 1, 64, 28), p = ground.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + WIDE / 2, z = 60 - (p.getY(i) + 0.5) * 140, u = (x / WIDE) * Math.PI * 2
    p.setXYZ(i, x, profile(z) + (z > 9 || z < -9 ? 0.25 * (Math.sin(u * 9 + z * 0.3) + Math.sin(u * 23) * Math.sin(z * 0.31)) : 0), z)
  }
  ground.computeVertexNormals()
  const uniforms = { spots: { value: Array.from({ length: 12 }, () => new Vector4()) }, spotCount: { value: 0 } }
  const soil = mats.surface({ color: '#55555e', rough: 0.95, detail: 'soil', normal: 0.8, world: true }).clone()   // a copy: the shader below is this part's own
  soil.envMapIntensity = 0.25
  soil.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGround; uniform vec4 spots[12]; uniform int spotCount;')
      .replace('#include <opaque_fragment>', `for (int i = 0; i < 12; i++) {
        if (i >= spotCount) break;
        vec3 to = spots[i].xyz - vGround; float d2 = max(dot(to, to), 0.01);
        outgoingLight *= 1.0 - 0.75 * clamp(to.y / sqrt(d2), 0.0, 1.0) * min(1.0, spots[i].w * spots[i].w / d2);
      }
      #include <opaque_fragment>`)
  }
  const chunks = [0, 1].map(() => { const m = new Mesh(ground, soil); m.receiveShadow = true; m.renderOrder = -20; scene.add(m); return m })

  const strip = new PlaneGeometry(1, 1), round = new CircleGeometry(1, 32), m = new Matrix4(), at = new Vector3()
  const line = subject(new InstancedMesh(strip, mats.flat('#85858f', -10), LINES), false), marker = subject(new Mesh(round, mats.flat('#0a0a0e', -9)), false)
  const pits = subject(new InstancedMesh(round, mats.flat('#0a0a0e', -11), 16), false)
  line.renderOrder = -10; marker.renderOrder = -9; pits.renderOrder = -11
  for (const o of [line, pits]) o.frustumCulled = false
  scene.add(line, marker, pits)

  return {
    update(f, w) {
      const x0 = Math.floor((f.camX - 16) / WIDE) * WIDE
      chunks.forEach((c, i) => { c.position.x = x0 + i * WIDE; c.visible = f.camY > -60 })
      uniforms.spotCount.value = w.contacts.count
      for (let i = 0; i < w.contacts.count; i++) uniforms.spots.value[i].fromArray(w.contacts.data, i * 4)

      let from = f.camX - 20, n = 0, k = 0
      const bar = (a: number, b: number) => { if (b > a && n < LINES) line.setMatrixAt(n++, m.makeScale(b - a, 1, 1).setPosition((a + b) / 2, -0.5, 0)) }
      for (const c of w.craters) {
        bar(from, c.x - 14); from = Math.max(from, c.x + 14)
        if (k < 16) pits.setMatrixAt(k++, m.makeScale(14, 3, 1).setPosition(c.x, -3, 0))
      }
      bar(from, f.camX + 212)
      line.count = n; pits.count = k; line.instanceMatrix.needsUpdate = pits.instanceMatrix.needsUpdate = true

      const h = f.hero
      marker.visible = !!h && h.y < 124
      if (h) marker.scale.set(Math.max(1, Math.round(6 - (124 - h.y) / 22)) + 0.5, 1, 1), marker.position.copy(at.set(h.x, -2, 0))
    },
    showAll() { chunks.forEach(c => { c.visible = true }); marker.visible = true; line.count = 1; line.setMatrixAt(0, m.makeScale(100, 1, 1).setPosition(96, -0.5, 0)); pits.count = 1; pits.setMatrixAt(0, m.makeScale(14, 3, 1).setPosition(150, -3, 0)) },
    dispose() { for (const g of [ground, strip, round]) g.dispose(); soil.dispose(); line.dispose(); pits.dispose() },
  }
}
