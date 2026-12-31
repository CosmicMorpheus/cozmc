import { DT, H, R, W, ball, step, strike, type Ball, type Hit } from './physics'
import { drills, rack, evaluate } from './drills'
import { identity, tumble, type Rotation } from './spheres'
import { legal, left, matchScore, other, respotEight, rule, type Groups, type Side } from './eightball'
import { LEVELS, plan, type Level, type Plan } from './rival'
import { rng } from '../../../lib/daily'
import type { GameHooks } from '../../types'
import type { PoolSound } from './sound'

export type Mode = 'challenges' | 'rack' | 'match'
type Phase = 'aim' | 'think' | 'rolling' | 'result' | 'place' | 'over'
type Frame = { balls: Ball[], rotations: Rotation[] }
type Stroke = { angle: number, power: number, side: number, top: number }
const copy = (s: Frame): Frame => ({
  balls: s.balls.map(b => ({ ...b })), rotations: s.rotations.map(q => [...q] as Rotation)
})
export const limit = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const MAX_TRIES = 3
// The break cue has a wider speed range. This is launch speed in m/s,
// never a boost to moving balls. Record it with the original shot.
export const speedFor = (power: number, isBreak = false) => .30 + (isBreak ? .117 : .05) * power

// The score is driven exclusively by settled physical states. Preview guides,
// art, sound, rendered frames and replay cannot commit a shot.
export class Session {
  mode: Mode = 'challenges'
  phase: Phase = 'aim'
  cards = drills()
  level = 0
  frame: Frame = { balls: [], rotations: [] }
  hits: Hit[] = []
  shot: Stroke = { angle: 0, power: 0, side: 0, top: 0 }
  attempts = 0
  totalShots = 0
  score = 0
  results: number[] = []
  feedback = ''
  cleared = false
  replaying = false
  ticks = 0
  drops = new Map<number, number>()
  trail: { x: number, y: number }[] = []
  last?: { frame: Frame, shot: Stroke, speed: number }
  // A match against the computer (side 1). Unranked, like the free rack, unless it is the Daily's.
  /** the Daily's match: a seeded rack, a computer with the same luck for everyone, and a score */
  today = false
  private strokes = 0
  private fouls = 0
  private random: () => number = Math.random
  level8: Level = 1
  turn: Side = 0
  groups: Groups = [null, null]
  winner?: Side
  /** the computer has settled on a shot and is lining it up */
  lining = false
  onMatch?: (level: Level, won: boolean) => void
  private breaker: Side = 0
  private inHand = false
  private planner?: Generator<void, Plan>
  private wait = 0
  private back?: { frame: Frame, phase: Phase }
  private began = 0
  private rackSeed?: number
  constructor(private hooks: GameHooks, private sound: PoolSound) { }
  get card() { return this.cards[this.level] }
  /** Anything but the five ranked shots. */
  get practice() { return this.mode !== 'challenges' }
  /** Does this game end in a score? */
  get ranked() { return this.mode === 'challenges' || this.today }
  get versus() { return this.mode === 'match' }
  get rival() { return LEVELS[this.level8].name }
  get canReplay() { return !!this.last && !['rolling', 'think', 'over'].includes(this.phase) }
  get breaking() { return this.practice && this.totalShots === 0 }
  get cue() { return this.frame.balls[0] }
  get done() { return this.cleared || !this.practice && this.attempts >= MAX_TRIES }
  get potted() { return this.frame.balls.filter(b => b.id !== 0 && b.pocket >= 0).length }
  get action() {
    if (this.phase === 'rolling') return this.replaying ? 'End replay' : 'Finish roll'
    if (this.phase === 'think') return 'Skip wait'
    if (this.phase === 'place') return this.cue.pocket < 0 ? 'Keep spot' : 'Place cue'
    if (this.phase === 'aim') return 'Shoot'
    if (this.today) return 'Results'
    if (this.versus) return 'Rematch'
    if (this.practice) return 'New rack'
    return !this.done ? 'Retry' : this.level === 4 ? 'Results' : 'Next shot'
  }
  start(mode: Mode, seed?: number, today = false) {
    this.mode = mode
    this.today = today && mode === 'match' && seed !== undefined
    this.random = this.today ? rng(seed!) : Math.random
    this.rackSeed = this.today ? seed : undefined
    this.strokes = this.fouls = 0
    this.began = performance.now()
    this.cards = drills(seed)
    this.level = this.score = this.attempts = this.totalShots = 0
    this.results = []
    this.groups = [null, null]; this.winner = undefined; this.turn = this.breaker = 0; this.inHand = false
    this.setup(true)
    if (this.versus) this.feedback = 'You break. Then any ball but the 8 is open.'
  }
  /** Eight-ball against the computer. The player breaks first, then the breaks alternate. */
  startMatch(level: Level) {
    this.level8 = level
    this.start('match')
  }
  /** The Daily's match: one game against Regular, for a score. */
  startToday(seed: number) {
    this.level8 = 1
    this.start('match', seed, true)
  }
  private rematch() {
    const next = other(this.breaker)
    this.start('match')
    this.breaker = next
    if (next) { this.feedback = this.rival + ' breaks.'; this.pass(1) }
  }
  /** Hand the table to a side: the player aims (or places the cue ball), the computer thinks. */
  private pass(side: Side) {
    this.turn = side
    this.lining = false; this.planner = undefined
    this.shot = { ...this.shot, side: 0, top: 0, power: this.breaking ? 94 : 35 }
    if (!side) {
      this.phase = this.inHand ? 'place' : 'aim'
      if (!this.breaking) this.faceNearest()
      return
    }
    this.phase = 'think'; this.wait = .5
    this.planner = plan({ balls: this.frame.balls, side, groups: this.groups, breaking: this.breaking, inHand: this.inHand,
      level: this.level8, speed: p => speedFor(p, this.breaking) }, this.random)
  }
  /** The computer's turn, a little each frame: work out a shot, show it, play it. */
  think(seconds: number, budget = 6) {
    if (this.phase !== 'think') return
    this.wait -= seconds
    if (this.planner) {
      for (const until = performance.now() + budget; ;) {
        const r = this.planner.next()
        if (r.done) {
          this.planner = undefined
          this.shot = r.value.shot
          if (r.value.spot) { this.frame = { balls: this.frame.balls.slice(), rotations: this.frame.rotations.slice() }; this.setCue(r.value.spot.x, r.value.spot.y) }
          else if (this.cue.pocket >= 0) this.placeAnywhere()
          this.inHand = false
          break
        }
        if (performance.now() >= until) return
      }
    }
    if (!this.lining) {
      if (this.wait > 0) return
      this.lining = true; this.wait = .85
      return
    }
    if (this.wait <= 0) this.fire()
  }
  private fire() {
    this.lining = false
    const speed = speedFor(this.shot.power, this.breaking)
    this.last = { frame: copy(this.frame), shot: { ...this.shot }, speed }
    this.attempts++; this.totalShots++
    if (!this.turn) this.strokes++
    this.launch(this.shot, speed)
  }
  private setCue(x: number, y: number) { this.frame.balls[0] = ball(0, x, y); this.frame.rotations[0] = identity() }
  private placeAnywhere() {
    for (let col = 0; col < 36; col++) for (let row = 0; row < 17; row++) {
      const x = .635 + (col % 2 ? 1 : -1) * Math.ceil(col / 2) * .065, y = .635 + (row % 2 ? 1 : -1) * Math.ceil(row / 2) * .065
      if (this.free(x, y)) { this.setCue(x, y); return true }
    }
    return false
  }
  private free(x: number, y: number) {
    return !(x < R || y < R || x > W - R || y > H - R || this.frame.balls.some(b =>
      b.id && b.pocket < 0 && Math.hypot(b.x - x, b.y - y) < R * 2 + .001))
  }
  private setup(fresh: boolean) {
    this.phase = 'aim'; this.cleared = this.replaying = false
    this.feedback = ''; this.back = undefined; this.hits = []; this.drops.clear(); this.trail = []
    const balls = this.practice ? rack(this.rackSeed) : this.card.balls.map(b => ({ ...b }))
    this.frame = { balls, rotations: balls.map(identity) }
    if (fresh) {
      this.attempts = 0
      this.last = undefined
      this.shot = {
        angle: this.practice ? 0 : this.card.angle,
        power: this.practice ? 94 : [34, 12, 43, 36, 34][this.level], side: 0, top: this.practice || this.level !== 0 ? 0 : -.60
      }
    }
    this.hud()
  }
  private hud() {
    this.hooks.onHud(this.today ? { level: this.strokes + (this.winner === undefined ? 1 : 0), lives: 0, score: this.score }
      : { level: this.level + 1, lives: 0, score: this.practice ? this.potted : this.score })
  }
  setSpin(side: number, top: number) {
    if (this.phase !== 'aim') return
    const n = Math.max(1, Math.hypot(side, top))
    this.shot.side = Math.round(side / n * 20) / 20
    this.shot.top = Math.round(top / n * 20) / 20
  }
  place(x: number, y: number) {
    if (this.phase !== 'place') return false
    if (!this.free(x, y)) return false
    this.setCue(x, y)
    this.phase = 'aim'; this.inHand = false; this.feedback = this.versus ? this.goal : ''
    this.faceNearest()
    return true
  }
  private faceNearest() {
    const q = this.cue
    const d = (b: Ball) => Math.hypot(b.x - q.x, b.y - q.y)
    const mine = this.versus ? legal(this.frame.balls, this.groups[0]) : null
    const next = this.frame.balls.filter(b => b.id && b.pocket < 0 && (!mine || mine.includes(b.id))).sort((a, b) => d(a) - d(b))[0]
    if (next) this.shot.angle = Math.atan2(next.y - q.y, next.x - q.x)
  }
  actionPress() {
    if (this.phase === 'over') return
    if (this.phase === 'rolling') { this.finishRoll(); return }
    if (this.phase === 'place') {
      if (this.cue.pocket < 0 ? this.place(this.cue.x, this.cue.y) : this.placeAnywhere() && this.place(this.cue.x, this.cue.y)) return
      return
    }
    if (this.phase === 'think') {   // skip the wait: decide and shoot now
      while (this.phase === 'think') this.think(1, 1000)
      return
    }
    if (this.phase === 'aim') { this.fire(); return }
    if (this.today) { this.finishToday(); return }
    if (this.versus) { this.rematch(); return }
    if (this.practice) { this.start('rack'); return }
    if (!this.done) { this.setup(false); return }
    if (this.level < 4) { this.level++; this.setup(true); return }
    this.phase = 'over'
    this.hooks.onOver({ score: this.score, ms: Math.max(1, Math.round(performance.now() - this.began)) })
  }
  private launch(shot: Stroke, speed: number) {
    this.ticks = 0; this.drops.clear(); this.hits = []
    this.trail = [{ x: this.cue.x, y: this.cue.y }]
    this.sound.hit('strike', speed, this.cue.x / W * 2 - 1)
    strike(this.cue, shot.angle, speed, shot.side, shot.top)
    this.phase = 'rolling'
  }
  replay() {
    if (!this.last || !this.canReplay) return
    this.back = { frame: this.frame, phase: this.phase }
    this.frame = copy(this.last.frame)
    this.replaying = true
    this.launch(this.last.shot, this.last.speed)
  }
  private impact = (e: Hit) => {
    this.hits.push(e)
    if (e.kind === 'pocket') this.drops.set(e.id, this.ticks)
    const b = this.frame.balls.find(b => b.id === e.id)
    if (!this.silent) this.sound.hit(e.kind, e.speed, b ? b.x / W * 2 - 1 : 0)
  }
  private silent = false
  finishRoll() {
    this.silent = true
    // Advance the same fixed ticks. Bound the work in a single input event.
    for (let i = 0; i < 7200 && this.phase === 'rolling'; i++)this.tick()
    this.silent = false
  }
  tick() {
    if (this.phase !== 'rolling') return
    this.ticks++
    const { balls, rotations } = this.frame
    for (let i = 0; i < balls.length; i++)tumble(rotations[i], balls[i])
    const moving = step(balls, this.impact)
    if (this.ticks % 3 === 0 && this.cue.pocket < 0) {
      const p = this.trail[this.trail.length - 1]
      if (Math.hypot(this.cue.x - p.x, this.cue.y - p.y) > .009) this.trail.push({ x: this.cue.x, y: this.cue.y })
    }
    if (moving || [...this.drops.values()].some(t => (this.ticks - t) * DT < .22)) return
    this.drops.clear()
    if (this.replaying && this.back) {
      this.replaying = false; this.frame = this.back.frame; this.phase = this.back.phase; this.back = undefined
      return
    }
    if (this.versus) this.settle()
    else if (this.practice) {
      this.shot.side = this.shot.top = 0
      this.shot.power = 35
      if (this.potted === 15) {
        this.phase = 'result'; this.feedback = 'Table cleared in ' + this.totalShots + ' strokes.'; this.cleared = true
      } else if (this.cue.pocket >= 0) {
        this.phase = 'place'; this.feedback = 'Scratch. Tap empty cloth to place the Moon.'
      } else {
        this.phase = 'aim'; this.faceNearest()
      }
    } else {
      const result = evaluate(this.card, balls, this.hits)
      this.phase = 'result'; this.cleared = result.cleared
      const award = this.cleared ? 1000 - 200 * (this.attempts - 1) : 0
      this.feedback = result.message
      if (this.done) {
        this.results.push(award); this.score += award
        this.hooks.onEvent?.('pool-shot', award)
      }
    }
    this.hud()
  }

  /** What the player is after, in a few words. */
  get goal() {
    const mine = this.groups[0]
    if (!mine) return 'Table is open. Pot any ball but the 8.'
    const n = left(this.frame.balls, mine)
    return n ? `You have ${mine}. ${n} to go, then the 8.` : 'Pot the 8 to win.'
  }
  private tally() {
    const [mine, theirs] = this.groups.map(g => g ? left(this.frame.balls, g) : 7)
    return matchScore({ won: this.winner === 0, mine, theirs, strokes: this.strokes, fouls: this.fouls })
  }
  private finishToday() {
    this.phase = 'over'
    const { score, breakdown } = this.tally(), n = (count: number, one: string) => count + ' ' + one + (count === 1 ? '' : 's')
    this.hooks.onOver({ score, ms: Math.max(1, Math.round(performance.now() - this.began)), breakdown,
      ...(this.cleared ? { victory: 'You win' } : {}), detail: (this.cleared ? '' : this.rival + ' wins · ') + n(this.strokes, 'stroke') + ' · ' + n(this.fouls, 'foul') })
  }
  private settle() {
    const side = this.turn, you = side === 0, had = this.groups[0]
    const r = rule(this.last!.frame.balls, this.frame.balls, this.hits, side, this.groups, this.totalShots === 1)
    this.groups = r.groups
    if (you && r.foul) this.fouls++
    if (this.today) this.score = this.tally().score
    if (r.winner !== undefined) {
      this.winner = r.winner; this.cleared = r.winner === 0; this.phase = 'result'
      this.feedback = this.cleared
        ? you ? 'You potted the 8. You win!' : this.rival + ' lost on the 8. You win!'
        : you ? (r.foul ? 'You fouled on the 8. ' : 'The 8 went down too early. ') + this.rival + ' wins.' : this.rival + ' potted the 8 and wins.'
      if (this.today) this.score = this.tally().score
      else this.onMatch?.(this.level8, this.cleared)
      return
    }
    if (r.respot) respotEight(this.frame.balls)
    const why = r.foul && { scratch: 'scratched', nothing: 'hit nothing', wrong: 'hit the wrong ball first', rail: 'reached no rail' }[r.foul]
    const who = you ? 'You' : this.rival
    this.inHand = !!r.foul
    this.pass(r.again ? side : other(side))
    this.feedback = why ? `${who} ${why}. ` + (you ? this.rival + ' has ball in hand.' : 'Place the Moon anywhere.')
      : r.respot ? 'The 8 goes back on its spot. ' + (this.turn ? this.rival + ' to shoot.' : 'Your shot.')
      : this.turn ? r.again ? this.rival + ' potted one and shoots again.' : this.rival + ' to shoot.'
      : !had && r.groups[0] ? this.goal : r.again ? 'Nice. ' + this.goal : this.goal
  }
}
