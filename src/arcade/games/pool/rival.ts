import { H, POCKETS, R, W, ball, step, strike, type Ball, type Hit } from './physics'
import { legal, other, rule, type Groups, type Side } from './eightball'

/* The computer player. It has no special powers: it tries shots on a copy of the table, with the same physics and the
   same cue as the player, picks one, and then its hand shakes. How much it shakes, and how far ahead it looks, is its level. */
export type Level = 0 | 1 | 2
export const LEVELS = [
  { name: 'Rookie', shake: 1.5, force: .12, looks: 3, leaves: 0 },
  { name: 'Regular', shake: .55, force: .06, looks: 6, leaves: 40 },
  { name: 'Pro', shake: .12, force: .02, looks: 9, leaves: 70 },
] as const
export type Shot = { angle: number, power: number, side: number, top: number }
export type Plan = { shot: Shot, spot?: { x: number, y: number } }
export type Situation = { balls: Ball[], side: Side, groups: Groups, breaking: boolean, inHand: boolean, level: Level, speed: (power: number) => number }

const D = 2 * R
/** Is a ball's path from a to b free of every other ball? */
function clear(balls: Ball[], ax: number, ay: number, bx: number, by: number, skip: number[]) {
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy || 1
  return !balls.some(b => {
    if (b.pocket >= 0 || skip.includes(b.id)) return false
    const t = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.y - ay) * dy) / len))
    return Math.hypot(ax + t * dx - b.x, ay + t * dy - b.y) < D * .99
  })
}
type Look = { target: number, angle: number, ease: number, spot?: { x: number, y: number } }
/** Every pot that is open from where the cue ball lies (or, in hand, from a spot right behind it), easiest first. */
function looks(balls: Ball[], targets: number[], inHand: boolean): Look[] {
  const cue = balls[0], found: Look[] = []
  for (const id of targets) {
    const o = balls.find(b => b.id === id)!
    POCKETS.forEach((p, i) => {
      const run = Math.hypot(p.x - o.x, p.y - o.y), ux = (p.x - o.x) / run, uy = (p.y - o.y) / run
      const mouth = i % 3 === 1 ? Math.abs(uy) : 1   // a side pocket closes up as the ball comes along the rail
      if (mouth < .45 || !clear(balls, o.x, o.y, p.x, p.y, [0, id])) return
      const gx = o.x - ux * D, gy = o.y - uy * D
      const spots = inHand ? [.22, .4, .65].map(d => ({ x: gx - ux * d, y: gy - uy * d })) : [undefined]
      for (const spot of spots) {
        const x = spot?.x ?? cue.x, y = spot?.y ?? cue.y, reach = Math.hypot(gx - x, gy - y)
        if (spot && (x < R * 1.5 || y < R * 1.5 || x > W - R * 1.5 || y > H - R * 1.5
          || balls.some(b => b.id && b.pocket < 0 && Math.hypot(b.x - x, b.y - y) < D + .004))) continue
        const cut = reach < 1e-6 ? 0 : ((gx - x) * ux + (gy - y) * uy) / reach
        if (cut < .24 || !clear(balls, x, y, gx, gy, [0, id])) continue
        found.push({ target: id, angle: Math.atan2(gy - y, gx - x), ease: cut * mouth / (1 + run * reach * 1.6 + run * .4), spot })
      }
    })
  }
  return found.sort((a, b) => b.ease - a.ease)
}

/** Choose a shot, a few simulated strokes at a time: each `yield` is a place to stop until the next frame. */
export function* plan(s: Situation, random: () => number = Math.random): Generator<void, Plan> {
  const skill = LEVELS[s.level]
  const shaken = (n: number) => { let v = 0; for (let i = 0; i < 6; i++) v += random(); return (v - 3) * 1.414 * n }
  const human = (shot: Shot, spot?: Plan['spot']): Plan => ({
    spot, shot: { ...shot, angle: shot.angle + shaken(skill.shake) * Math.PI / 180, power: Math.max(3, Math.min(100, shot.power * (1 + shaken(skill.force)))) },
  })
  if (s.breaking) return human({ angle: 0, power: 92, side: 0, top: 0 })

  const targets = legal(s.balls, s.groups[s.side])
  const play = (shot: Shot, spot?: Plan['spot']) => {
    const balls = s.balls.map(b => ({ ...b })), hits: Hit[] = []
    if (spot) balls[0] = ball(0, spot.x, spot.y)
    strike(balls[0], shot.angle, s.speed(shot.power), shot.side, shot.top)
    for (let i = 0; i < 7200 && step(balls, h => hits.push(h)); i++);
    const r = rule(s.balls, balls, hits, s.side, s.groups, false)
    // What the shot leaves: the next easy pot for this side, or for the one it gives the table to
    const next = r.again ? s.side : other(s.side)
    const leave = r.winner === undefined && balls[0].pocket < 0 ? looks(balls, legal(balls, r.groups[next]), false)[0]?.ease ?? 0 : 0
    const value = r.winner === s.side ? 1000 : r.winner !== undefined ? -1000 : r.foul ? -300 : r.again ? 100 + leave * skill.leaves : -leave * skill.leaves
    return { value, balls, made: r.again || r.winner === s.side }
  }

  let best: { shot: Shot, spot?: Plan['spot'], value: number, target: number } | undefined
  const strokes: [power: number, top: number][] = s.level ? [[28, 0], [40, -.5], [20, .4], [55, 0]] : [[34, 0], [50, 0]]
  for (const look of looks(s.balls, targets, s.inHand).slice(0, skill.looks)) {
    for (const [power, top] of strokes) {
      // Contact throws the object ball a little off the straight line, so feel for the angle that really pots it
      for (const nudge of [0, .3, -.3, .7, -.7, 1.2, -1.2]) {
        const shot = { angle: look.angle + nudge * Math.PI / 180, power, side: 0, top }
        const r = play(shot, look.spot)
        yield
        if (!r.made) continue
        const value = r.value + look.ease * 60
        if (!best || value > best.value) best = { shot, spot: look.spot, value, target: look.target }
        break
      }
    }
  }
  if (best) {
    // Aim for the middle of the angles that pot it, where a shaky hand does least harm
    const edge = [0, 0], potted = best
    for (const i of [0, 1]) for (let k = 1; k <= 10; k++) {
      const off = (i ? 1 : -1) * k * .12
      const ok = play({ ...potted.shot, angle: potted.shot.angle + off * Math.PI / 180 }, potted.spot).made
      yield
      if (!ok) break
      edge[i] = off
    }
    return human({ ...potted.shot, angle: potted.shot.angle + (edge[0] + edge[1]) / 2 * Math.PI / 180 }, potted.spot)
  }

  // Nothing to pot: at least hit the right ball, straight or off a rail, and leave little behind
  const cue = s.balls[0], spot = s.inHand ? openSpot(s.balls) : undefined, from = spot ?? cue
  const angles = targets.flatMap(id => {
    const o = s.balls.find(b => b.id === id)!, at = Math.atan2(o.y - from.y, o.x - from.x)
    return [0, .5, -.5].map(k => at + k * D / Math.max(D, Math.hypot(o.x - from.x, o.y - from.y)))
  })
  for (let i = 0; i < 60; i++) angles.push(i * Math.PI / 30 + .01)
  let safe: { shot: Shot, value: number } | undefined
  for (const angle of angles) for (const power of [22, 42]) {
    const shot = { angle, power, side: 0, top: 0 }, { value } = play(shot, spot)
    yield
    if (!safe || value > safe.value) safe = { shot, value }
  }
  return human(safe!.shot, spot)
}

/** Somewhere to put the cue ball when no pot is on. */
function openSpot(balls: Ball[]) {
  for (let i = 0; i < 200; i++) {
    const x = .3 + (i * .37) % (W - .6), y = .2 + (i * .23) % (H - .4)
    if (!balls.some(b => b.id && b.pocket < 0 && Math.hypot(b.x - x, b.y - y) < D * 1.5)) return { x, y }
  }
  return { x: W / 4, y: H / 2 }
}
