import { BufferAttribute, type BufferGeometry, CatmullRomCurve3, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, LatheGeometry, type Matrix4, type MeshStandardMaterial, type Scene, SphereGeometry, SplineCurve, TubeGeometry, Vector2, Vector3 } from 'three'
import type { Materials } from '../../gfx/contract'
import { assemble, dress, type Dress, type StuffName } from '../../gfx/materials'
import { KEPT_SUN, litBy } from '../../gfx/night'
import { subject } from './contract'

/* ============================================================
   WHAT THE FOUR ALIENS SHARE. Each is built from real shapes in real
   materials (gfx/materials.ts: dress, assemble, mats.real), with two
   numbers more on every corner:
     tag.x  which light it is: 1 a lamp that blinks, 2 a steady light,
            3 the red-hot underside, 4 a light that turns green when
            the top is safe to land on
     tag.y  how much it moves, for the kind's own few lines of shader
   and is drawn as one instanced mesh, with two sets of four numbers
   for each alien:
     inst   blink 0/1, stomped 0 to 1, cue (-1 deadly, 1 safe), time
     act    the kind's own
   Models are measured from the middle of the box the game tests,
   y up, facing +x.
   All four have the sunlight they had before the night (litBy, in
   gfx/night.ts) and a quarter more, because the sky behind them is
   brighter now; and they catch a cool white rim light along their upper
   edges (RIM). With the red-hot underside that says the game's rule at a
   glance: white top is safe, red belly is not. The rim is a sheen on the
   surface itself: it adds no halo, changes no outline, stays under the
   glow pass, and leaves the red underside alone.
   ============================================================ */
export const MOST = 16
export type Move = number | ((x: number, y: number, z: number) => number)

export class Model {
  private list: BufferGeometry[] = []; private tags: number[] = []
  /** `light`: tag.x. `move`: tag.y, a number or worked out from where each corner is. `tone`: the colour at each corner, times this (a grey, or red, green, blue). */
  add(g: BufferGeometry, stuff: StuffName, o: Dress = {}, light = 0, move: Move = 0, tone?: (x: number, y: number, z: number) => number | readonly [number, number, number]) {
    const d = dress(g, stuff, o), p = d.attributes.position, c = d.attributes.color
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      this.tags.push(light, typeof move === 'number' ? move : move(x, y, z))
      if (tone) { const t = tone(x, y, z), [r, g_, b] = typeof t === 'number' ? [t, t, t] : t; c.setXYZ(i, c.getX(i) * r, c.getY(i) * g_, c.getZ(i) * b) }
    }
    this.list.push(d); return this
  }
  done(): BufferGeometry {
    const g = assemble(this.list); g.setAttribute('tag', new BufferAttribute(new Float32Array(this.tags), 2))
    return g
  }
}

/** Push a shape's corners about: `by` gives each one's new place. Normals are worked out again. */
export function warp<G extends BufferGeometry>(g: G, by: (p: Vector3) => void): G {
  const at = g.attributes.position, p = new Vector3()
  for (let i = 0; i < at.count; i++) { by(p.fromBufferAttribute(at, i)); at.setXYZ(i, p.x, p.y, p.z) }
  g.computeVertexNormals(); return g
}
/** A profile drawn through a few points, as a smooth curve of `n` steps: a turned shape with no corners in its outline. The ends are kept. */
export const curved = (profile: readonly (readonly [number, number])[], n: number): [number, number][] =>
  new SplineCurve(profile.map(([r, y]) => new Vector2(r, y))).getPoints(n).map((p, i) => [i === 0 || i === n ? profile[i ? profile.length - 1 : 0][0] : Math.max(0, p.x), p.y])
/** Turned on a lathe: [radius, y] from the bottom up. `from`, `part`: a part of the way round. */
export const turned = (profile: readonly (readonly [number, number])[], sides: number, from = 0, part = Math.PI * 2) => new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), sides, from, part)
export const ball = (r: number, x: number, y: number, z: number, across: number, down: number, sx = 1, sy = 1, sz = 1) => new SphereGeometry(r, across, down).scale(sx, sy, sz).translate(x, y, z)
/** A tube along a curve through `points`, its radius from `r0` to `r1`. */
export function tube(points: readonly (readonly [number, number, number])[], r0: number, r1: number, steps: number, sides: number): BufferGeometry {
  const g = new TubeGeometry(new CatmullRomCurve3(points.map(p => new Vector3(...p))), steps, 1, sides), at = g.attributes.position, n = g.attributes.normal
  // TubeGeometry lays its rings out one after another: move each corner in or out along its normal
  for (let i = 0; i < at.count; i++) { const u = Math.floor(i / (sides + 1)) / steps, r = r0 + (r1 - r0) * u - 1; at.setXYZ(i, at.getX(i) + n.getX(i) * r, at.getY(i) + n.getY(i) * r, at.getZ(i) + n.getZ(i) * r) }
  return g
}

/** The rim light: its colour (cool white, not one of the game's signal colours) and strength. Never more than 0.75: the glow pass starts at 0.9, and above that a pale hull washes out. */
const RIM = /* glsl */`
{ float rim_ = pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), 2.8) * smoothstep(-0.55, 0.25, geometryNormal.y);
  reflectedLight.directSpecular += vec3(0.50, 0.66, 0.90) * (0.70 * rim_ * (1.0 - vInst.y)); }`
const LIT = /* glsl */`
{ float alive = 1.0 - vInst.y, safe = max(vInst.z, 0.0), fatal = max(-vInst.z, 0.0); int t = int(vTag.x + 0.5); vec3 e = totalEmissiveRadiance; float l = dot(e, vec3(0.4));
  if (t == 1) e = mix(e, l * vec3(1.0, 0.30, 0.05) * 1.5, vInst.x);                 // lamps: orange on the game's blink
  if (t == 1 || t == 4) e = mix(e, l * vec3(0.22, 1.0, 0.28) * 1.7, safe);          // safe to land on: green
  if (t == 3) e *= 1.04 + 0.26 * sin(vInst.w * 7.0) + 1.95 * fatal;                  // the underside: it kills
  totalEmissiveRadiance = e * alive; diffuseColor.rgb *= 1.0 - (t == 0 ? 0.6 : 0.92) * vInst.y; }`

/** The lit material of one kind. `move`: shader lines that may change `transformed`, reading tag.y, inst and act. */
export function skinOf(mats: Materials, name: string, move = ''): MeshStandardMaterial {
  return mats.real({ own: `foe ${name}`, patch: s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 tag; attribute vec4 inst, act; varying vec2 vTag; varying vec4 vInst;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvTag = tag; vInst = inst;\n${move}`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTag; varying vec4 vInst;').replace('#include <lights_physical_fragment>', `${LIT}\n#include <lights_physical_fragment>`).replace('#include <lights_fragment_begin>', litBy(`${KEPT_SUN} * 1.25`)).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${RIM}`)
  } })
}

/** All the aliens of one kind: one draw call. */
export function herd(scene: Scene, g: BufferGeometry, m: MeshStandardMaterial) {
  const mesh = subject(new InstancedMesh(g, m, MOST)), inst = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage), act = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage)
  g.setAttribute('inst', inst); g.setAttribute('act', act); g.userData.shadowCoarser = 2.2      // its shadow falls far below it: a rough shape is enough
   mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; scene.add(mesh)
  let used = 0
  return {
    mesh,
    start() { used = 0 },
    put(at: Matrix4, blink: number, dead: number, cue: number, time: number, a = 0, b = 0) {
      if (used >= MOST) return
      mesh.setMatrixAt(used, at); inst.setXYZW(used, blink, dead, cue, time); act.setXYZW(used, a, b, 0, 0); used++
    },
    finish() { mesh.count = used; mesh.visible = used > 0; if (used) { mesh.instanceMatrix.needsUpdate = inst.needsUpdate = act.needsUpdate = true } },
    dispose() { g.dispose(); mesh.dispose() },
  }
}
export type Herd = ReturnType<typeof herd>
