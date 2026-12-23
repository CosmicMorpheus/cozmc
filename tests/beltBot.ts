/** A plain bot for Belt Breaker, used by the tests to show that every wave can be cleared and how fast a
 * real run scores. It turns to the nearest thing it can shoot, leads it a little, fires when lined up, raises a
 * shield when something is about to hit, and thrusts away from the black hole. It is not a good player. */
import {
  W, H, HEADINGS, HOLE, HUNTERS, BOSS_RADIUS, ROCK_RADIUS, SHOT_SPEED, SHIP_RADIUS,
  headingTo, holeStrength, type BeltState, type Input,
} from '../src/arcade/games/beltBreakerEngine'

const delta = (a: number, b: number, span: number) => { const d = a - b; return d > span / 2 ? d - span : d < -span / 2 ? d + span : d }

export function botInput(s: BeltState): Input {
  const p = s.ship
  if (!p.alive) return {}
  const live = s.intro === 0 && s.gap === 0
  const things: { x: number; y: number; vx: number; vy: number; r: number }[] = [
    ...(live ? s.rocks.map(r => ({ ...r, r: ROCK_RADIUS[r.size] })) : []),
    ...s.hunters.map(h => ({ ...h, r: HUNTERS[h.kind].radius })),
    ...(live && s.boss ? [{ ...s.boss, r: BOSS_RADIUS }] : []),
  ]
  const turnTo = (heading: number) => { const diff = ((heading - p.heading + HEADINGS * 1.5) % HEADINGS) - HEADINGS / 2; return { diff, left: diff < -1, right: diff > 1 } }

  let danger = false
  for (const t of [...things, ...s.enemyShots.map(e => ({ ...e, r: 3 }))]) {
    const dx = delta(t.x, p.x, W), dy = delta(t.y, p.y, H), reach = t.r + SHIP_RADIUS + 14
    if (dx * dx + dy * dy < reach * reach) danger = true
  }
  const shield = danger && p.safe === 0 && p.shield === 0 && s.tick % 2 === 0   // a tap, so it can be raised again

  // keep clear of the black hole before anything else
  const hx = p.x - HOLE.x, hy = p.y - HOLE.y
  if (holeStrength(s) > 0 && hx * hx + hy * hy < 150 * 150) {
    const away = turnTo(headingTo(hx, hy))
    return { left: away.left, right: away.right, thrust: Math.abs(away.diff) < 24, fire: true, shield }
  }

  let best: (typeof things)[number] | null = null, nearest = Infinity
  for (const t of things) { const dx = delta(t.x, p.x, W), dy = delta(t.y, p.y, H), d = dx * dx + dy * dy; if (d < nearest) { nearest = d; best = t } }
  if (!best) return { shield }
  const d = Math.sqrt(nearest), lead = d / SHOT_SPEED
  const aim = turnTo(headingTo(delta(best.x + best.vx * lead, p.x, W), delta(best.y + best.vy * lead, p.y, H)))
  const speed2 = p.vx * p.vx + p.vy * p.vy
  return {
    left: aim.left, right: aim.right, shield,
    fire: Math.abs(aim.diff) <= 4 && d < 400,
    thrust: d > 300 && Math.abs(aim.diff) < 8 && speed2 < 2.2 * 2.2,
  }
}
