import { CatmullRomCurve3, Color, Group, Mesh, MeshBasicMaterial, TorusGeometry, TubeGeometry, Vector3 } from 'three'
import { TUBE } from '@game/gfx/night'
import type { P3 } from './studio'
export { TUBE }
/** A real glass tube of light (the game's tubes are flat squares that face its one camera). `light` above 1 glows; the middle is whiter. */
export function tube(points: readonly P3[], color: string, r = 0.2, light = 5, core?: string, closed = false, round = true): Mesh {
  const c = new CatmullRomCurve3(points.map(p => new Vector3(...p)), closed, 'catmullrom', round ? 0.5 : 0.001), m = new Mesh(new TubeGeometry(c, points.length < 3 ? 1 : points.length * 10, r, 12, closed), lit(color, light, core)); m.castShadow = false; return m
}
export function ring(radius: number, r: number, color: string, light = 5, core?: string): Mesh { const m = new Mesh(new TorusGeometry(radius, r, 14, 160).rotateX(Math.PI / 2), lit(color, light, core)); m.castShadow = false; return m }
/** Hot in the middle, coloured at its edge, as a neon tube is. */
export function lit(color: string, light: number, core?: string) {
  const m = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(light) }), hot = { value: new Color(core ?? color).lerp(new Color('#ffffff'), core ? 0.12 : 0.40).multiplyScalar(light * 1.35) }
  m.onBeforeCompile = s => { s.uniforms.uHot = hot; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNo, vEy;').replace('#include <project_vertex>', '#include <project_vertex>\nvNo = normalMatrix * normal; vEy = -mvPosition.xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vNo, vEy; uniform vec3 uHot;').replace('#include <color_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb, uHot, pow(clamp(dot(normalize(vNo), normalize(vEy)), 0.0, 1.0), 3.0));') }
  m.customProgramCacheKey = () => 'lit'; return m
}
export const group = (...o: (Mesh | Group)[]) => { const g = new Group(); g.add(...o); return g }
