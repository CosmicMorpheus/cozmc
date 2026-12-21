/* ============================================================
   SLINGSHOT, the practice preview: the real scene and the real odds, with pretend COZMC.
   Nothing here touches a wallet or the chain. Each result is rolled in the browser the way the
   contract rolls it from the beacon (1 to 1,000,000; escape if roll × ring ≤ 950,000), and the
   wait is shortened. Built into one page by `npm run slingshot:preview` (scripts/slingshot/build-preview.mjs),
   so the game can be played, and its art judged, before the house contract is open.
   ============================================================ */
import { createScene, RING_COLORS, type Result } from '../scene'
import { HELMETS } from '../../arcade/games/space'
import { sfx } from '../../arcade/sfx'
// the painted art, built into the page (it has no site to load it from)
import backdropArt from '../../../public/assets/slingshot/backdrop.webp'
import padArt from '../../../public/assets/slingshot/pad.png'
import holeArt from '../../../public/assets/slingshot/hole.png'
import holeStripArt from '../../../public/assets/slingshot/hole-strip.png'
import escapedArt from '../../../public/assets/slingshot/escaped.webp'
import swallowedArt from '../../../public/assets/slingshot/swallowed.webp'

const RTP = 950_000, RANGE = 1_000_000   // the live house: 95% return to players (2% of every stake burned)
const TIERS = [
  // the live house's limits with its 10M bankroll: no win above 2% of it
  { m: 2, limit: 100_000 }, { m: 5, limit: 40_000 }, { m: 10, limit: 20_000 }, { m: 100, limit: 2_000 },
]
const START = 10_000, FAUCET = 1
const WAIT_MS = 6_000           // the real beacon takes 15 to 35 seconds

interface Past { m: number; stake: number; won: boolean; pull: number; free: boolean }
/** Bump to start everyone afresh: saved state from another version is dropped. */
const STATE_VERSION = 2
interface State { v: number; balance: number; history: Past[]; freeUsed: boolean; choice: number; skin: string; muted: boolean }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const short = (n: number) => n >= 1000 ? `${n / 1000}K` : String(n)
const pullText = (p: number) => `${p >= 100 ? Math.floor(p).toLocaleString('en-US') : p.toFixed(2)}×`
const chance = (m: number) => Math.floor(RTP / m) / RANGE

let started = false
function start(saved: Partial<State>) {
  if (started) return            // the host may hand over saved state more than once: one game per page
  started = true
  const st: State = { v: STATE_VERSION, balance: START, history: [], freeUsed: false, choice: 2, skin: 'classic', muted: false, ...(saved?.v === STATE_VERSION ? saved : {}) }
  let busy = false
  let run = 0                    // each launch's number: a stale timer or callback from an abandoned launch does nothing
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (ms: number) => new Promise<void>(r => { const t = setTimeout(() => { timers.delete(t); r() }, ms); timers.add(t) })
  window.claude?.hot?.snapshot?.(() => st)
  sfx.setMuted(st.muted)

  const scene = createScene($<HTMLCanvasElement>('screen'), { skin: st.skin, art: { backdrop: backdropArt, pad: padArt, hole: holeArt, holeStrip: holeStripArt } })
  scene.setTiers(TIERS.map(t => t.m))
  scene.setChoice(st.choice)

  const tier = () => TIERS.find(t => t.m === st.choice)!
  const stake = () => { const v = Number($<HTMLInputElement>('stake').value.replace(/,/g, '')); return Number.isFinite(v) && v > 0 ? v : null }
  const limit = () => Math.min(tier().limit, st.balance)

  function renderRings() {
    $('rings').innerHTML = TIERS.map((t, i) => `
      <button role="radio" aria-checked="${t.m === st.choice}" data-m="${t.m}" style="--c:${RING_COLORS[i]}" ${busy ? 'disabled' : ''}>
        <b>${t.m}×</b><span>${(chance(t.m) * 100).toFixed(t.m >= 100 ? 2 : 1).replace(/\.0$/, '')}%</span><em>max ${short(t.limit)}</em>
      </button>`).join('')
  }
  function render() {
    renderRings()
    document.documentElement.style.setProperty('--ring', RING_COLORS[TIERS.findIndex(t => t.m === st.choice)])
    $('balance').textContent = fmt(st.balance)
    const s = stake()
    const problem = s == null ? null
      : s < 1 ? 'The smallest launch is 1 COZMC.'
      : s > tier().limit ? `The most the house takes on ${st.choice}× is ${fmt(tier().limit)} COZMC.`
      : s > st.balance ? `You hold ${fmt(st.balance)} COZMC.` : null
    $('problem').textContent = problem ?? ''
    $('odds').textContent = `${(chance(st.choice) * 100).toFixed(st.choice >= 100 ? 2 : 1).replace(/\.0$/, '')}%`
    $('payout').textContent = s && !problem ? `${fmt(s * st.choice)} COZMC` : '–'
    const go = $<HTMLButtonElement>('go')
    go.disabled = busy || s == null || !!problem
    go.textContent = busy ? 'In flight…' : s && !problem ? `Launch ${fmt(s)} at ${st.choice}×` : 'Launch'
    const free = $<HTMLButtonElement>('free')
    free.disabled = busy || st.freeUsed
    free.textContent = st.freeUsed ? 'Free launch used' : `Free launch at ${st.choice}×`
    for (const b of document.querySelectorAll<HTMLButtonElement>('.chips button')) b.disabled = busy
    $<HTMLInputElement>('stake').disabled = busy
    $('mute').textContent = st.muted ? 'Sound off' : 'Sound on'
    $('mute').setAttribute('aria-pressed', String(!st.muted))
    $('history').innerHTML = st.history.length
      ? st.history.map(h => `<li class="${h.won ? 'won' : 'lost'}"><b>${h.won ? 'Escaped' : 'Swallowed'}</b><span>${h.won ? `+${fmt(h.stake * h.m)}` : h.free ? '0' : `−${fmt(h.stake)}`}</span><small>${h.free ? 'Free launch' : fmt(h.stake)} at ${h.m}×, pull ${pullText(h.pull)}</small></li>`).join('')
      : '<li class="none">No launches yet.</li>'
  }
  const status = (text: string | null) => { const el = $('status'); el.hidden = !text; el.innerHTML = text ? `<span class="blink">▮</span> ${text}` : '' }

  async function launch(free: boolean) {
    const s = free ? FAUCET : stake()
    if (busy || s == null) return
    const me = ++run, live = () => me === run
    busy = true; $('result').hidden = true
    scene.arm(); render()
    status('Approve the launch in your wallet… <i>(the real game asks once)</i>')
    await later(900)
    if (!live()) return
    if (!free) st.balance -= s; else st.freeUsed = true
    render()
    scene.launch()
    // the wait runs on timers, not animation frames, so it keeps going while the page isn't being drawn
    const t0 = Date.now()
    for (let p = 0; p < 1;) {
      await later(100)
      if (!live()) return
      p = Math.min(1, (Date.now() - t0) / WAIT_MS)
      scene.progress(p)
      const left = Math.ceil((1 - p) * 8)
      status(left > 0 ? `Waiting for the beacon: ${left} block${left === 1 ? '' : 's'} to go` : 'The beacon has spoken…')
    }
    const rand = new Uint32Array(1); crypto.getRandomValues(rand)
    const roll = (rand[0] % RANGE) + 1
    const result: Result = { won: roll * st.choice <= RTP, pull: RTP / roll }
    const m = st.choice
    let settled = false
    const settle = () => {
      if (settled || !live()) return
      settled = true
      status(null)
      if (result.won) st.balance += s * m
      st.history = [{ m, stake: s, won: result.won, pull: result.pull, free }, ...st.history].slice(0, 12)
      busy = false
      showResult(result, s, m, free)
      render()
    }
    scene.resolve(result, settle)
    // the flight takes about 5 seconds; if the animation stalls (the app paused drawing), show the result anyway
    await later(9_000)
    if (live() && !settled) { scene.show(result); settle() }
  }
  function showResult(r: Result, s: number, m: number, free: boolean) {
    const el = $('result')
    el.className = `result${r.won ? ' won' : ''}`
    el.innerHTML = `
      <img class="art" src="${r.won ? escapedArt : swallowedArt}" alt="" width="480" height="480">
      <p class="verdict">${r.won ? 'Escaped' : 'Swallowed'}</p>
      <p class="sum">${r.won ? `<b>+${fmt(s * m)}</b> COZMC at ${m}×` : `${free ? 'The free COZMC' : `<b>${fmt(s)}</b> COZMC`} fed the hole`}</p>
      <p class="why">The hole’s pull reached ${pullText(r.pull)}. Your ${m}× ring was ${r.won ? 'outside' : 'inside'} it.</p>
      <button class="btn ghost" id="again">Launch again</button>`
    el.hidden = false
    $('again').onclick = () => { el.hidden = true; scene.reset() }
    $('again').focus()
  }

  $('rings').onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-m]')
    if (!b || busy) return
    st.choice = Number(b.dataset.m); scene.setChoice(st.choice)
    if (!$('result').hidden) { $('result').hidden = true; scene.reset() }
    render()
  }
  $('stake').oninput = render
  for (const b of document.querySelectorAll<HTMLButtonElement>('.chips button')) {
    b.onclick = () => { $<HTMLInputElement>('stake').value = String(b.dataset.v === 'max' ? Math.floor(limit()) : b.dataset.v); render() }
  }
  $('go').onclick = () => launch(false)
  $('free').onclick = () => launch(true)
  $('mute').onclick = () => { st.muted = !st.muted; sfx.setMuted(st.muted); render() }
  // always works, even mid-flight: abandons the launch and starts the game afresh
  $('refill').onclick = () => {
    run++; busy = false
    for (const t of timers) clearTimeout(t)
    timers.clear()
    st.balance = START; st.history = []; st.freeUsed = false
    status(null); $('result').hidden = true; scene.reset(); render()
  }
  const skins = $<HTMLSelectElement>('skin')
  skins.innerHTML = Object.keys(HELMETS).map(k => `<option value="${k}">${k === 'blackhole' ? 'Black hole' : k[0].toUpperCase() + k.slice(1)}</option>`).join('')
  skins.value = st.skin
  skins.onchange = () => { st.skin = skins.value; scene.setSkin(st.skin) }
  render()
}

declare global { interface Window { claude?: { hot?: { snapshot?(f: () => unknown): void; ready?(f: (d: Partial<State>) => void): void; data?: Partial<State> } } } }
const hot = window.claude?.hot
if (hot?.ready) hot.ready(d => start(d ?? {})); else start(hot?.data ?? {})
