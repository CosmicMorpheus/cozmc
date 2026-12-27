import { DT, H, R, W, ball, step, strike, type Ball, type Hit } from './physics'
import { drills, rack, evaluate } from './drills'
import { identity, tumble, type Rotation } from './spheres'
import type { GameHooks } from '../../types'
import type { PoolSound } from './sound'

export type Mode = 'challenges' | 'rack'
type Phase = 'aim' | 'rolling' | 'result' | 'place' | 'over'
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
  private back?: { frame: Frame, phase: Phase }
  private began = 0
  constructor(private hooks: GameHooks, private sound: PoolSound) { }
  get card() { return this.cards[this.level] }
  get practice() { return this.mode === 'rack' }
  get breaking() { return this.practice && this.totalShots === 0 }
  get cue() { return this.frame.balls[0] }
  get done() { return this.cleared || !this.practice && this.attempts >= MAX_TRIES }
  get potted() { return this.frame.balls.filter(b => b.id !== 0 && b.pocket >= 0).length }
  get action() {
    if (this.phase === 'rolling') return this.replaying ? 'End replay' : 'Finish roll'
    if (this.phase === 'place') return 'Place cue'
    if (this.phase === 'aim') return 'Shoot'
    if (this.practice) return 'New rack'
    return !this.done ? 'Retry' : this.level === 4 ? 'Results' : 'Next shot'
  }
  start(mode: Mode, seed?: number) {
    this.mode = mode
    this.began = performance.now()
    this.cards = drills(seed)
    this.level = this.score = this.attempts = this.totalShots = 0
    this.results = []
    this.setup(true)
  }
  private setup(fresh: boolean) {
    this.phase = 'aim'; this.cleared = this.replaying = false
    this.feedback = ''; this.back = undefined; this.hits = []; this.drops.clear(); this.trail = []
    const balls = this.practice ? rack() : this.card.balls.map(b => ({ ...b }))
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
    this.hooks.onHud({ level: this.level + 1, lives: 0, score: this.practice ? this.potted : this.score })
  }
  setSpin(side: number, top: number) {
    if (this.phase !== 'aim') return
    const n = Math.max(1, Math.hypot(side, top))
    this.shot.side = Math.round(side / n * 20) / 20
    this.shot.top = Math.round(top / n * 20) / 20
  }
  place(x: number, y: number) {
    if (this.phase !== 'place') return false
    if (x < R || y < R || x > W - R || y > H - R || this.frame.balls.some(b =>
      b.id && b.pocket < 0 && Math.hypot(b.x - x, b.y - y) < R * 2 + .001)) return false
    this.frame.balls[0] = ball(0, x, y); this.frame.rotations[0] = identity()
    this.phase = 'aim'; this.feedback = ''
    this.faceNearest()
    return true
  }
  private faceNearest() {
    const q = this.cue
    const d = (b: Ball) => Math.hypot(b.x - q.x, b.y - q.y)
    const next = this.frame.balls.filter(b => b.id && b.pocket < 0).sort((a, b) => d(a) - d(b))[0]
    if (next) this.shot.angle = Math.atan2(next.y - q.y, next.x - q.x)
  }
  actionPress() {
    if (this.phase === 'over') return
    if (this.phase === 'rolling') { this.finishRoll(); return }
    if (this.phase === 'place') {
      for (let col = 0; col < 36; col++)for (let row = 0; row < 17; row++)
        if (this.place(.635 + (col % 2 ? 1 : -1) * Math.ceil(col / 2) * .065,
          .635 + (row % 2 ? 1 : -1) * Math.ceil(row / 2) * .065)) return
      return
    }
    if (this.phase === 'aim') {
      const speed = speedFor(this.shot.power, this.breaking)
      this.last = { frame: copy(this.frame), shot: { ...this.shot }, speed }
      this.attempts++; this.totalShots++
      this.launch(this.shot, speed)
      return
    }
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
    if (!this.last || this.phase === 'rolling' || this.phase === 'over') return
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
    if (this.practice) {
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
}
