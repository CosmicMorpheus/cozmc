import type { Mesh } from 'three'
import { type CreatePart, type MoonFrame, pool, subject, Y } from './contract'
import { painter } from './hazards-bake'
import { createHole } from './hazards-hole'
import { createOctopuses } from './hazards-octo'
import { createRocks } from './hazards-rock'
import { createSatellites } from './hazards-sat'

/* ============================================================
   THE COURSE'S HAZARDS. Each has a file of its own beside this one;
   here they are put where the game says. Outlines match what the game
   tests: rock 5, satellite 7, octopus 5 about a point 6 up (arms, boom
   and dish may reach further), and the black hole's rings at exactly
   the distances that count.
   ============================================================ */
export const createHazards: CreatePart = kit => {
  const { scene } = kit, draw = painter(kit.gl, kit.maps)
  let rock!: ReturnType<typeof createRocks>, sat!: ReturnType<typeof createSatellites>, octo!: ReturnType<typeof createOctopuses>, hole!: ReturnType<typeof createHole>
  let rocks!: ReturnType<typeof pool<Mesh>>, sats!: ReturnType<typeof pool<Mesh>>
  return {
    // one kind to a slice: together they would hold the page for a moment, and they are made while the player may already be aiming
    make: [
      () => { rock = createRocks(kit, draw) }, () => { sat = createSatellites(kit, draw) }, () => { octo = createOctopuses(kit, draw) }, () => { hole = createHole(kit, draw) },
      () => { rocks = pool<Mesh>(16, i => subject(rock.make(i)), scene); sats = pool<Mesh>(16, () => subject(sat.make(), false), scene) },
    ],
    get build() { return draw.steps() },
    update(f, w) {
      const s = f.s
      rocks.start(); sats.start(); octo.start(); hole.start()
      for (const o of w.visible) {
        const t = s.calm ? 0 : o.t
        if (o.kind === 'rock') {                                          // no bob: the game tests the unbobbed place
          const g = rocks.take(); if (!g) continue
          rock.dress(g, Math.floor(o.x / 37) & 3); g.position.set(o.x, Y(o.y), 0); g.rotation.set(0.3 + t * 0.13, o.x + t * 0.38, 0.2)
          w.contact(o.x, Y(o.y), 0, 5)
        } else if (o.kind === 'sat') {
          const g = sats.take(); if (!g) continue
          g.position.set(o.x, Y(o.y), 0); g.rotation.set(0.16, -0.50 + Math.sin(t * 0.5) * 0.16, 0.10 + Math.sin(t * 0.37 + 1) * 0.04); sat.lamp(g, s.calm || Math.floor(t * 3) % 2 === 1)
        } else if (o.kind === 'octo') {
          octo.add(f, o.x, t, s.calm, s.hold === o && s.phase === 'grabbed' ? (s.calm ? 9 : s.phaseT) : -1); w.contact(o.x, 4, -10, 7.5)
        } else if (o.kind === 'hole') {
          const eating = s.hold === o; hole.add(o.x, o.y, t, o.used && !eating, eating && !s.calm ? s.phaseT : -1); if (f.hero && !o.used && s.phase === 'fly') hole.guard(o.x, o.y, t, Math.hypot(o.x - f.hero.x, o.y - f.hero.y))
        }
      }
      rocks.finish(); sats.finish(); octo.finish(); hole.finish()
    },
    showAll() {
      for (const i of [0, 1, 2, 3]) { const o = rocks.all[i]; rock.dress(o, i); o.visible = true; o.position.set(20 + i * 20, 100, 0) }
      for (const i of [0, 1]) { const o = sats.all[i]; o.visible = true; o.position.set(110 + i * 30, 90, 0); sat.lamp(o, i === 0) }
      octo.start(); octo.add({ camX: 0, camY: 0, jx: 0, jy: 0, hero: null } as unknown as MoonFrame, 60, 0, false, -1); octo.finish()
      hole.start(); hole.add(140, 64, 0, false, -1); hole.guard(140, 64, 0, 5); hole.finish()
    },
    dispose() { rock?.dispose(); sat?.dispose(); octo?.dispose(); hole?.dispose() },
  }
}
