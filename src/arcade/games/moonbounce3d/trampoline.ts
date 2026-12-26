import { BoxGeometry, Mesh, PlaneGeometry } from 'three'
import { type CreatePart, NET, NET_BACK, NET_FRONT, NET_X0, NET_X1, netY, subject } from './contract'

/* GREY BOX, to be replaced by builder 2: the net as a strip that dips where the game says, a rail and its posts. DESIGN-mb.md, "The trampoline". */
export const createTrampoline: CreatePart = ({ scene, mats }) => {
  const long = NET_X1 - NET_X0, deep = NET_FRONT - NET_BACK, mid = (NET_FRONT + NET_BACK) / 2
  const strip = new PlaneGeometry(long, deep, long / 2, 1); strip.rotateX(-Math.PI / 2); strip.translate((NET_X0 + NET_X1) / 2, 0, mid)
  const net = subject(new Mesh(strip, mats.surface({ color: '#2a8fa6', rough: 0.6, detail: 'fabric', emissive: '#59e6ff', glow: 0.25 })), false)
  net.frustumCulled = false
  const steel = mats.surface({ color: '#8a8a98', rough: 0.4, metal: 0.8, detail: 'metal' })
  const bar = new BoxGeometry(long, 1.2, 1.2), post = new BoxGeometry(1.2, NET - 1, 1.2), owned = [strip, bar, post]
  const rail = subject(new Mesh(bar, steel)); rail.position.set((NET_X0 + NET_X1) / 2, NET - 0.7, NET_FRONT + 0.6); scene.add(net, rail)
  for (let x = 6 - 48; x < NET_X1; x += 16) { const p = subject(new Mesh(post, steel)); p.position.set(x + 0.5, (NET - 1) / 2, NET_FRONT + 0.6); scene.add(p) }
  const at = strip.attributes.position
  return {
    update(f) {
      for (let i = 0; i < at.count; i++) at.setY(i, netY(at.getX(i), f.v.dipX, f.v.dip))
      at.needsUpdate = true
    },
    showAll() {},
    dispose() { owned.forEach(g => g.dispose()) },
  }
}
