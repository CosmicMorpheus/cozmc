import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry } from 'three'
import { DUST } from '../moonshotArt'
import { type CreatePart, subject, Y } from './contract'

/* STUB: dust, sparks and exhaust as quads stretched along their flight, and the light of the muzzle and of an explosion. */
const MOST = 256
export const createFx: CreatePart = ({ scene, rules }) => {
  const quad = new PlaneGeometry(1, 1), paint = new MeshBasicMaterial({ depthWrite: false })
  const bits = subject(new InstancedMesh(quad, paint, MOST), false), m = new Matrix4(), colour = new Color()
  bits.instanceMatrix.setUsage(DynamicDrawUsage); bits.setColorAt(0, colour); bits.frustumCulled = false; bits.renderOrder = 10; scene.add(bits)
  return {
    update(f, w) {
      const s = f.s
      let n = 0
      if (!s.calm) for (const b of s.bits) {
        if (n >= MOST) break
        const vx = b.vx ?? 0, vy = -(b.vy ?? 0), v = Math.hypot(vx, vy), long = Math.max(1, Math.min(6, v / 120 + 1)), c = v > 1 ? vx / v : 1, sn = v > 1 ? vy / v : 0
        m.set(c * long, -sn, 0, b.x, sn * long, c, 0, Y(b.y), 0, 0, 1, 8, 0, 0, 0, 1)
        bits.setMatrixAt(n, m); bits.setColorAt(n++, colour.set(DUST[b.color] ?? b.color))
      }
      bits.count = n; bits.instanceMatrix.needsUpdate = true; if (bits.instanceColor) bits.instanceColor.needsUpdate = true
      if (s.flash > 0 && !s.calm) {
        const a = (s.angle * Math.PI) / 180, first = s.phase === 'fly' && s.phaseT < 0.5 && f.camX < 60
        if (first) w.light(3, rules.PIVOT_X + Math.cos(a) * 18, Y(rules.PIVOT_Y - Math.sin(a) * 18), 8, '#ffd13a', 900 * s.flash)
        else if (f.hero) w.light(2, f.hero.x, 6, 8, '#ff8a1f', 900 * s.flash)
      }
    },
    showAll() { bits.count = 1; bits.setMatrixAt(0, m.makeTranslation(60, 80, 8)); bits.instanceMatrix.needsUpdate = true },
    dispose() { quad.dispose(); paint.dispose(); bits.dispose() },
  }
}
