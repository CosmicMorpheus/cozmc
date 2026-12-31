import { type BufferGeometry, Color, Group, type InstancedMesh, Matrix4, type Mesh, type Object3D, Quaternion, Euler, Vector3 } from 'three'
import { createBonfire } from '@game/gfx/bonfire'
import { herd, skinOf } from '@game/games/moonbounce3d/foes-bake'
import { HOPPER_MOVE } from '@game/games/moonbounce3d/foes-hopper'
import { OCTO_MOVE } from '@game/games/moonbounce3d/foes-octo'
import { probeShape } from '@game/games/moonbounce3d/foes-probe'
import { createTrampoline } from '@game/games/moonbounce3d/trampoline'
import { blocks, brickLook, KIND } from '@game/games/brick3d/brickShape'
import type { P3, Set } from './studio'

/* The other two games' own things, ready to stand in a cover. */
const shown = <T extends Object3D>(o: T): T => { o.traverse(m => { m.layers.set(0); if ((m as Mesh).isMesh) m.castShadow = m.receiveShadow = true }); return o }
import { hopperWatch, octoWatch, ufoWatch } from './watchers'
export type Alien = 'ufo' | 'alien' | 'probe' | 'octo'
/** Moon Bounce's aliens ('alien' is the green hopper). `turn`: radians about x, y, z; they look along +X at 0, so y = -1.57 looks at us. `a`, `b`: their own movement (the octopus's arms, the hopper's legs), -1 to 1. */
export function alien(set: Set, kind: Alien, o: { at: P3; size?: number; turn?: P3; blink?: number; a?: number; b?: number; time?: number; /** the skin's colour times this (lamps keep theirs) */ tint?: P3; /** change the shape before it is drawn */ shape?: (g: BufferGeometry) => void; stretch?: P3 }): InstancedMesh {
  const make = { ufo: () => [ufoWatch(), ''], alien: () => [hopperWatch(), HOPPER_MOVE], probe: () => [probeShape(2), ''], octo: () => [octoWatch(), OCTO_MOVE] } as const, [g, move] = make[kind](); o.shape?.(g); const h = herd(set.stage, g, skinOf(set.mats, kind === 'alien' ? 'hopper' : kind, move))
  h.start(); h.put(new Matrix4().compose(new Vector3(...o.at), new Quaternion().setFromEuler(new Euler(...(o.turn ?? [0, 0, 0]), 'YXZ')), new Vector3(...(o.stretch ?? [1, 1, 1])).multiplyScalar(o.size ?? 1)), o.blink ?? 0, 0, 0, o.time ?? 0, o.a ?? 0, o.b ?? 0); h.finish(); if (o.tint) { const c = g.attributes.color, t = g.attributes.tag; for (let i = 0; i < c.count; i++) if (t.getX(i) < 0.5) c.setXYZ(i, c.getX(i) * o.tint[0], c.getY(i) * o.tint[1], c.getZ(i) * o.tint[2]) } return shown(h.mesh)
}
/** Moon Bounce's deck: x from -16 to 208, its net at y 6, from z 6 (front) to -16. The flat tube is taken off: lay a tube() along the front rail instead. `dip`: how deep the net gives at `dipX`. */
export function trampoline(set: Set, o: { dipX?: number; dip?: number } = {}): Group {
  const kit = set.kit, part = createTrampoline(kit as never), g = new Group(); part.update({ v: { dipX: o.dipX ?? 96, dip: (o.dip ?? 0) * 2, combo: 0 }, hero: { x: o.dipX ?? 96, y: 122 }, dead: -1, calm: false, now: 0 } as never, { contacts: { count: 0, data: new Float32Array(4) } } as never)
  for (const c of [...kit.scene.children]) if (c.renderOrder !== 6) g.add(c); set.stage.add(shown(g)); return g
}
/** Brick by Brick's bricks: each a cube of side 7 at size 1, its middle at `at`. `open`: which sides stand free, TOP 1, RIGHT 2, BOTTOM 4, LEFT 8 (bricks that touch hide the side between). `kind`: 'settled', 'falling', 'lit'. */
export function bricks(set: Set, list: readonly { at: P3; color: string; size?: number; open?: number; kind?: keyof typeof KIND; dim?: number }[], skin = 'classic'): InstancedMesh {
  const look = brickLook(set.mats); look.dress(skin); const b = blocks(list.length, true, look, set.stage as never), w = { tone: (c: string) => new Color(c) } as never; b.start()
  list.forEach((q, i) => { b.put(w, 0, 0, 7, q.color, KIND[q.kind ?? 'settled'], q.open ?? 15, q.dim ?? 1); b.mesh.setMatrixAt(i, new Matrix4().makeScale(q.size ?? 1, q.size ?? 1, q.size ?? 1).setPosition(...q.at)) }); b.finish(); return shown(b.mesh)
}
/** The bonfire of all three games: burnt logs with embers in a ring of moon stones or grey bricks, with its flame. For a big one add a plume() and sparks(). */
export function bonfire(set: Set, o: { at: P3; across?: number; ring?: 'stones' | 'bricks'; time?: number; flame?: boolean }): Group {
  const f = createBonfire(set.mats, set.kit.tier, { across: o.across, ring: o.ring, detail: 'full' }); f.update(o.time ?? 3); f.object.position.set(...o.at); shown(f.object); f.object.children[1].castShadow = false; f.object.children[1].visible = o.flame !== false; set.stage.add(f.object); return f.object as Group
}
