import { useRef, useState } from 'react'
import { devices, message, paths, type Device, type PathId, type Want } from './paths'

export function useInterest() {
  const [ids, setIds] = useState<PathId[]>([])
  const [want, setWant] = useState<Want[]>([])
  const [device, setDevice] = useState<Device>('')
  const [edit, setEdit] = useState<string | null>(null)
  const [feedback, setFeedback] = useState('')
  const editor = useRef<HTMLTextAreaElement>(null)
  const version = useRef(0)
  const generated = message(ids, device)
  const text = edit ?? generated
  const changed = edit !== null && edit !== generated

  function clearResult() {
    version.current++
    setFeedback('')
  }
  function toggle(id: PathId) {
    clearResult()
    setIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id])
  }
  function reset() {
    clearResult()
    setEdit(null)
    setIds([])
    setDevice('')
    setFeedback('Cleared.')
  }
  async function copy() {
    if (!text.trim() || !ids.length) return
    const attempt = ++version.current
    setFeedback('')
    try {
      await navigator.clipboard.writeText(text)
      if (version.current === attempt) setFeedback('Copied! Paste it in Discord when you’re ready.')
    } catch {
      if (version.current !== attempt) return
      editor.current?.focus()
      editor.current?.select()
      setFeedback('Couldn’t copy it for you. The text is selected, so copy it yourself.')
    }
  }
  /** What someone applying is here for (the form's first question). */
  const toggleWant = (w: Want) => setWant(prev => prev.includes(w) ? prev.filter(x => x !== w) : [...prev, w])
  const addWant = (w: Want) => setWant(prev => prev.includes(w) ? prev : [...prev, w])
  /** A Guardian's Apply button: tick its path and what applying through it means. */
  const pick = (id: PathId) => {
    if (!ids.includes(id)) toggle(id)
    const p = paths.find(x => x.id === id)
    if (p) addWant(p.want)
  }
  return {
    want, toggleWant, addWant, pick,
    ids, device, text, changed, feedback, editor, copy, reset, toggle,
    changeDevice: (value: Device) => { clearResult(); setDevice(value) },
    changeText: (value: string) => { clearResult(); setEdit(value === generated ? null : value) },
    rebuild: () => { clearResult(); setEdit(null) },
  }
}

export function Interest({ form, discord }: {
  form: ReturnType<typeof useInterest>
  discord: string
}) {
  const { ids, device, text, feedback, editor, changed } = form
  return <section className="sp-message" aria-labelledby="sp-share">
    <div>
      <span className="sp-label">Prefer Discord?</span>
      <h2 id="sp-share" tabIndex={-1}>Say hi in Discord</h2>
      <p>Pick your paths and we’ll write a message for you. Copy it and post it in our Discord. Nothing is sent from this page.</p>
      <fieldset>
        <legend>My paths</legend>
        <div className="sp-chips">{paths.map(p =>
          <label key={p.id}><input type="checkbox" checked={ids.includes(p.id)}
            onChange={() => form.toggle(p.id)} /> {p.title}</label>
        )}</div>
      </fieldset>
      <label htmlFor="sp-device">Device (optional)</label>
      <select id="sp-device" value={device} onChange={e => form.changeDevice(e.target.value as Device)}>
        <option value="">Skip device</option>
        {devices.map(d => <option key={d}>{d}</option>)}
      </select>
    </div>
    <div>
      <label htmlFor="sp-draft">Your message (you can edit it)</label>
      <textarea ref={editor} id="sp-draft" value={text} rows={6}
        aria-describedby="sp-help" placeholder="Pick a path to start your message."
        readOnly={!ids.length && !text}
        onChange={e => form.changeText(e.currentTarget.value)}
        onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()} />
      <p id="sp-help">{!ids.length ? 'Pick a path to start your message.' :
        changed ? 'Your edits are kept. Rebuild to start over from your picks.' :
        'Open Discord and paste it in the community chat.'}</p>
      <div className="sp-actions">
        <button type="button" className="sp-primary" disabled={!ids.length || !text.trim()} onClick={form.copy}>Copy my message</button>
        {discord && <a className="sp-button" href={discord} target="_blank" rel="noopener noreferrer">Open Discord ↗</a>}
        {changed && !!ids.length && <button type="button" onClick={form.rebuild}>Rebuild draft</button>}
        <button type="button" onClick={form.reset}>Reset</button>
      </div>
      <p role="status" aria-live="polite" className="sp-confirm">{feedback}</p>
    </div>
  </section>
}
