import { H, R, W, type Ball, type Hit } from './physics'

/* Eight-ball, kept to the rules a friendly table plays by: no called shots, any pocket for the 8.
   - The break leaves the table open. The first ball potted after it decides who has solids (1 to 7) or stripes (9 to 15).
   - A foul is a scratch, hitting nothing or the wrong ball first, or a shot where nothing drops and nothing reaches a
     rail after contact. The other side places the cue ball anywhere.
   - Pot one of yours and shoot again. Clear your seven, then the 8 wins. The 8 early, or with a foul, loses.
   - An 8 on the break goes back on its spot. */
export type Group = 'solids' | 'stripes'
export type Side = 0 | 1
export type Groups = [Group | null, Group | null]
export const other = (side: Side): Side => side ? 0 : 1
export const groupOf = (id: number): Group | null => id >= 1 && id <= 7 ? 'solids' : id >= 9 ? 'stripes' : null
export const left = (balls: Ball[], group: Group) => balls.filter(b => b.pocket < 0 && groupOf(b.id) === group).length

/** The balls this side may hit first. */
export function legal(balls: Ball[], group: Group | null): number[] {
  const up = balls.filter(b => b.id && b.pocket < 0).map(b => b.id)
  const mine = up.filter(id => group ? groupOf(id) === group : id !== 8)
  return mine.length ? mine : up.filter(id => id === 8)
}

export type Ruling = {
  foul?: 'scratch' | 'nothing' | 'wrong' | 'rail'
  /** the same side shoots again */
  again: boolean
  groups: Groups
  winner?: Side
  /** the 8 dropped on the break and goes back on its spot */
  respot: boolean
}

/** What a settled shot means. `before` is the table as the cue struck, `hits` everything that touched, in order. */
export function rule(before: Ball[], after: Ball[], hits: Hit[], side: Side, groups: Groups, breaking: boolean): Ruling {
  const may = legal(before, breaking ? null : groups[side])
  const drops = hits.filter(h => h.kind === 'pocket' && h.id !== 0).map(h => h.id)
  const first = hits.findIndex(h => h.kind === 'ball' && (h.id === 0 || h.other === 0))
  const struck = first < 0 ? -1 : hits[first].id === 0 ? hits[first].other : hits[first].id
  const foul = after[0].pocket >= 0 ? 'scratch' : first < 0 ? 'nothing' : !breaking && !may.includes(struck) ? 'wrong'
    : !drops.length && !hits.slice(first + 1).some(h => h.kind === 'rail') ? 'rail' : undefined
  const eight = drops.includes(8)
  if (breaking) return { foul, again: !foul && drops.length > 0, groups, respot: eight }
  if (eight) return { foul, again: false, groups, respot: false, winner: !foul && may.includes(8) ? side : other(side) }
  let next = groups
  if (!foul && !groups[side] && drops.length) {
    const mine = groupOf(drops[0])!, theirs: Group = mine === 'solids' ? 'stripes' : 'solids'
    next = side ? [theirs, mine] : [mine, theirs]
  }
  return { foul, again: !foul && drops.some(id => groupOf(id) === next[side]), groups: next, respot: false }
}

/** Put the 8 back on the foot spot, or as near behind it as there is room. */
export function respotEight(balls: Ball[]) {
  const eight = balls.find(b => b.id === 8)!
  let x = .75 * W
  while (x < W - R && balls.some(b => b !== eight && b.pocket < 0 && Math.hypot(b.x - x, b.y - H / 2) < 2 * R + .001)) x += R / 4
  Object.assign(eight, { x: Math.min(x, W - R), y: H / 2, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, pocket: -1 })
}

/** What the Daily's match is worth, 5,000 at most. Every part comes from the table, never from the clock:
 *  200 for each of your seven that is down; and for a win 1,600, 100 for each ball the computer still has up, and up to
 *  1,300 for control, which loses 50 for every stroke past eight and 100 for every foul. */
export function matchScore(m: { won: boolean, mine: number, theirs: number, strokes: number, fouls: number }) {
  const balls = 200 * (7 - m.mine)
  const win = m.won ? 1600 + 100 * m.theirs : 0
  const control = m.won ? Math.max(0, 1300 - 50 * Math.max(0, m.strokes - 8) - 100 * m.fouls) : 0
  return { score: balls + win + control, breakdown: [
    { label: 'Your balls', points: balls, max: 1400 }, { label: 'The win', points: win, max: 2300 }, { label: 'Control', points: control, max: 1300 },
  ] }
}
