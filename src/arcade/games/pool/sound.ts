type Contact = 'strike' | 'ball' | 'rail' | 'pocket'
// A short impulse excites the material's resonances. Bake once, never per contact.
type Mode = [frequency: number, amplitude: number, decay: number]
const material: Record<Contact, [duration: number, hiss: number, tail: number, ...modes: Mode[]]> = {
  strike: [.095, .45, .004, [530, .43, .016], [1460, .34, .008], [3170, .22, .006]],
  ball: [.052, .30, .001, [1990, .49, .005], [3310, .44, .007], [5420, .24, .003]],
  rail: [.110, .14, .005, [176, .48, .022], [409, .30, .013], [863, .13, .007]],
  pocket: [.340, .19, .010, [115, .46, .044], [286, .33, .029], [621, .14, .021]],
}

function impulse(ctx: AudioContext, kind: Contact) {
  const [duration, hiss, tail, ...modes] = material[kind]
  const buffer = ctx.createBuffer(1, Math.ceil(duration * ctx.sampleRate), ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  let seed = 127
  for (let i = 0; i < samples.length; i++) {
    const t = i / ctx.sampleRate
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    let sample = seed / 2147483648 * hiss * Math.exp(-t / tail)
    for (const [hz, gain, decay] of modes) {
      sample += gain * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / decay)
    }
    samples[i] = sample * Math.min(1, t * 6000)
    // Two softer knocks as the ball settles in the pocket.
    if (kind === 'pocket') {
      if (t >= .086) samples[i] += .44 * samples[Math.floor((t - .086) * ctx.sampleRate * .83)]
      if (t >= .145) samples[i] += .20 * samples[Math.floor((t - .145) * ctx.sampleRate)]
    }
  }
  return buffer
}

export class PoolSound {
  private ctx?: AudioContext
  private output?: GainNode
  private sounds = new Map<Contact, AudioBuffer>()
  private last = new Map<Contact, number>()
  private muted = false
  private disposed = false

  /** Call from a pointer or keyboard gesture. Audio remains optional. */
  unlock(): void {
    if (this.disposed || this.muted || typeof window === 'undefined') return
    try {
      if (!this.ctx) {
        const Audio = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Audio) return
        this.ctx = new Audio()
        this.output = this.ctx.createGain()
        this.output.connect(this.ctx.destination)
        for (const kind of Object.keys(material) as Contact[]) this.sounds.set(kind, impulse(this.ctx, kind))
      }
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => { })
    } catch { /* Some browsers disable Web Audio entirely. */ }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.output && this.ctx) this.output.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, .003)
  }

  hit(kind: Contact, speed: number, pan: number): void {
    const ctx = this.ctx, buffer = this.sounds.get(kind)
    if (this.muted || !ctx || !this.output || !buffer || !Number.isFinite(speed)) return
    if ((kind === 'ball' || kind === 'rail') && speed < .05) return
    const now = ctx.currentTime
    // Coalesce clustered rack impacts without suppressing a simultaneous pot.
    if (now - (this.last.get(kind) ?? -1) < (kind === 'ball' ? .012 : .028)) return
    this.last.set(kind, now)
    const power = Math.sqrt(Math.max(0, Math.min(1, speed / 4)))
    const src = ctx.createBufferSource(), level = ctx.createGain()
    src.buffer = buffer
    src.playbackRate.value = .95 + .09 * power
    level.gain.value = kind === 'pocket' ? .26 + .10 * power : .32 * power
    src.connect(level)
    if (typeof ctx.createStereoPanner === 'function') {
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = .68 * Math.max(-1, Math.min(1, pan || 0))
      level.connect(stereo).connect(this.output)
    } else level.connect(this.output)
    src.start(now)
  }

  destroy(): void {
    this.disposed = true
    this.output?.disconnect()
    if (this.ctx?.close) void this.ctx.close().catch(() => { })
    this.ctx = undefined
    this.output = undefined
    this.sounds.clear()
    this.last.clear()
  }
}
