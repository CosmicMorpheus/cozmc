import { ball, H, R, W, type Ball, type Hit } from './physics'
import { rng } from '../../../lib/daily'

export type Drill = {
  title: string
  goal: string
  hint: string
  balls: Ball[]
  angle: number
  pocket: number
  zone?: { x: number, y: number, r: number }
  kick: boolean
}

// Each call owns its starting state. Leave these positions intact during a shot.
export function drills(seed?: number): Drill[] {
  const sun = (title: string, goal: string, hint: string, y: number): Drill => ({
    title, goal, hint, balls: [ball(0, W / 2, .97), ball(1, W / 2, .41)],
    angle: -Math.PI / 2, pocket: 1, zone: { x: W / 2, y, r: .070 }, kick: false,
  })

  // These variants only move the cue ball. Object to pocket distance and
  // target size stay constant, including when mirrored. Zero is a valid seed.
  const key = seed === undefined ? 0 : Math.imul(seed ^ 0x6ac1e37, 0x9e3779b1) >>> 0
  function corner(kick: boolean): Drill {
    const bits = key >>> (kick ? 8 : 0)
    const left = !!(bits & 1)
    const shift = [0, -.04, .04, .08][(bits >>> 1) & 3]
    const x = (v: number) => left ? W - v : v
    const cue = kick ? ball(0, x(.99 + shift), .8) : ball(0, x(1.38), .83 + shift)
    const target = kick ? ball(4, x(2.38), 1.08) : ball(2, x(2.3), .29)
    const pocket = (kick ? 3 : 0) + (left ? 0 : 2)
    // Start near the shot line. The player must account for the ball radius
    // on a cut or the speed and spin at the rail on a kick.
    const line = Math.atan2((kick ? 2 * R - target.y : target.y) - cue.y, target.x - cue.x)
    const angle = kick ? line + (left ? -1 : 1) * Math.PI / 1800 : line
    const side = left ? 'left' : 'right'
    return {
      title: kick ? 'Rail kick' : 'Planet cut',
      goal: kick ? `Top rail first. Pot the 4 bottom ${side}.` : `Cut the 2 into the top ${side} pocket.`,
      hint: kick ? `Try a little ${side} spin off the top cushion.`
        : 'Aim a little below the center of the blue ball.',
      balls: [cue, target], angle, pocket, kick,
    }
  }

  return [
    sun('Stop shot', 'Pot the 1. Stop the Moon in the ring.',
      'Hit just below center to cancel forward roll at impact.', .41 + 2 * R),
    sun('Follow', 'Pot the 1. Roll forward into the ring.',
      'Use a soft stroke with forward roll. Avoid the pocket.', .22),
    sun('Draw', 'Pot the 1. Draw back into the ring.',
      'Strike low and firm to keep backspin through contact.', .745),
    corner(false),
    corner(true),
  ]
}

export function evaluate(d: Drill, balls: Ball[], hits: Hit[]): { cleared: boolean, message: string } {
  const fail = (message: string) => ({ cleared: false, message })
  const cue = balls.find(b => b.id === 0)
  const target = balls.find(b => b.id === d.balls[1].id)
  if (!cue || cue.pocket >= 0) return fail('Scratch. Keep the Moon on the table.')
  const contact = hits.findIndex(h => h.kind === 'ball')
  if (d.kick) {
    const rails = hits.slice(0, contact < 0 ? hits.length : contact)
      .filter(h => h.kind === 'rail' && h.id === 0)
    if (!rails.length || (rails[0].other !== 0 && rails[0].other !== 1))
      return fail('Hit the top cushion before the 4.')
    if (rails.length > 1) return fail('Use only one cushion before the 4.')
  }
  if (!target || target.pocket < 0) {
    if (contact < 0) return fail('No contact. Check aim and power.')
    return fail(`The ${d.balls[1].id} stayed up. Try the marked pocket.`)
  }
  if (target.pocket !== d.pocket) return fail('Wrong pocket. Aim for the marked one.')
  if (d.zone) {
    const dx = cue.x - d.zone.x
    const dy = cue.y - d.zone.y
    const dist = Math.hypot(dx, dy)
    if (dist > d.zone.r) {
      const cm = Math.round(dist * 100)
      const draw = d.zone.y > d.balls[1].y + 2 * R + d.zone.r
      const off = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'Right' : 'Left')
        : (draw ? dy < 0 : dy > 0) ? 'Short' : 'Long'
      return fail(`${off} by ${cm} cm from ring center.`)
    }
  }
  return { cleared: true, message: d.zone ? 'Sun down. Moon in the ring.' : 'Called pocket made.' }
}

// Foot spot at 3/4 length. The 8 is central, and the back corners split suits.
// A seed (the Daily's) shuffles the rest and leaves hair-width gaps, as a hand-set rack has, so each day breaks its own way.
export function rack(seed?: number): Ball[] {
  let ids = [1, 12, 4, 7, 8, 14, 9, 2, 15, 3, 6, 13, 5, 11, 10]
  const random = seed === undefined ? null : rng(seed ^ 0x8ba11)
  if (random) {
    const mix = (a: number[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
    const solids = mix([1, 2, 3, 4, 5, 6, 7]), stripes = mix([9, 10, 11, 12, 13, 14, 15])
    const ends = mix([solids.pop()!, stripes.pop()!]), rest = mix([...solids, ...stripes])
    ids = [...rest.slice(0, 4), 8, ...rest.slice(4, 9), ends[0], ...rest.slice(9), ends[1]]
  }
  const pitch = 2 * R + (random ? 4e-4 : 1e-6), off = () => random ? (random() - .5) * 2.4e-4 : 0
  const balls = [ball(0, W / 4, H / 2)]
  let i = 0
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k <= row; k++) {
      balls.push(ball(ids[i++], .75 * W + row * pitch * Math.sqrt(3) / 2 + off(), H / 2 + (k - row / 2) * pitch + off()))
    }
  }
  return balls
}
