import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three'
import type { FoeView } from '../moonBounceArt'
import type { Kind } from '../space'
import { type BounceFrame, type CreatePart, DEAD_Z, Y, pin } from './contract'
import { herd, skinOf } from './foes-bake'
import { HOPPER_MOVE, hopperShape } from './foes-hopper'
import { OCTO_MOVE, octoShape } from './foes-octo'
import { probeShape } from './foes-probe'
import { ufoShape } from './foes-ufo'

/* ============================================================
   THE ALIENS, put where the game says. Each kind is one instanced
   mesh (foes-bake.ts) whose model fills the box the game tests: a
   flat sunlit top to land on, a dark underside with a red-hot light.
   They face the way they travel, turned towards the eye. A stomped
   one is flattened, goes dark and falls behind the trampoline.
   ============================================================ */
const KINDS: readonly Kind[] = ['ufo', 'alien', 'probe', 'octo']
const soft = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
interface Memory { yaw: number; since: number; roll: number }
const AHEAD = 0.52                                                        // turned this far (30 degrees) from side-on towards the eye

export const createFoes: CreatePart = ({ scene, mats, tier }) => {
  const level = tier.layered ? 2 : tier.textures === 512 ? 1 : 0
  const herds = {
    ufo: herd(scene, ufoShape(level), skinOf(mats, 'ufo')), alien: herd(scene, hopperShape(level), skinOf(mats, 'hopper', HOPPER_MOVE)),
    probe: herd(scene, probeShape(level), skinOf(mats, 'probe')), octo: herd(scene, octoShape(level), skinOf(mats, 'octo', OCTO_MOVE)),
  }
  const memory = new WeakMap<FoeView, Memory>(), dummy = new Object3D(), m = new Matrix4(), q = new Quaternion(), e = new Euler(), size = new Vector3()

  function place(o: FoeView, f: BounceFrame, mem: Memory, cue: number) {
    const dead = o.dead ? (f.calm ? 1 : soft(0, 0.2, mem.since)) : 0, t = f.calm ? 0 : o.t, time = f.calm ? 0 : f.now / 1000
    pin(dummy, o.x, o.y, DEAD_Z * dead, f)
    const k = dummy.scale.x, flat = 1 - 0.6 * dead
    let tilt = 0, lean = 0, a = 0, b = 0, blink = 0
    if (o.kind === 'ufo') { lean = f.calm ? 0 : Math.sin(t * 3 + 1.2) * 0.05; tilt = -Math.sign(o.vx) * 0.05; blink = !f.calm && Math.floor(f.v.now / 160) % 2 === 1 ? 1 : 0 }
    else if (o.kind === 'alien') { a = soft(40, 140, o.vy) - 0.5 * soft(40, 140, -o.vy); b = Math.max(-1, Math.min(1, o.vy / 120)); tilt = -Math.sign(o.vx) * Math.max(-0.10, Math.min(0.10, -o.vy / 900)) }
    else if (o.kind === 'probe') { tilt = -Math.sign(o.vx) * 0.07; lean = f.calm ? 0 : Math.sin(t * 5) * 0.03 }
    else { const swing = Math.cos(t * 1.7); a = f.calm ? 0 : swing; lean = f.calm ? 0 : swing * 0.05 }   // arms trail as it swings up and down
    e.set(lean + dead * mem.roll * mem.since * 0.9, mem.yaw, tilt + dead * mem.roll * mem.since * 1.4, 'YXZ'); q.setFromEuler(e)
    m.compose(dummy.position, q, size.set(k, k * flat, k))
    herds[o.kind].put(m, blink, dead, cue, t + time * 0, a, b)
  }

  return {
    update(f, w) {
      const dt = Math.max(0, Math.min(0.05, f.v.dt)), list = f.v.foes
      for (const k of KINDS) herds[k].start()
      for (let pass = 1; pass >= 0; pass--) for (let i = 0; i < list.length; i++) {      // the stomped first: they are behind
        const o = list[i]; if ((o.dead ? 1 : 0) !== pass) continue
        const want = o.vx >= 0 ? -AHEAD : Math.PI + AHEAD
        let mem = memory.get(o)
        if (!mem) memory.set(o, mem = { yaw: want, since: 0, roll: (i % 2 ? 1 : -1) * (0.7 + 0.3 * Math.sin(o.x)) })
        if (pass === 0) mem.since = 0; else if (!f.still) mem.since += dt
        mem.yaw += (want - mem.yaw) * Math.min(1, dt * 7)
        const c = f.cues[i]
        place(o, f, mem, o.dead ? 0 : c === 'safe' ? 1 : c === 'fatal' ? -1 : 0)
        if (!o.dead) w.contact(o.x, Y(o.y), 0, o.w / 2)
      }
      for (const k of KINDS) herds[k].finish()
    },
    showAll() {
      KINDS.forEach((k, i) => {
        const h = herds[k]; h.start()
        for (const dead of [0, 1]) { m.compose(dummy.position.set(40 + i * 30, 90 - dead * 25, 0), q.identity(), size.set(1, 1, 1)); h.put(m, dead, dead, dead ? 0 : 1, 0) }
        h.finish()
      })
    },
    dispose() { for (const k of KINDS) herds[k].dispose() },
  }
}
