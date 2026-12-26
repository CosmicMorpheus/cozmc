import { BoxGeometry, Mesh } from 'three'
import { type CreatePart, PANEL, subject, Y } from './contract'

/* SKELETON (builder 1 replaces it): the astronaut who watches the work, as a white block standing where they will stand. */
export const createCrew: CreatePart = ({ scene, mats }) => {
  const g = new BoxGeometry(11, 26, 8), body = subject(new Mesh(g, mats.surface({ color: '#e9e7e1', rough: 0.9, detail: 'fabric' })))
  body.position.set(PANEL.crew.x + PANEL.crew.w / 2, 13, -12); scene.add(body)
  return {
    update(_f, w) { w.contact(body.position.x, Y(142), body.position.z, 6) },
    showAll() {},
    dispose() { g.dispose() },
  }
}
