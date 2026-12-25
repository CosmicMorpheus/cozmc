import { BackSide, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry } from 'three'
import type { BakeEnvironment } from './contract'

/* STUB (Part C replaces this file): dark sky, grey ground and one soft warm card, front left. */
export const bakeEnvironment: BakeEnvironment = r => {
  const scene = new Scene()
  const dome = new Mesh(new SphereGeometry(50, 32, 16), new ShaderMaterial({
    side: BackSide,
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; void main() {
      vec3 n = normalize(d); float card = smoothstep(0.86, 0.95, dot(n, normalize(vec3(-0.4, 0.5, 0.75))));
      gl_FragColor = vec4(vec3(n.y < 0.0 ? 0.18 : 0.006) + vec3(2.6, 2.4, 2.1) * card, 1.0); }`,
  }))
  scene.add(dome)
  const maker = new PMREMGenerator(r), env = maker.fromScene(scene, 0, 0.1, 100, { size: 256 }).texture
  maker.dispose(); dome.geometry.dispose(); dome.material.dispose()
  return env
}
