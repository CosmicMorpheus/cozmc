import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, SphereGeometry } from 'three'
import { HELMETS } from '../space'
import { type CreatePart, subject, Y } from './contract'

/* STUB (Part D replaces this file): a plain ball in each skin's shell colour, its visor, the antenna and the trail. */
const TRAIL = 41                                                          // the game keeps 40 points, and the astronaut is the last

export const createHero: CreatePart = ({ scene, mats }) => {
  const ball = new SphereGeometry(6, 32, 20), glass = new SphereGeometry(5.2, 24, 16, 0, Math.PI, 0.7, 1.5), mast = new CylinderGeometry(0.35, 0.35, 2, 8)
  const green = mats.surface({ color: '#8dff6a', rough: 0.4 })
  const skins = Object.entries(HELMETS).map(([id, h]) => {
    const g = new Group(), shell = mats.surface({ color: h.shell || '#b06bff', rough: 0.3 })
    const visor = new Mesh(glass, mats.surface({ color: h.visor, rough: 0.12, clearcoat: 1 })), antenna = new Mesh(mast, green)
    visor.position.z = 1.1; antenna.position.set(-4, 6, 0)
    g.add(new Mesh(ball, shell), visor, antenna); subject(g); g.visible = false; scene.add(g)
    return { id, g, shell }
  })
  const hue = new Color()

  // the trail: one ribbon, rewritten in place
  const at = new BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(DynamicDrawUsage), tint = new BufferAttribute(new Float32Array(TRAIL * 8), 4).setUsage(DynamicDrawUsage)
  const ribbon = new BufferGeometry().setAttribute('position', at).setAttribute('color', tint)
  ribbon.setIndex(Array.from({ length: TRAIL - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3]).flat())
  const paint = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide })
  const trail = subject(new Mesh(ribbon, paint), false)
  trail.frustumCulled = false; trail.renderOrder = -5; scene.add(trail)

  return {
    update(f) {
      const h = f.hero, s = f.s
      for (const k of skins) {
        const on = k.g.visible = !!h && (k.id === s.skin || (k.id === 'classic' && !HELMETS[s.skin]))
        if (!on || !h) continue
        k.g.position.set(h.x, Y(h.y), 0); k.g.scale.set(h.sx, h.sy, (h.sx + h.sy) / 2)
        k.g.rotation.set(0, h.look * 0.6, Math.max(-0.3, Math.min(0.3, -h.vx / 1500)))
        if (k.id === 'blackhole') k.shell.color.copy(hue.setHSL(((f.now / 1000) * 140 / 360) % 1, 0.9, 0.68))
      }
      const pts = s.trail, n = h && s.phase === 'fly' ? pts.length + 1 : pts.length
      const c = hue.set(HELMETS[s.skin]?.trail ?? '#8dff6a')
      for (let i = 0; i < n; i++) {
        const p = pts[i] ?? h!, a = pts[Math.max(0, i - 1)] ?? p, b = pts[i + 1] ?? h ?? p, dx = b.x - a.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1, fresh = 1 - (n - 1 - i) / TRAIL
        at.setXYZ(i * 2, p.x - dy / d * fresh, Y(p.y) + dx / d * fresh, -7); at.setXYZ(i * 2 + 1, p.x + dy / d * fresh, Y(p.y) - dx / d * fresh, -7)
        tint.setXYZW(i * 2, c.r, c.g, c.b, fresh * fresh * 0.8); tint.setXYZW(i * 2 + 1, c.r, c.g, c.b, fresh * fresh * 0.8)
      }
      at.needsUpdate = tint.needsUpdate = true; ribbon.setDrawRange(0, Math.max(0, n - 1) * 6); trail.visible = n > 1
    },
    showAll() { skins.forEach((k, i) => { k.g.visible = true; k.g.position.set(40 + i * 15, 60, 0) }); trail.visible = true; ribbon.setDrawRange(0, 6) },
    dispose() { for (const g of [ball, glass, mast, ribbon]) g.dispose(); paint.dispose() },
  }
}
