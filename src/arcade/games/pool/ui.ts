import { circle, label, lime, gray, sky, milk, line, round, Table, X, Y, S } from './table'
import { face, type Ctx } from './spheres'
import { Session, MAX_TRIES } from './session'
import { groupOf, left, type Side } from './eightball'
import { LEVELS } from './rival'

export type Control = 'spin' | 'power' | 'less' | 'more' | 'reset' | 'action' | 'table' | 'replay' | 'help' | 'close' | 'mode' | Choice | 'none'
/** The games on offer: the five ranked shots, the computer at three strengths, and the free rack. */
export type Choice = 'five' | 'match0' | 'match1' | 'match2' | 'rack'
export const CHOICES: Choice[] = ['five', 'match0', 'match1', 'match2', 'rack']
const dark = '#071119', edge = '#264254'
const layouts = [
  { w: 1200, h: 900, spin: 86, cy: 824, r: 55, p0: 292, p1: 649, py: 844, step0: 722, step1: 873, stepY: 842, btn: 951, by: 777, bw: 220, bh: 94 },
  { w: 768, h: 1570, spin: 91, cy: 1468, r: 71, p0: 200, p1: 471, py: 1451, step0: 215, step1: 452, stepY: 1523, btn: 523, by: 1411, bw: 222, bh: 116 }
]
export const angleStep = Math.PI / 720
const turns = ['top right', 'bottom right', 'bottom left', 'top left']
export function oriented(text: string, port: boolean) {
  if (!port) return text
  return text.replace(/(top|bottom) (right|left)|[Tt]op (cushion|rail)|below the center|^(Left|Right) by/g,
    t => turns.includes(t) ? turns[(turns.indexOf(t) + 1) % 4] : t === 'Left by' ? 'Above by' : t === 'Right by' ? 'Below by' :
      t === 'below the center' ? 'left of the center' : t.replace('Top', 'Right').replace('top', 'right'))
}
export class Display {
  portrait = false
  help = false
  menu = false
  /** the Daily is on the table: its match is the ranked game */
  daily = false
  pick = 0
  /** the player's wins and losses against each strength, for the menu */
  record: [number, number][] = [[0, 0], [0, 0], [0, 0]]
  /** Free Play: the ranked five start at once, and until the first stroke a button on the empty cloth leads to the
      computer and the free rack. */
  offer = false
  offered(s: Session) { return this.offer && s.mode === 'challenges' && s.phase === 'aim' && s.totalShots === 0 }
  private get offerButton() { return this.portrait ? { x: 194, y: 300, w: 380, h: 88 } : { x: 748, y: 560, w: 320, h: 68 } }
  get covered() { return this.help || this.menu }
  hover: Control = 'none'
  down: Control = 'none'
  private table = new Table()
  get l() { return layouts[+this.portrait] }
  /** The menu's buttons. */
  private slots() {
    const p = this.portrait, x = p ? 62 : 224, w = p ? 644 : 752, third = (w - 32) / 3
    const at = p ? { five: 510, match: 742, rack: 1010, h: 96 } : { five: 246, match: 432, rack: 632, h: 78 }
    return { at, box: (c: Choice) => c === 'five' || c === 'rack' ? { x, y: at[c], w, h: at.h }
      : { x: x + Number(c[5]) * (third + 16), y: at.match, w: third, h: at.h } }
  }
  /** On the help panel: the way to the other games. */
  private get modeButton() {
    return this.portrait ? { x: 62, y: 1064, w: 644, h: 74 } : { x: 224, y: 684, w: 356, h: 62 }
  }
  tablePoint(x: number, y: number) {
    const tx = this.portrait ? (y - 118) / 1.055 : x
    const ty = this.portrait ? 428 - (x - 384) / 1.055 : y
    return { x: (tx - X) / S, y: (ty - Y) / S }
  }
  locate(s: Session, x: number, y: number): Control {
    const { w, h, spin, cy, r, p0, p1, py, step0, step1, stepY, btn, by, bw, bh } = this.l
    const p = this.portrait
    if (this.menu) {
      const { box } = this.slots()
      return CHOICES.find(k => { const b = box(k); return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h }) ?? (y < (p ? 440 : 200) && x > (p ? 640 : 900) ? 'close' : 'none')
    }
    if (this.help) {
      const m = this.modeButton
      return x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h ? 'mode' : 'close'
    }
    if (y < (p ? 88 : 99) && x > w - 97) return 'help'
    const o = this.offerButton
    if (this.offered(s) && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h) return 'mode'
    if (y < (p ? 88 : 99) && x > w - 207 && s.canReplay) return 'replay'
    if (x >= btn - 12 && x <= btn + bw + 12 && y >= by - 22 && y <= by + bh + 22) return 'action'
    if (s.phase === 'aim') {
      if (Math.hypot(x - spin, y - cy) < r + 16) return 'spin'
      if (x > p0 - 19 && x < p1 + 19 && y > py - 67 && y < py + (p ? 31 : 46)) return 'power'
      if (x >= step0 - 44 && x <= step1 + 44 && Math.abs(y - stepY) < (p ? 40 : 51))
        return x < step0 + 38 ? 'less' : x > step1 - 38 ? 'more' : 'reset'
    }
    if ((s.phase === 'aim' || s.phase === 'place') && y > (p ? 121 : 98) && y < h - (p ? 180 : 148)) return 'table'
    return 'none'
  }
  render(c: Ctx, s: Session) {
    const { w, h } = this.l, p = this.portrait
    c.setTransform(c.canvas.width / w, 0, 0, c.canvas.height / h, 0, 0)
    c.imageSmoothingEnabled = true
    const back = c.createLinearGradient(0, 0, 0, h)
    back.addColorStop(0, '#071628'); back.addColorStop(.33, '#030713'); back.addColorStop(1, '#060b12')
    c.fillStyle = back; c.fillRect(0, 0, w, h)
    c.save()
    if (this.portrait) { c.translate(384, 118); c.scale(1.055, 1.055); c.rotate(Math.PI / 2); c.translate(0, -428) }
    this.table.draw(c, s)
    c.restore()
    this.top(c, s)
    this.controls(c, s)
    if (this.offered(s)) {
      const o = this.offerButton
      round(c, o.x, o.y, o.w, o.h, 17, this.hover === 'mode' ? '#243c51' : '#0b1d2ce6', sky, 1.8)
      label(c, 'Play the computer', o.x + o.w / 2, o.y + o.h / 2 + 1, p ? 34 : 28, 750, sky, 'center', o.w - 24)
    }
    if (this.menu) this.menuPanel(c)
    else if (this.help) this.helpPanel(c, s)
  }
  private top(c: Ctx, s: Session) {
    const p = this.portrait, { w } = this.l, card = s.card
    const target = s.practice && !s.breaking && s.phase === 'aim' ? this.table.target : -1
    const id = s.practice ? (target > 0 ? target : 8) : card.balls[1].id
    const title = s.versus ? 'You v ' + s.rival : s.practice ? 'Free rack' : card.title
    const names = ['Moon', 'Sun', 'Blue Jupiter', 'Mars', 'Star nursery', 'Lava moon', 'Aurora', 'Star cloud', 'Black hole']
    let desc = s.practice ? target > 0 ? 'Aiming at ' + target + '   /   ' + names[id > 8 ? id - 8 : id] : 'Clear all 15 balls. A scratch gives ball in hand.' : card.goal
    if (s.versus) desc = s.feedback
    let highlight = milk
    if (s.phase === 'result' || s.phase === 'place') {
      desc = s.feedback; highlight = s.cleared || s.versus && s.phase === 'place' ? lime : '#ffc377'
    } else if (s.replaying) { desc = 'Replay   /   Half speed'; highlight = sky }
    if (!s.practice && !s.replaying && s.phase === 'result' && s.cleared) desc = '+' + s.results[s.level] + '   ' + desc
    face(c, id, p ? 48 : 60, p ? 44 : 54, p ? 35 : 39)
    const tx = p ? 100 : 119
    label(c, title, tx, p ? 43 : 37, p ? 39 : 36, 800, milk, 'left', p ? 212 : 296)
    const info = s.practice ? s.totalShots + (s.totalShots === 1 ? ' shot' : ' shots') : (s.level + 1) + ' / 5'
    if (!s.versus) label(c, info, p ? 337 : 395, p ? 43 : 37, p ? 24 : 21, 700, sky, 'left', p ? 168 : 240)
    label(c, oriented(desc, p), p ? 20 : tx, p ? 104 : 78, p ? 29 : 25, 500, highlight, 'left', p ? 730 : s.versus ? 525 : 652)
    if (!s.practice) {
      if (!p) label(c, 'ATTEMPT', 809, 34, 17, 700, gray)
      const used = s.attempts + (s.phase === 'aim' ? 1 : 0)
      for (let i = 0; i < MAX_TRIES; i++)round(c, (p ? 449 : 809) + i * 33, p ? 38 : 60, 26, 8, 4, i < used ? lime : '#2b3c4e')
    }
    if (s.versus) this.score8(c, s)
    if (p && s.practice && !s.versus) label(c, s.potted + ' / 15', 449, 43, 24, 700, lime, 'left', 98)
    if (!p && s.practice && !s.versus) {
      for (let i = 0; i < 15; i++) {
        const b = s.frame.balls.find(b => b.id === i + 1)
        c.globalAlpha = b?.pocket === -1 ? .36 : 1
        face(c, i + 1, 722 + (i % 8) * 31, 36 + Math.floor(i / 8) * 31, 14)
      }
      c.globalAlpha = 1
    }
    const y = p ? 44 : 54
    const replay = s.canReplay
    c.globalAlpha = replay ? 1 : .34
    const rx = w - 148
    round(c, rx - 44, y - 33, 88, 66, 18, this.hover === 'replay' ? '#173044' : dark, edge, 1.4)
    c.strokeStyle = sky; c.lineWidth = 3.5; c.beginPath(); c.arc(rx, y - 7, 12, -Math.PI * .78, Math.PI * 1.1); c.stroke()
    line(c, rx - 11, y - 9, rx - 11, y - 20, sky, 3); line(c, rx - 11, y - 9, rx, y - 9, sky, 3)
    label(c, 'REPLAY', rx, y + 18, 15, 700, milk, 'center')
    c.globalAlpha = 1
    round(c, w - 89, y - 33, 68, 66, 18, this.hover === 'help' ? '#173044' : dark, edge, 1.4)
    label(c, '?', w - 55, y + 1, 39, 600, milk, 'center')
  }
  /** Who has which balls, and how many are left. The side to shoot is lit. */
  private score8(c: Ctx, s: Session) {
    const p = this.portrait
    for (const side of [0, 1] as Side[]) {
      const group = s.groups[side], n = group ? left(s.frame.balls, group) : 7
      const on = s.phase !== 'result' && s.turn === side, tint = on ? lime : gray
      if (p) {
        const x = 338 + side * 118
        round(c, x, 14, 110, 60, 12, dark, on ? lime : edge, on ? 2.4 : 1.4)
        label(c, side ? s.rival : 'You', x + 55, 32, 21, 700, tint, 'center', 98)
        label(c, !group ? 'open' : n ? n + ' left' : 'on the 8', x + 55, 56, 20, 600, milk, 'center', 98)
        continue
      }
      const y = 36 + side * 33
      if (on) round(c, 660, y - 14, 5, 28, 2, lime)
      label(c, side ? s.rival : 'You', 676, y, 20, 700, tint, 'left', 74)
      if (!group) { label(c, 'open table', 756, y, 19, 500, gray); continue }
      for (const [i, b] of s.frame.balls.filter(b => groupOf(b.id) === group).sort((a, b) => a.id - b.id).entries()) {
        c.globalAlpha = b.pocket < 0 ? 1 : .2
        face(c, b.id, 768 + i * 29, y, 13)
      }
      c.globalAlpha = n ? .25 : 1
      face(c, 8, 768 + 7 * 29 + 5, y, 13)
      c.globalAlpha = 1
    }
  }
  private controls(c: Ctx, s: Session) {
    const p = this.portrait
    const { spin, cy, r, p0, p1, py, step0, step1, stepY, btn, by, bw, bh } = this.l
    if (s.phase === 'aim') {
      const { power, side, top, angle } = s.shot
      circle(c, spin, cy, r + 6, '#0c1d2a', this.down === 'spin' ? lime : '#3d576a', 1.5)
      face(c, 0, spin, cy, r)
      line(c, spin - r + 5, cy, spin + r - 5, cy, '#10223199', 1.6); line(c, spin, cy - r + 5, spin, cy + r - 5, '#10223199', 1.6)
      circle(c, spin, cy, r * .78, undefined, '#07142195', 1.6)
      circle(c, spin + side * r * .8, cy - top * r * .8, p ? 13 : 10, '#fe553d', '#fff', 3)
      if (!p) {
        label(c, 'SPIN', 162, 798, 19, 700, gray)
        const mode = Math.abs(side) > Math.abs(top) ? (side > 0 ? 'Right' : 'Left') : top > 0 ? 'Follow' : top < 0 ? 'Draw' : 'Center'
        label(c, mode, 162, 837, 27, 700, milk)
        line(c, 261, 785, 261, 867, edge, 1)
      }
      label(c, s.breaking ? 'BREAK' : 'POWER', p0, py - 43, p ? 23 : 19, 700, gray)
      label(c, power + '%', p1, py - 43, p ? 29 : 26, 750, milk, 'right')
      round(c, p0, py - 7, p1 - p0, 14, 7, '#253847')
      const fill = (p1 - p0) * power * .01
      if (fill > 0) round(c, p0, py - 7, fill, 14, 7, sky)
      for (let i = 1; i < 10; i++)line(c, p0 + i * (p1 - p0) * .1, py + 12, p0 + i * (p1 - p0) * .1, py + 18, '#526879', 1.25)
      circle(c, p0 + fill, py, p ? 16 : 13, milk, '#031223', 3)
      for (const [x, sign, control] of [[step0, -1, 'less'], [step1, 1, 'more']] as const) {
        round(c, x - 29, stepY - 27, 58, 54, 13, this.hover === control ? '#243c51' : '#112335', edge, 1.5)
        line(c, x - sign * 6, stepY - 10, x + sign * 5, stepY, milk, 3.4)
        line(c, x + sign * 5, stepY, x - sign * 6, stepY + 10, milk, 3.4)
      }
      const delta = (angle - (s.practice ? 0 : s.card.angle)) * 180 / Math.PI
      const offset = delta - 360 * Math.round(delta / 360)
      const mid = (step0 + step1) / 2
      if (!p) label(c, 'FINE AIM', mid, 799, 19, 700, gray, 'center')
      label(c, Math.abs(offset) < .01 ? 'Reset' : (offset > 0 ? '+' : '') + offset.toFixed(2) + '°', mid, stepY + 1, p ? 26 : 20, 650, sky, 'center', p ? 145 : 89)
    } else {
      const title = s.phase === 'place' ? 'Ball in hand' : s.phase === 'rolling' ? (s.replaying ? 'Replay' : 'In motion') : s.phase === 'think' ? s.rival + (s.lining ? ' lines it up' : ' is thinking') : s.versus ? (s.cleared ? 'You win' : s.rival + ' wins') :
        s.cleared ? 'Nice shot' : s.done ? 'On to the next' : 'Try again'
      const action = s.phase === 'place' ? (s.cue.pocket < 0 ? 'Tap a new spot, or keep this one.' : 'Choose a spot or use the default.') : s.phase === 'think' ? 'Skip wait plays the shot now.' : s.versus && s.phase === 'result' ? s.today ? 'Results shows how it scored.' : 'Breaks alternate each game.' : s.phase === 'rolling' ?
        (s.replaying ? 'The dotted line tracks the Moon.' : 'Finish roll skips the wait.') : s.practice ? 'Rack up for another break.' :
          s.cleared ? 'Replay the stroke or keep going.' : s.done ? 'Three attempts used.' : s.card.hint
      label(c, title, 32, cy - 24, p ? 40 : 33, 800, s.cleared && !s.replaying ? lime : milk)
      label(c, oriented(action, p), 32, cy + 24, p ? 26 : 24, 500, gray, 'left', btn - 60)
    }
    round(c, btn, by + 5, bw, bh, 21, '#376940')
    round(c, btn, by + (this.down === 'action' ? 4 : 0), bw, bh, 21, this.hover === 'action' ? '#b5ff98' : lime)
    label(c, s.action.toUpperCase(), btn + bw / 2, by + bh / 2 + 2, p ? 35 : 31, 850, '#06110d', 'center', bw - 34)
  }
  private helpPanel(c: Ctx, s: Session) {
    const p = this.portrait
    const { w, h } = this.l
    c.fillStyle = '#000915c9'; c.fillRect(0, 0, w, h)
    const pw = p ? 722 : 830, ph = p ? 910 : 660, x = (w - pw) / 2, y = (h - ph) / 2
    round(c, x, y, pw, ph, 30, '#091725', '#355065', 2)
    const tx = x + 39
    label(c, s.versus ? 'Eight-ball' : s.practice ? 'Free rack' : s.card.title, tx, y + 64, 47, 800, milk)
    label(c, '×', x + pw - 55, y + 52, 55, 400, gray, 'center')
    const h1 = s.versus ? 'Clear your seven, then pot the 8 in any pocket.' : s.practice ? 'Clear all 15 in as few strokes as you can.' : s.card.hint
    label(c, oriented(h1, p), tx, y + 124, 28, 600, sky, 'left', pw - 78)
    const rows = [
      ['Aim', 'Tap the cloth or drag to set your line.', 'Tap the arrows to fine-tune. Reset restores aim.'],
      ['Spin', 'Move the red dot on the Moon.', 'High for follow, low for draw, sides for English.'],
      ['Power', 'Slide the meter, then press Shoot.', s.practice ? 'Scratch? Tap clear cloth to place the Moon.' : 'Three tries per shot. Earn 1,000, 800 or 600 points.'],
      ['Replay', 'Watch the last shot at half speed.', 'Replays do not change your score.']
    ]
    if (!p) rows[3] = ['Keys', 'Arrows aim and set power. WASD sets spin.', 'Space shoots. R replays. 0 centers spin. ? opens help.']
    if (s.today) rows[2] = ['Score', '200 a ball. A win: 1,600, and 100 a ball Regular has left.', 'Control: up to 1,300, less 50 a stroke past 8, 100 a foul.']
    if (s.versus) rows[3] = ['Fouls', 'Hit your own balls first, and reach a rail or a pocket.', 'After a foul the other side places the Moon anywhere.']
    rows.forEach(([caption, a, b], i) => {
      const rowY = y + 179 + i * (p ? 141 : 90)
      line(c, tx, rowY - 18, x + pw - 39, rowY - 18, edge)
      label(c, caption, tx, rowY + 10, p ? 29 : 26, 700, lime)
      const left = p ? tx : tx + 131, top = p ? rowY + 49 : rowY + 10
      label(c, a, left, top, p ? 26 : 24, 500, milk, 'left', pw - (left - x) - 36)
      label(c, b, left, top + 34, p ? 26 : 23, 450, gray, 'left', pw - (left - x) - 36)
    })
    const m = this.modeButton
    round(c, m.x, m.y, m.w, m.h, 16, this.hover === 'mode' ? '#243c51' : '#112335', sky, 1.6)
    label(c, 'Change game', m.x + m.w / 2, m.y + m.h / 2 + 1, p ? 32 : 27, 750, sky, 'center', m.w - 28)
    const note = s.today ? 'Leaving ends today’s match, unscored.' : 'Five shots, the computer or a free rack.'
    if (p) {
      label(c, note, w / 2, m.y + 101, 24, 450, gray, 'center')
      label(c, 'Tap to return', w / 2, m.y + 141, 26, 750, lime, 'center')
    } else {
      label(c, note, m.x + m.w + 28, m.y + 15, 22, 450, gray, 'left', 368)
      label(c, 'Tap to return', m.x + m.w + 28, m.y + 46, 26, 750, lime)
    }
  }
  private menuPanel(c: Ctx) {
    const p = this.portrait, { w, h } = this.l, { at, box } = this.slots()
    c.fillStyle = '#000915d9'; c.fillRect(0, 0, w, h)
    const pw = p ? 722 : 830, ph = p ? 830 : 690, x = (w - pw) / 2, y = (h - ph) / 2, tx = box('five').x
    round(c, x, y, pw, ph, 30, '#091725', '#355065', 2)
    label(c, 'Choose a game', tx, y + 58, 45, 800, milk)
    label(c, '×', x + pw - 55, y + 52, 55, 400, gray, 'center')
    const note = (text: string, top: number) => label(c, text, tx, top, p ? 25 : 22, 500, gray, 'left', box('five').w)
    note(this.daily ? 'Ranked: the same rack and the same Regular for everyone today.' : 'Ranked: up to 5,000 points for the leaderboard.', at.five + at.h + (p ? 28 : 23))
    label(c, 'Play the computer', tx, at.match - (p ? 38 : 31), p ? 32 : 29, 750, milk)
    note(this.record.some(([won, lost]) => won + lost) ? 'Unranked. Wins and losses are kept on this device.' : 'A whole game of eight-ball, just for fun: solids, stripes and the 8.', at.match + at.h + (p ? 28 : 23))
    note('All 15 balls to yourself. No score.', at.rack + at.h + (p ? 28 : 23))
    CHOICES.forEach((k, i) => {
      const b = box(k), main = k === 'five', chosen = this.pick === i, level = k.startsWith('match') ? Number(k[5]) : -1
      round(c, b.x, b.y, b.w, b.h, 17, main ? lime : this.hover === k ? '#243c51' : '#112335', chosen ? milk : main ? lime : sky, chosen ? 3.5 : 1.5)
      const [won, lost] = level < 0 ? [0, 0] : this.record[level], tally = won + lost > 0
      label(c, main ? this.daily ? 'Today’s match' : 'Five shots' : level < 0 ? 'Free rack' : LEVELS[level].name, b.x + b.w / 2, b.y + b.h / 2 + (tally ? -11 : 1), p ? 34 : 30, 800, main ? '#06110d' : sky, 'center', b.w - 24)
      if (tally) label(c, won + ' won, ' + lost + ' lost', b.x + b.w / 2, b.y + b.h - (p ? 23 : 18), p ? 21 : 18, 600, milk, 'center', b.w - 20)
    })
  }
}
