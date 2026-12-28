/* Tiny retro sound kit (WebAudio square/noise blips), made on the spot: no sound files.

   Shared by the whole site (the arcade games, the unlock and burn jingles), so it must never throw and never hold on to
   anything: a browser that refuses audio, has none, or closes the context leaves the page silent and working.

   - The audio context is woken when a sound is wanted (browsers start it suspended until the visitor has pressed
     something; Safari "interrupts" it after a call or a tab change), and made anew if the browser closed it.
   - Notes that come later (`sequence`) and sounds still ringing belong to this file: mute, pause, a new run and
     leaving the game silence them at once, and a note that was waiting never sounds afterwards.
   - At most MOST_VOICES sounds ring at a time; the oldest gives way. All of them go through one soft limiter
     (`bus`), which leaves ordinary play untouched and keeps a pile of loud sounds from clipping.
   - A sound asked for while the context cannot play (suspended, interrupted) is never handed to it: it would wait
     there and every such sound would ring at the same instant when the context wakes. It is kept for HOLD_MS at
     most (the first press of a visit wakes the context within that), then dropped.
   - `start()` and `over()` are the plain jingles the whole site uses, and silence nothing. `runStart()`,
     `runOver()` and `leave()` are for a game that hands its whole sound to this file (Moonshot, Moon Bounce,
     Brick by Brick): they silence what the run before left ringing or waiting.
   - Noise has a random stream of its own. It never draws from Math.random, which Free Play's course shares. */
let ctx: AudioContext | null = null
let muted = (() => { try { return localStorage.getItem('cozmc-sfx') === 'off' } catch { return false } })()
let paused = false, generation = 0
const MOST_VOICES = 24
const timers = new Set<ReturnType<typeof setTimeout>>()
const voices = new Set<{ source: AudioScheduledSourceNode; gain: GainNode }>()
/** A sound asked for while the context could not play still sounds if the context wakes within this; later, it is dropped. */
const HOLD_MS = 150, MOST_HELD = 8
const held: { at: number; run: number; play: (a: AudioContext) => void }[] = []
const clock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now())

function ac(): AudioContext {
  if (!ctx || ctx.state === 'closed') ctx = new (window.AudioContext || (window as any).webkitAudioContext)()
  return ctx!
}
/** Wake the audio context. Safe to call at any time; a refusal is not an error. */
function unlock() {
  if (muted || paused) return
  try {
    const a = ac()
    // 'suspended' before the first press, 'interrupted' in Safari
    if (a.state && a.state !== 'running') void a.resume().then(awake, () => {})
  } catch { /* sound is a nicety */ }
}
/** The context plays again: what was asked for a moment ago sounds now, and everything older is forgotten. */
function awake() {
  if (!ctx || ctx.state !== 'running') return
  const now = clock(), due = held.splice(0)
  for (const h of due) {
    if (h.run !== generation || muted || paused || now - h.at > HOLD_MS || now < h.at) continue
    try { h.play(ctx) } catch { /* no sound */ }
  }
}
/** Make the sound now if the context can play. If it cannot, never hand it over (it would ring when the context wakes, with every other
    sound asked for meanwhile): keep it for a moment, wake the context, and let awake() decide. */
function play(make: (a: AudioContext) => void) {
  unlock()
  const a = ac()
  if (!a.state || a.state === 'running') { make(a); return }
  const now = clock()
  while (held.length && (held.length >= MOST_HELD || now - held[0].at > HOLD_MS)) held.shift()
  held.push({ at: now, run: generation, play: make })
}
/* Every sound goes through one soft limiter. A sum under LINEAR passes exactly as it is (ordinary play: a few sounds of 0.06 to 0.12);
   above it the curve bends over and never passes TOP, so MOST_VOICES sounds at the loudest allowed (24 x 0.25 = 6) cannot clip.
   A wave shaper, not a compressor: no delay, no pumping, the same in every browser. Its input must lie in -1..1, hence the gain of 1/REACH before it. */
const LINEAR = 0.5, TOP = 0.98, REACH = 8
let bus: { of: AudioContext; into: AudioNode } | null = null
function limit(x: number): number {
  const m = Math.abs(x)
  return m <= LINEAR ? x : Math.sign(x) * (LINEAR + (TOP - LINEAR) * Math.tanh((m - LINEAR) / (TOP - LINEAR)))
}
function out(a: AudioContext): AudioNode {
  if (bus?.of === a) return bus.into
  let into: AudioNode = a.destination
  try {
    const pre = a.createGain(), shaper = a.createWaveShaper(), n = 4097, curve = new Float32Array(n)
    for (let i = 0; i < n; i++) curve[i] = limit(((i * 2) / (n - 1) - 1) * REACH)
    pre.gain.value = 1 / REACH; shaper.curve = curve; shaper.oversample = 'none'
    pre.connect(shaper); shaper.connect(a.destination); into = pre
  } catch { /* a browser without a wave shaper: straight to the speakers, as before */ }
  bus = { of: a, into }
  return into
}
/** Silence everything now: the notes still waiting never sound, and what is ringing stops. */
function cancel() {
  generation++
  held.length = 0
  for (const timer of timers) clearTimeout(timer)
  timers.clear()
  for (const v of voices) {
    try { v.source.stop() } catch { /* already ended */ }
    try { v.source.disconnect(); v.gain.disconnect() } catch { /* already detached */ }
  }
  voices.clear()
}
function track(source: AudioScheduledSourceNode, gain: GainNode) {
  if (voices.size >= MOST_VOICES) {                                       // a burst (many hits in one frame): the oldest gives way
    const oldest = voices.values().next().value!
    try { oldest.source.stop(); oldest.source.disconnect(); oldest.gain.disconnect() } catch { /* already ended */ }
    voices.delete(oldest)
  }
  const voice = { source, gain }
  voices.add(voice)
  source.onended = () => {
    voices.delete(voice)
    try { source.disconnect(); gain.disconnect() } catch { /* already detached */ }
  }
}
/** Do it in `ms`, unless mute, pause, a new run or leave() comes first. */
function later(ms: number, play: () => void) {
  if (muted || paused) return
  const run = generation
  const timer = setTimeout(() => {
    timers.delete(timer)
    if (run === generation && !muted && !paused) play()
  }, ms)
  timers.add(timer)
}
// noise's own random stream: the same on every device, and none of the game's random numbers
let noiseState = 0x55b622af
function sample() {
  noiseState = (Math.imul(noiseState, 1664525) + 1013904223) >>> 0
  return noiseState / 2147483648 - 1
}

export const sfx = {
  get muted() { return muted },
  /** how many sounds are ringing and how many notes are waiting: for the tests */
  get busy() { return { voices: voices.size, waiting: timers.size, held: held.length, paused, state: ctx?.state ?? 'none' } },
  unlock,
  cancel,
  /** A game is closing: silence it, and leave no pause behind for the rest of the site. Wakes nothing. */
  leave() { cancel(); paused = false },
  setMuted(m: boolean) {
    muted = m
    if (m) cancel(); else unlock()
    try { localStorage.setItem('cozmc-sfx', m ? 'off' : 'on') } catch { /* private mode */ }
  },
  /** For a game with a pause: nothing sounds while it is on, and what was waiting does not come back after it. */
  setPaused(on: boolean) {
    paused = on
    if (on) cancel(); else unlock()
  },
  tone(freq: number, dur = 0.08, type: OscillatorType = 'square', vol = 0.06, slide = 0) {
    if (muted || paused || ![freq, dur, vol, slide].every(Number.isFinite) || freq <= 0 || dur <= 0 || vol <= 0) return
    try {   // sound is a nicety: a browser that refuses audio must never break the game that asked for it
      dur = Math.min(dur, 4); vol = Math.min(vol, 0.25)
      play(a => {
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime
      o.type = type; o.frequency.setValueAtTime(Math.min(20_000, freq), t)
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, Math.min(20_000, freq + slide)), t + dur)
      // a few milliseconds of rise: a square wave that begins at full volume clicks
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(vol, t + Math.min(0.005, dur / 4))
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      o.connect(g).connect(out(a)); track(o, g); o.start(t); o.stop(t + dur + 0.02)
      })
    } catch { /* no sound */ }
  },
  noise(dur = 0.25, vol = 0.08) {
    if (muted || paused || !Number.isFinite(dur) || !Number.isFinite(vol) || dur <= 0 || vol <= 0) return
    try {
      play(a => {
      const len = Math.max(1, Math.floor(a.sampleRate * Math.min(dur, 4)))
      const buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0)
      const attack = Math.max(1, Math.floor(a.sampleRate * 0.003))
      for (let i = 0; i < len; i++) d[i] = sample() * Math.min(1, i / attack) * (1 - i / len)
      const s = a.createBufferSource(), g = a.createGain()
      s.buffer = buf; g.gain.value = Math.min(vol, 0.25)
      s.connect(g).connect(out(a)); track(s, g); s.start()
      })
    } catch { /* no sound */ }
  },
  /** Notes one after another, `spacing` ms apart (16 at most). The first sounds now; the others are dropped by mute, pause, a new run and leave(). */
  sequence(notes: readonly number[], spacing = 70, dur = 0.07, type: OscillatorType = 'square', vol = 0.06) {
    if (muted || paused || !Number.isFinite(spacing) || spacing < 0) return
    unlock()
    notes.slice(0, 16).forEach((freq, i) => {
      if (i === 0) this.tone(freq, dur, type, vol)
      else later(Math.min(spacing, 1000) * i, () => this.tone(freq, dur, type, vol))
    })
  },
  pickup() { this.tone(880, 0.06); later(55, () => this.tone(1320, 0.08)) },
  hit() { this.noise(0.3, 0.12); this.tone(160, 0.25, 'sawtooth', 0.07, -120) },
  /** The site's rising jingle (a level, a life, a lane cleared, an unlock). Silences nothing: what is ringing rings on. */
  start() { this.sequence([440, 554, 659, 880]) },
  /** The site's falling jingle. Silences nothing. */
  over() { this.sequence([523, 392, 330, 196], 140, 0.16, 'triangle', 0.08) },
  /** A run begins, in a game whose whole sound is this file's: the run before is silenced first, then the rising jingle. */
  runStart() { cancel(); paused = false; this.start() },
  /** That game's run is over: its sounds stop, then the falling jingle. */
  runOver() { cancel(); this.over() },
  level() { this.tone(660, 0.08); later(90, () => this.tone(990, 0.12)) },
}
