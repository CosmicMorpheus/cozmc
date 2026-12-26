import { BoxGeometry, Group, Mesh, SphereGeometry } from 'three'
import { BOX, type CreatePart, HERO_SCALE, R, WRAP, Y, subject } from './contract'

/* GREY BOX, to be replaced by builder 1: the astronaut as a block the size of what the game tests, with a helmet.
   Two of them, so that one can leave on one side while the other comes in on the other. DESIGN-mb.md, "The astronaut". */
export const createHero: CreatePart = ({ scene, mats }) => {
  const suit = mats.surface({ color: '#e9e7e1', rough: 0.8, detail: 'fabric' }), shell = mats.surface({ color: '#e9e6de', rough: 0.35 })
  const body = new BoxGeometry(BOX * 2, R + BOX, 5), ball = new SphereGeometry(6 * HERO_SCALE, 20, 12)
  const make = () => {
    const g = new Group(), b = new Mesh(body, suit), h = new Mesh(ball, shell)
    b.position.y = (BOX - R) / 2; h.position.y = BOX - 0.4; g.add(b, h); scene.add(subject(g)); return g
  }
  const one = make(), two = make()
  return {
    update(f, w) {
      const p = f.hero, shown = f.dead < 0
      one.visible = shown; two.visible = shown && (p.x < 12 || p.x > 180)
      one.position.set(p.x, Y(p.y), 0); two.position.set(p.x < 96 ? p.x + WRAP : p.x - WRAP, Y(p.y), 0)
      if (shown) w.contact(p.x, Y(p.y), 0, R)
    },
    showAll() { one.visible = two.visible = true; one.position.set(96, 60, 0); two.position.set(120, 60, 0) },
    dispose() { body.dispose(); ball.dispose() },
  }
}
