/* The arcade's sound kit (src/arcade/sfx.ts): the real file, run against a stand-in for Web Audio with a clock the test turns by hand.
   What it must do: wake a sleeping audio context, survive a browser that refuses or has no audio, silence waiting notes and ringing sounds on mute,
   pause, a new run and leaving a game, never ring more than 24 sounds at once, and never draw from Math.random. `npm test`. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const at = (p: string) => new URL('../' + p, import.meta.url)
const source = readFileSync(at('src/arcade/sfx.ts'), 'utf8')
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, removeComments: true } }).outputText

interface Param { value: number; calls: unknown[][] }
interface Node { kind: string; frequency: Param; gain: Param; starts: unknown[][]; stops: unknown[][]; disconnected: number; onended: null | (() => void); to: unknown; curve: Float32Array | null; oversample: string }

/** A fresh copy of the sound kit in a world of its own: every test starts unmuted, unpaused and without an audio context. */
/** `slow`: the context does not wake by itself; the test wakes it with wake(), as a browser does some time after a press. `noShaper`: an old browser. */
function harness({ muted = false, denied = false, noAudio = false, blockedStorage = false, slow = false, noShaper = false } = {}) {
  const timers = new Map<number, () => void>(), nodes: Node[] = [], contexts: Audio[] = [], writes: string[][] = [], samples: Float32Array[] = []
  let id = 0, rngCalls = 0, clock = 1000
  const wakers: (() => void)[] = []
  const param = (): Param & Record<string, unknown> => ({ value: 0, calls: [] as unknown[][], setValueAtTime(...a: unknown[]) { this.calls.push(['set', ...a]) },
    linearRampToValueAtTime(...a: unknown[]) { this.calls.push(['linear', ...a]) }, exponentialRampToValueAtTime(...a: unknown[]) { this.calls.push(['exp', ...a]) } })
  const node = (kind: string) => {
    const n = { kind, frequency: param(), gain: param(), starts: [] as unknown[][], stops: [] as unknown[][], disconnected: 0, to: null as unknown, curve: null as Float32Array | null, oversample: '',
      connect(target: unknown) { this.to = target; return target }, start(...args: unknown[]) { this.starts.push(args) }, stop(...args: unknown[]) { this.stops.push(args) },
      disconnect() { this.disconnected++ }, onended: null as null | (() => void) }
    nodes.push(n); return n
  }
  class Audio {
    state = 'suspended'; sampleRate = 44100; currentTime = 3; destination = {}; resumes = 0
    constructor() { contexts.push(this) }
    resume() {
      this.resumes++; if (denied) return Promise.reject(new Error('blocked'))
      if (slow) return new Promise<void>(done => wakers.push(() => { this.state = 'running'; done() }))
      this.state = 'running'; return Promise.resolve()
    }
    createWaveShaper() { if (noShaper) throw new Error('none'); return node('shaper') }
    createOscillator() { return node('tone') }
    createBufferSource() { return node('noise') }
    createGain() { return node('gain') }
    createBuffer(_: number, len: number) { const data = new Float32Array(len); samples.push(data); return { getChannelData: () => data } }
  }
  const math = Object.create(Math); math.random = () => { rngCalls++; return 0.42 }
  const context = vm.createContext({ exports: {}, performance: { now: () => clock }, window: noAudio ? {} : { AudioContext: Audio }, Math: math,
    localStorage: { getItem() { if (blockedStorage) throw Error('denied'); return muted ? 'off' : 'on' }, setItem(...a: string[]) { if (blockedStorage) throw Error('denied'); writes.push(a) } },
    setTimeout(fn: () => void) { timers.set(++id, fn); return id }, clearTimeout(key: number) { timers.delete(key) },
  })
  new vm.Script(js, { filename: 'sfx.ts' }).runInContext(context)
  const sfx = (context.exports as { sfx: typeof import('../src/arcade/sfx').sfx }).sfx
  return { sfx, timers, nodes, contexts, writes, samples, rngCalls: () => rngCalls,
    /** every sound made so far, ringing or not */
    sources: () => nodes.filter(n => n.kind === 'tone' || n.kind === 'noise'),
    /** the page's clock goes on by so many ms */
    wait(ms: number) { clock += ms },
    /** the browser lets the context play (only with `slow`); resolves when the sound kit has heard of it */
    async wake() { wakers.splice(0).forEach(w => w()); await new Promise(resolve => setImmediate(resolve)) },
    /** the clock: every waiting note is due */
    flush() { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()) } }
}

test('muted: no audio context is made and no note waits', () => {
  const h = harness({ muted: true }); h.sfx.start(); h.sfx.hit(); h.sfx.pickup(); h.sfx.sequence([440, 550])
  assert.equal(h.contexts.length, 0); assert.equal(h.timers.size, 0)
})
test('a run’s start wakes a sleeping context before the first note, and every note has a short rise', () => {
  const h = harness(); h.sfx.start()
  assert.equal(h.contexts[0].state, 'running'); assert.equal(h.contexts[0].resumes, 1)
  assert.equal(h.sources().length, 1); assert.equal(h.timers.size, 3)
  assert.ok(h.nodes.find(n => n.kind === 'gain' && n.gain.calls.length)!.gain.calls.some(c => c[0] === 'linear'))
})
test('pause silences waiting notes and ringing sounds; resume plays nothing that was waiting', () => {
  const h = harness(); h.sfx.start(); const stale = [...h.timers.values()], before = h.sources().length
  h.sfx.setPaused(true)
  assert.equal(h.timers.size, 0); assert.ok(h.sources().every(n => n.disconnected > 0))
  h.sfx.hit(); h.sfx.sequence([440, 550]); assert.equal(h.sources().length, before, 'nothing sounds while paused'); assert.equal(h.timers.size, 0)
  h.sfx.setPaused(false); stale.forEach(fn => fn()); assert.equal(h.sources().length, before, 'the old notes do not come back')
  h.sfx.pickup(); assert.equal(h.sources().length, before + 1)
})
test('mute stops what is ringing and drops what was waiting, also after sound is switched on again', () => {
  const h = harness(); h.sfx.level(); const stale = [...h.timers.values()], before = h.sources().length
  h.sfx.setMuted(true); assert.equal(h.timers.size, 0); assert.ok(h.sources().every(n => n.disconnected > 0))
  h.sfx.setMuted(false); stale.forEach(fn => fn()); assert.equal(h.sources().length, before)
  assert.equal(h.writes.at(-1)![1], 'on')
})
test('a new run replaces the old fanfare: no notes of two runs on top of each other', () => {
  const h = harness(); h.sfx.runStart(); const old = [...h.timers.values()]
  h.sfx.runStart(); const count = h.sources().length
  old.forEach(fn => fn()); assert.equal(h.sources().length, count); assert.equal(h.timers.size, 3)
  h.flush(); assert.equal(h.sources().length, count + 3)
})
test('cancel stops noise and tones alike, and may be called twice', () => {
  const h = harness(); h.sfx.hit(); h.sfx.pickup(); h.sfx.cancel()
  assert.equal(h.timers.size, 0); assert.ok(h.sources().every(n => n.disconnected > 0 && n.stops.length > 0))
  assert.doesNotThrow(() => h.sfx.cancel())
})
test('leaving a game silences it and leaves no pause behind for the rest of the site', () => {
  const h = harness(); h.sfx.start(); h.sfx.setPaused(true); h.sfx.leave()
  assert.deepEqual({ ...h.sfx.busy, state: undefined }, { voices: 0, waiting: 0, held: 0, paused: false, state: undefined })
  const before = h.sources().length; h.sfx.tone(784); assert.equal(h.sources().length, before + 1, 'the site’s own jingles sound again')
  const woken = h.contexts[0].resumes; h.sfx.leave(); assert.equal(h.contexts[0].resumes, woken, 'leaving wakes nothing')
})
test('a sound that ends by itself lets go of its source and its gain', () => {
  const h = harness(); h.sfx.tone(440); const voice = h.sources()[0]; assert.equal(h.sfx.busy.voices, 1); voice.onended!()
  assert.equal(voice.disconnected, 1); assert.equal(h.nodes.find(n => n.kind === 'gain' && n.gain.calls.length)!.disconnected, 1); assert.equal(h.sfx.busy.voices, 0)
})
test('a browser that refuses to start audio breaks nothing', async () => {
  const h = harness({ denied: true }); assert.doesNotThrow(() => { h.sfx.start(); h.sfx.hit(); h.sfx.setPaused(true); h.sfx.setPaused(false); h.sfx.setMuted(false) })
  await new Promise(resolve => setImmediate(resolve))               // the refusal arrives later: it must not be an unhandled rejection
})
test('no Web Audio at all, and storage refused: harmless', () => {
  const h = harness({ noAudio: true, blockedStorage: true })
  assert.doesNotThrow(() => { h.sfx.setMuted(false); h.sfx.start(); h.flush(); h.sfx.hit(); h.sfx.sequence([1, 2, 3]); h.sfx.cancel(); h.sfx.leave() })
})
test('noise never draws from Math.random, which Free Play’s course shares', () => {
  const h = harness(); h.sfx.noise(0.05); h.sfx.hit(); h.sfx.start(); h.flush()
  assert.equal(h.rngCalls(), 0); assert.equal(Math.abs(h.samples[0][0]), 0, 'begins at silence')
  assert.ok(h.samples[0].some(x => x > 0) && h.samples[0].some(x => x < 0))
  assert.doesNotMatch(js, /Math\.random/, 'not in the code (the comments are gone from it)')
})
test('nonsense pitches, lengths and volumes make no sound and no context', () => {
  const h = harness(); h.sfx.tone(NaN); h.sfx.tone(440, -1); h.sfx.tone(-5); h.sfx.noise(Infinity); h.sfx.noise(1, -2); h.sfx.sequence([440], NaN)
  assert.equal(h.contexts.length, 0)
})
test('an interrupted context is woken again and a closed one is made anew', () => {
  const h = harness(); h.sfx.unlock(); h.contexts[0].state = 'interrupted'; h.sfx.unlock()
  assert.equal(h.contexts[0].resumes, 2)
  h.contexts[0].state = 'closed'; h.sfx.unlock(); assert.equal(h.contexts.length, 2)
  h.sfx.tone(440); assert.equal(h.sources().length, 1, 'and it plays')
})
test('never more than 24 sounds at once: the oldest gives way', () => {
  const h = harness(); for (let i = 0; i < 40; i++) { h.sfx.tone(440); assert.ok(h.sfx.busy.voices <= 24) }
  assert.equal(h.sources().filter(n => n.disconnected === 0).length, 24); assert.equal(h.sfx.busy.voices, 24)
  for (let i = 0; i < 20; i++) h.sfx.noise(0.1)
  assert.equal(h.sfx.busy.voices, 24)
  h.sfx.cancel(); assert.ok(h.sources().every(n => n.disconnected > 0)); assert.equal(h.sfx.busy.voices, 0)
})
test('a sequence is 16 notes at most, the first at once, and loudness and length are bounded', () => {
  const h = harness(); h.sfx.sequence(Array.from({ length: 40 }, (_, i) => 200 + i), 10)
  assert.equal(h.sources().length, 1); assert.equal(h.timers.size, 15)
  h.sfx.cancel(); h.sfx.tone(440, 99, 'square', 9)
  const gain = h.nodes.filter(n => n.kind === 'gain').at(-1)!.gain.calls
  assert.deepEqual(gain.find(c => c[0] === 'linear')!.slice(1, 2), [0.25]); assert.deepEqual(gain.find(c => c[0] === 'exp')!.slice(2), [3 + 4])
})
test('the cues keep the notes they always had', () => {
  const notes = (h: ReturnType<typeof harness>) => h.sources().map(n => [n.frequency.calls[0][1], n.stops[0]?.[0]])
  const close = (got: unknown[][], want: number[][]) => { assert.equal(got.length, want.length); got.forEach((g, i) => { assert.equal(g[0], want[i][0]); assert.ok(Math.abs((g[1] as number) - (3 + want[i][1] + 0.02)) < 1e-9, `note ${i} lasts ${want[i][1]}`) }) }
  let h = harness(); h.sfx.pickup(); h.flush(); close(notes(h), [[880, 0.06], [1320, 0.08]])
  h = harness(); h.sfx.level(); h.flush(); close(notes(h), [[660, 0.08], [990, 0.12]])
  h = harness(); h.sfx.start(); h.flush(); close(notes(h), [[440, 0.07], [554, 0.07], [659, 0.07], [880, 0.07]])
  h = harness(); h.sfx.over(); h.flush(); close(notes(h), [[523, 0.16], [392, 0.16], [330, 0.16], [196, 0.16]])
})

test('the site’s jingles silence nothing: a sound of another game rings on through start() and over()', () => {
  // Belt Breaker's extra life and Nightshift Salvage's cleared lane and ferry call sfx.start() and sfx.over() in the middle of play
  const h = harness(); h.sfx.hit(); h.sfx.tone(300, 2); h.sfx.level(); const ringing = h.sources(), waiting = [...h.timers.keys()]
  h.sfx.start()
  assert.ok(ringing.every(n => n.disconnected === 0 && n.stops.length <= 1), 'what was ringing rings on'); assert.ok(waiting.every(k => h.timers.has(k)), 'what was waiting still waits')
  h.sfx.over()
  assert.ok(ringing.every(n => n.disconnected === 0 && n.stops.length <= 1)); assert.ok(waiting.every(k => h.timers.has(k)))
  assert.equal(h.timers.size, waiting.length + 3 + 3); assert.equal(h.sfx.busy.voices, ringing.length + 2)
  h.flush(); assert.equal(h.sources().length, ringing.length + 1 + 4 + 4, 'level’s second note and both jingles sounded in full')
})
test('a run’s start and end in the three games silence the run before; the notes are the same jingles', () => {
  const h = harness(); h.sfx.hit(); h.sfx.level(); const ringing = h.sources()
  h.sfx.runStart(); assert.ok(ringing.every(n => n.disconnected > 0)); assert.equal(h.timers.size, 3); h.flush()
  const first = h.sources().slice(ringing.length); assert.deepEqual(first.map(n => n.frequency.calls[0][1]), [440, 554, 659, 880])
  h.sfx.tone(300, 2); h.sfx.runOver(); assert.ok(h.sources().slice(0, -1).every(n => n.disconnected > 0)); h.flush()
  assert.deepEqual(h.sources().slice(-4).map(n => n.frequency.calls[0][1]), [523, 392, 330, 196])
})
test('the other games and the site call the plain jingles, the three 3D games the run’s own', () => {
  for (const file of ['moonshot.ts', 'moonBounce.ts', 'brickByBrick.ts']) {
    const code = readFileSync(at('src/arcade/games/' + file), 'utf8')
    assert.match(code, /sfx\.runStart\(\)/, file); assert.match(code, /sfx\.runOver\(\)/, file); assert.doesNotMatch(code, /sfx\.(start|over)\(\)/, file)
  }
  for (const file of ['arcade/games/beltBreaker.ts', 'arcade/games/salvage.ts', 'arcade/games/reapersRelics.ts', 'arcade/games/stardustRun.ts', 'slingshot/scene.ts', 'companion/room.ts']) {
    const code = readFileSync(at('src/' + file), 'utf8')
    assert.doesNotMatch(code, /sfx\.(runStart|runOver|cancel|leave)\(/, `${file}: nothing here may cut a ringing sound short`)
  }
})
test('a context that cannot play is handed nothing: sounds asked for meanwhile do not burst when it wakes', async () => {
  const h = harness({ slow: true })
  for (let i = 0; i < 30; i++) { h.sfx.hit(); h.sfx.pickup(); h.wait(100) }           // three seconds of play behind a context the browser holds back
  h.flush(); assert.equal(h.sources().length, 0, 'nothing is handed to a context that cannot play'); assert.ok(h.sfx.busy.held <= 8)
  h.wait(5000); await h.wake()
  assert.equal(h.sources().length, 0, 'what was asked for long ago never sounds'); assert.equal(h.sfx.busy.held, 0)
  h.sfx.pickup(); assert.equal(h.sources().length, 1, 'and from now on sounds play at once')
})
test('the first press of a visit: a sound asked for just before the context wakes still sounds, once', async () => {
  const h = harness({ slow: true }); h.sfx.start()
  assert.equal(h.sources().length, 0); assert.equal(h.sfx.busy.held, 1)
  h.wait(40); await h.wake(); assert.equal(h.sources().length, 1, 'the first note, 40 ms late'); assert.equal(h.sfx.busy.held, 0)
  h.flush(); assert.equal(h.sources().length, 4)
  await h.wake(); assert.equal(h.sources().length, 4)
})
test('an interrupted context (a call, another tab) holds sounds back the same way, and mute, a new run and leaving forget them', async () => {
  let h = harness({ slow: true }); h.sfx.unlock(); await h.wake(); h.sfx.tone(440); assert.equal(h.sources().length, 1)
  h.contexts[0].state = 'interrupted'; for (let i = 0; i < 20; i++) h.sfx.hit()
  assert.equal(h.sources().length, 1); h.wait(151); await h.wake(); assert.equal(h.sources().length, 1, '151 ms later: too late')
  h.contexts[0].state = 'interrupted'; h.sfx.tone(500); h.sfx.tone(600); h.wait(150); await h.wake(); assert.equal(h.sources().length, 3, 'within 150 ms: they sound')
  for (const forget of ['setMuted', 'leave', 'runStart', 'setPaused'] as const) {
    h = harness({ slow: true }); h.sfx.tone(440); h.sfx.tone(550); assert.equal(h.sfx.busy.held, 2)
    if (forget === 'setMuted') { h.sfx.setMuted(true); h.sfx.setMuted(false) } else if (forget === 'setPaused') { h.sfx.setPaused(true); h.sfx.setPaused(false) } else h.sfx[forget]()
    h.timers.clear(); const kept = h.sfx.busy.held; await h.wake()
    assert.equal(h.sources().length, forget === 'runStart' ? 1 : 0, `${forget}: the two tones never sound`); assert.equal(kept, forget === 'runStart' ? 1 : 0)
  }
})
test('every sound goes through one soft limiter that leaves ordinary play exactly as it was and cannot clip', () => {
  const h = harness(); h.sfx.hit(); h.sfx.tone(440)
  const shapers = h.nodes.filter(n => n.kind === 'shaper'); assert.equal(shapers.length, 1, 'one for the context, not one a sound')
  const shaper = shapers[0], pre = h.nodes.find(n => n.to === shaper)!, voices = h.nodes.filter(n => n.kind === 'gain' && n !== pre)
  assert.equal(shaper.to, h.contexts[0].destination); assert.equal(shaper.oversample, 'none'); assert.equal(voices.length, 3); assert.ok(voices.every(v => v.to === pre))
  // what the browser does: the sum times the gain in front, looked up in the curve (-1..1 across it, straight lines between its points)
  const curve = shaper.curve!, through = (x: number) => { const at = (Math.max(-1, Math.min(1, x * pre.gain.value)) + 1) / 2 * (curve.length - 1), i = Math.min(curve.length - 2, Math.floor(at)); return curve[i] + (curve[i + 1] - curve[i]) * (at - i) }
  for (const x of [0, 0.0001, -0.06, 0.12, 0.19, 0.25, -0.37, 0.5, -0.5]) assert.ok(Math.abs(through(x) - x) < 1e-6, `${x} passes as it is`)
  let last = -2
  for (let x = -8; x <= 8; x += 0.01) { const y = through(x); assert.ok(Math.abs(y) <= 0.98 + 1e-6, `${x} stays under full scale`); assert.ok(y >= last, 'never bends back'); last = y }
  assert.ok(through(24 * 0.25) < 0.981 && through(24 * 0.25) > 0.97, '24 sounds at the loudest allowed'); assert.ok(through(100) < 0.981, 'and beyond')
  assert.ok(Math.abs(through(0.75) - 0.7298) < 0.001, 'bends over gently above a half')
  h.contexts[0].state = 'closed'; h.sfx.tone(440); assert.equal(h.nodes.filter(n => n.kind === 'shaper').length, 2, 'a new context gets its own')
})
test('a browser without a wave shaper plays straight to the speakers', () => {
  const h = harness({ noShaper: true }); h.sfx.tone(440); h.sfx.noise(0.1)
  assert.equal(h.sources().length, 2); assert.ok(h.nodes.filter(n => n.kind === 'gain' && n.gain.calls.length + n.gain.value > 0).every(g => g.to === h.contexts[0].destination))
})

test('the three 3D games hand their later notes to the sound kit, and silence it when they close', () => {
  for (const file of ['moonshot.ts', 'moonBounce.ts', 'brickByBrick.ts']) {
    const code = readFileSync(at('src/arcade/games/' + file), 'utf8')
    assert.doesNotMatch(code, /setTimeout\([^)]*sfx\./, `${file}: a note on a timer of its own would sound after mute or exit`)
    assert.match(code, /destroy\(\) \{\s*sfx\.leave\(\)/, `${file}: destroy() silences the game`)
    assert.match(code, /setMuted\(m\) \{ sfx\.setMuted\(m\) \}/, `${file}: the cabinet's Sound button reaches the kit`)
  }
})
