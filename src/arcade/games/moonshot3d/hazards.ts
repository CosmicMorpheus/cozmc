import { BoxGeometry, Color, CylinderGeometry, Group, IcosahedronGeometry, LatheGeometry, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry, Vector2 } from 'three'
import { type CreatePart, pin, pool, subject, Y } from './contract'

/* STUB (Part E replaces this file): rock, satellite, octo and black hole as plain shapes at the sizes the game tests. */
export const createHazards: CreatePart = ({ scene, mats, rules }) => {
  const stone = new IcosahedronGeometry(5, 3), body = new BoxGeometry(4, 5, 4), wing = new BoxGeometry(4.5, 5, 0.4), mast = new CylinderGeometry(0.3, 0.3, 14, 8), bulb = new SphereGeometry(0.8, 12, 8)
  const head = new LatheGeometry([[0, 10.8], [2.4, 10.3], [4.2, 8.6], [4.8, 6.2], [4.4, 3], [3.6, 0.2]].map(([x, y]) => new Vector2(x, y)), 24), arm = new CylinderGeometry(0.8, 0.5, 5, 8), eye = new SphereGeometry(1.1, 12, 8)
  const ring = (r: number, wide: number) => new RingGeometry(r - wide, r, 72, 1), pull = ring(36, 1), sling = ring(16, 1), disk = new RingGeometry(7, 13, 48, 1), edge = ring(6.5, 1), core = new RingGeometry(0, 6, 32, 1), heart = new RingGeometry(0, 2.2, 16, 1)
  const rock = mats.surface({ color: '#a89a88', rough: 0.88, detail: 'rock', normal: 0.9 }), foil = mats.surface({ color: '#f2c45c', rough: 0.32, metal: 0.7, detail: 'foil', normal: 0.4 })
  const cells = mats.surface({ color: '#2a4fd6', rough: 0.25, metal: 0.2 }), steel = mats.surface({ color: '#9aa0ad', rough: 0.35, metal: 0.8, detail: 'metal', normal: 0.2 })
  const lampOn = mats.surface({ color: '#ff2d2d', rough: 0.5, emissive: '#ff2d2d', glow: 2.5 }), lampOff = mats.surface({ color: '#ff2d2d', rough: 0.5 })
  const skin = mats.surface({ color: '#ff5a7a', rough: 0.38, detail: 'skin', normal: 0.5 }), claw = mats.surface({ color: '#ff2d2d', rough: 0.4 }), white = mats.surface({ color: '#ffffff', rough: 0.3 })
  // rings are pictures on the play plane, not lit things. Opaque, so renderOrder alone sorts them with everything else.
  const own: MeshBasicMaterial[] = [], paint = (c: string, k = 1) => { const m = new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), depthWrite: false }); own.push(m); return m }
  const RINGS = [[pull, '#7a4fc4'], [disk, '#b06bff'], [sling, '#ffb020'], [core, '#000000'], [edge, '#ff2d2d'], [heart, '#ff2d2d']] as const
  const live = RINGS.map(([, c]) => paint(c)), dead = RINGS.map(([, c], i) => paint(i === 3 ? c : '#3a2a5a', 0.8))

  const rocks = pool(16, () => subject(new Mesh(stone, rock)), scene)
  const sats = pool(16, () => {
    const g = new Group(), l = new Mesh(wing, cells), r = new Mesh(wing, cells), lamp = new Mesh(bulb, lampOn)
    l.position.x = -4.25; r.position.x = 4.25; lamp.position.y = 6.2
    g.add(new Mesh(body, foil), l, r, new Mesh(mast, steel), lamp)
    return subject(g)
  }, scene)
  const octos = pool(16, () => {
    const g = new Group(); g.add(new Mesh(head, skin))
    for (const s of [-1, 1]) { const e = new Mesh(eye, white), a = new Mesh(arm, skin), c = new Mesh(eye, claw); e.position.set(s * 1.8, 6.4, 4.2); a.position.set(s * 5, 6, 0); a.rotation.z = s * -0.4; c.position.set(s * 6, 9, 0); g.add(e, a, c) }
    return subject(g)
  }, scene)
  const holes = pool(16, () => { const g = new Group(); RINGS.forEach(([geo], i) => { const m = new Mesh(geo, live[i]); m.renderOrder = -4 + i * 0.1; m.position.z = i * 0.01; g.add(m) }); return subject(g, false) }, scene)
  const grip = subject(new Group())                                       // the arms that close over the astronaut
  for (const s of [-1, 1]) { const a = new Mesh(arm, skin), c = new Mesh(eye, claw); a.position.set(s * 6.5, 6, 0); a.scale.y = 2; c.position.set(s * 5.5, 12, 0); grip.add(a, c) }
  scene.add(grip)

  return {
    update(f, w) {
      const s = f.s
      for (const p of [rocks, sats, octos, holes]) p.start()
      grip.visible = false
      for (const o of w.visible) {
        const t = s.calm ? 0 : o.t
        if (o.kind === 'rock') {                                          // no bob: the game tests the unbobbed place
          const g = rocks.take(); if (g) { g.position.set(o.x, Y(o.y), 0); g.rotation.set(o.x, t * 0.4, 0) }
          w.contact(o.x, Y(o.y), 0, 5)
        } else if (o.kind === 'sat') {
          const g = sats.take(); if (g) { g.position.set(o.x, Y(o.y), 0); g.rotation.y = Math.sin(t * 0.7) * 0.2; (g.children[4] as Mesh).material = s.calm || Math.floor(t * 3) % 2 ? lampOn : lampOff }
        } else if (o.kind === 'octo') {
          const g = octos.take(), held = s.hold === o && s.phase === 'grabbed'; if (g) pin(g, o.x, rules.GROUND, -10, f)
          w.contact(o.x, 4, -10, 5)
          if (held) { grip.visible = true; pin(grip, o.x, rules.GROUND, 7, f) }
        } else if (o.kind === 'hole') {
          const g = holes.take(); if (!g) continue
          const spent = o.used && s.hold !== o
          g.position.set(o.x, Y(o.y), -1)
          g.children.forEach((c, i) => { (c as Mesh).material = (spent ? dead : live)[i]; c.visible = !spent || (i !== 0 && i !== 2 && i !== 5) })
        }
      }
      for (const p of [rocks, sats, octos, holes]) p.finish()
    },
    showAll() {
      [rocks, sats, octos, holes].forEach((p, i) => { p.all[0].visible = true; p.all[0].position.set(40 + i * 35, 60, 0); p.all[0].children.forEach(c => { c.visible = true }) })
      if (holes.all[1]) { holes.all[1].visible = true; holes.all[1].children.forEach((c, i) => { (c as Mesh).material = dead[i] }) }
      (sats.all[1].children[4] as Mesh).material = lampOff; sats.all[1].visible = true; grip.visible = true; grip.position.set(100, 30, 0)
    },
    dispose() { for (const g of [stone, body, wing, mast, bulb, head, arm, eye, pull, sling, disk, edge, core, heart]) g.dispose(); own.forEach(m => m.dispose()) },
  }
}
