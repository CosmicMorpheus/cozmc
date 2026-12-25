import { BoxGeometry, ConeGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh } from 'three'
import { type CreatePart, pin, pool, subject, Y } from './contract'

/* STUB (Part E replaces this file): fuel, pad, bonfire, coins and the distance flags as plain shapes. */
export const createHelpers: CreatePart = ({ scene, mats, rules }) => {
  const can = new BoxGeometry(9.6, 10, 6), top = new BoxGeometry(20, 1.4, 8), leg = new CylinderGeometry(1, 1, 1, 10), log = new CylinderGeometry(1.2, 1.2, 14, 10).rotateZ(Math.PI / 2)
  const flame = new ConeGeometry(4, 11, 12), disc = new CylinderGeometry(3, 3, 0.7, 24).rotateX(Math.PI / 2), pole = new BoxGeometry(1, 12, 1), cloth = new BoxGeometry(5, 3, 0.4), scorch = new CylinderGeometry(5, 5, 0.4, 16)
  const steel = mats.surface({ color: '#9aa0ad', rough: 0.35, metal: 0.8, detail: 'metal', normal: 0.2 }), gold = mats.surface({ color: '#ffd13a', rough: 0.25, metal: 0.65, emissive: '#ffd13a', glow: 0.12 })
  const red = mats.surface({ color: '#e0382a', rough: 0.42, detail: 'metal', normal: 0.2 }), cyan = mats.surface({ color: '#59e6ff', rough: 0.55, detail: 'fabric', normal: 0.4, emissive: '#59e6ff', glow: 0.8 })
  const bark = mats.surface({ color: '#5a3a1a', rough: 0.9, detail: 'bark', normal: 0.8 }), black = mats.surface({ color: '#101013', rough: 0.95 }), green = mats.surface({ color: '#4aa83a', rough: 0.6 })

  const fuels = pool(16, () => subject(new Mesh(can, red)), scene), spent = pool(16, () => subject(new Mesh(scorch, black)), scene)
  const pads = pool(16, () => {
    const g = new Group(), lid = new Mesh(top, cyan)
    g.add(lid); for (const x of [-7, 0, 7]) { const l = new Mesh(leg, steel); l.position.x = x; g.add(l) }
    return subject(g)
  }, scene)
  const fires = pool(16, () => { const g = new Group(), a = new Mesh(log, bark), b = new Mesh(flame, mats.glow('#ff8a1f', 2)); a.position.y = 1.2; b.position.y = 7; g.add(a, b); subject(g); b.castShadow = false; b.renderOrder = 10; return g }, scene)
  const flags = pool(4, () => { const g = new Group(), a = new Mesh(pole, steel), b = new Mesh(cloth, green); a.position.set(0.5, 6, 0); b.position.set(3.5, 10.5, 0); g.add(a, b); return subject(g) }, scene)
  const coins = subject(new InstancedMesh(disc, gold, 48)), m = new Matrix4()
  coins.frustumCulled = false; scene.add(coins)

  return {
    update(f, w) {
      const calm = f.s.calm
      let n = 0
      for (const p of [fuels, spent, pads, fires, flags]) p.start()
      for (const o of w.visible) {
        if (o.kind === 'fuel') {
          const g = (o.used ? spent : fuels).take(); if (g) g.position.set(o.x, o.used ? 0.2 : 5, 0)
          if (!o.used) w.contact(o.x, 4, 0, 5)
        } else if (o.kind === 'pad') {
          const g = pads.take(); if (!g) continue
          const lid = 4 - (o.squash ?? 0) * 3                              // the top face
          g.position.set(o.x, 0, 0); g.children[0].position.y = lid - 0.7
          for (let i = 1; i < 4; i++) { g.children[i].scale.y = Math.max(0.1, lid - 1.4); g.children[i].position.y = Math.max(0.1, lid - 1.4) / 2 }
          w.contact(o.x, 2, 0, 8)
        } else if (o.kind === 'fire') {
          const g = fires.take(); if (!g) continue
          if (o.used) pin(g, o.x, rules.GROUND, -10, f); else { g.position.set(o.x, 0, 0); g.scale.setScalar(1) }
          g.children[1].visible = !o.used; g.children[1].scale.y = calm ? 1 : 0.9 + 0.1 * Math.sin(o.t * 14)
          if (!o.used) w.light(1, o.x, 8, 6, '#ff8a1f', 500)
          w.contact(o.x, 1.5, 0, 6)
        } else if (o.kind === 'coin' && !o.used && n < 48) {
          const c = Math.cos(calm ? 0 : o.t * 5), turn = Math.acos(Math.max(-0.98, Math.min(0.98, c)))   // never quite edge-on
          coins.setMatrixAt(n++, m.makeRotationY(turn).setPosition(o.x, Y(o.y), 0))
        }
      }
      coins.count = n; coins.instanceMatrix.needsUpdate = true
      const m0 = Math.floor((f.camX - rules.START_X) / rules.PX_PER_M / 100) * 100
      for (let d = Math.max(100, m0); d <= m0 + 300; d += 100) {
        const g = flags.take(); if (!g) break
        g.position.set(rules.START_X + d * rules.PX_PER_M, 0, -4); (g.children[1] as Mesh).material = d % 1000 ? green : gold
      }
      for (const p of [fuels, spent, pads, fires, flags]) p.finish()
    },
    showAll() {
      [fuels, spent, pads, fires, flags].forEach((p, i) => { p.all[0].visible = true; p.all[0].position.set(20 + i * 30, 20, 0); p.all[0].children.forEach(c => { c.visible = true }) })
      coins.count = 1; coins.setMatrixAt(0, m.makeTranslation(180, 40, 0)); coins.instanceMatrix.needsUpdate = true
    },
    dispose() { for (const g of [can, top, leg, log, flame, disc, pole, cloth, scorch]) g.dispose(); coins.dispose() },
  }
}
