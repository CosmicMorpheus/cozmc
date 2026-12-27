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
interface Node { kind: string; frequency: Param; gain: Param; starts: unknown[][]; stops: unknown[][]; disconnected: number; onended: null | (() => void) }

/** A fresh copy of the sound kit in a world of its own: every test starts unmuted, unpaused and without an audio context. */
function harness({ muted = false, denied = false, noAudio = false, blockedStorage = false } = {}) {
  const timers = new Map<number, () => void>(), nodes: Node[] = [], contexts: Audio[] = [], writes: string[][] = [], samples: Float32Array[] = []
  let id = 0, rngCalls = 0
  const param = (): Param & Record<string, unknown> => ({ value: 0, calls: [] as unknown[][], setValueAtTime(...a: unknown[]) { this.calls.push(['set', ...a]) },
    linearRampToValueAtTime(...a: unknown[]) { this.calls.push(['linear', ...a]) }, exponentialRampToValueAtTime(...a: unknown[]) { this.calls.push(['exp', ...a]) } })
  const node = (kind: string) => {
    const n = { kind, frequency: param(), gain: param(), starts: [] as unknown[][], stops: [] as unknown[][], disconnected: 0,
      connect(target: unknown) { return target }, start(...args: unknown[]) { this.starts.push(args) }, stop(...args: unknown[]) { this.stops.push(args) },
      disconnect() { this.disconnected++ }, onended: null as null | (() => void) }
    nodes.push(n); return n
  }
  class Audio {
    state = 'suspended'; sampleRate = 44100; currentTime = 3; destination = {}; resumes = 0
    constructor() { contexts.push(this) }
    resume() { this.resumes++; if (denied) return Promise.reject(new Error('blocked')); this.state = 'running'; return Promise.resolve() }
    createOscillator() { return node('tone') }
    createBufferSource() { return node('noise') }
    createGain() { return node('gain') }
    createBuffer(_: number, len: number) { const data = new Float32Array(len); samples.push(data); return { getChannelData: () => data } }
  }
  const math = Object.create(Math); math.random = () => { rngCalls++; return 0.42 }
  const context = vm.createContext({ exports: {}, window: noAudio ? {} : { AudioContext: Audio }, Math: math,
    localStorage: { getItem() { if (blockedStorage) throw Error('denied'); return muted ? 'off' : 'on' }, setItem(...a: string[]) { if (blockedStorage) throw Error('denied'); writes.push(a) } },
    setTimeout(fn: () => void) { timers.set(++id, fn); return id }, clearTimeout(key: number) { timers.delete(key) },
  })
  new vm.Script(js, { filename: 'sfx.ts' }).runInContext(context)
  const sfx = (context.exports as { sfx: typeof import('../src/arcade/sfx').sfx }).sfx
  return { sfx, timers, nodes, contexts, writes, samples, rngCalls: () => rngCalls,
    /** every sound made so far, ringing or not */
    sources: () => nodes.filter(n => n.kind !== 'gain'),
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
  assert.ok(h.nodes.find(n => n.kind === 'gain')!.gain.calls.some(c => c[0] === 'linear'))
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
  const h = harness(); h.sfx.start(); const old = [...h.timers.values()]
  h.sfx.start(); const count = h.sources().length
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
  assert.deepEqual({ ...h.sfx.busy, state: undefined }, { voices: 0, waiting: 0, paused: false, state: undefined })
  const before = h.sources().length; h.sfx.tone(784); assert.equal(h.sources().length, before + 1, 'the site’s own jingles sound again')
  const woken = h.contexts[0].resumes; h.sfx.leave(); assert.equal(h.contexts[0].resumes, woken, 'leaving wakes nothing')
})
test('a sound that ends by itself lets go of its source and its gain', () => {
  const h = harness(); h.sfx.tone(440); const voice = h.sources()[0]; assert.equal(h.sfx.busy.voices, 1); voice.onended!()
  assert.equal(voice.disconnected, 1); assert.equal(h.nodes.find(n => n.kind === 'gain')!.disconnected, 1); assert.equal(h.sfx.busy.voices, 0)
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

test('the three 3D games hand their later notes to the sound kit, and silence it when they close', () => {
  for (const file of ['moonshot.ts', 'moonBounce.ts', 'brickByBrick.ts']) {
    const code = readFileSync(at('src/arcade/games/' + file), 'utf8')
    assert.doesNotMatch(code, /setTimeout\([^)]*sfx\./, `${file}: a note on a timer of its own would sound after mute or exit`)
    assert.match(code, /destroy\(\) \{\s*sfx\.leave\(\)/, `${file}: destroy() silences the game`)
    assert.match(code, /setMuted\(m\) \{ sfx\.setMuted\(m\) \}/, `${file}: the cabinet's Sound button reaches the kit`)
  }
})
