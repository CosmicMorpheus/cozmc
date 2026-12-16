import { useRef, useState } from 'react'
import { devices, message, paths, type Device, type PathId } from './paths'

export function useInterest() {
  const [ids, setIds] = useState<PathId[]>([])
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
    setFeedback('Selections and message cleared.')
  }
  async function copy() {
    if (!text.trim() || !ids.length) return
    const attempt = ++version.current
    setFeedback('')
    try {
      await navigator.clipboard.writeText(text)
      if (version.current === attempt) setFeedback('Copied. Open Discord and paste when you’re ready. Nothing was posted.')
    } catch {
      if (version.current !== attempt) return
      editor.current?.focus()
      editor.current?.select()
      setFeedback('Automatic copy is unavailable. Use Ctrl+C, Command+C or the Copy option on your phone.')
    }
  }
  return {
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
      <span className="sp-label">Discord interest check</span>
      <h2 id="sp-share" tabIndex={-1}>Tell us how you’d help</h2>
      <p>Choose as many paths as you like. This draft stays on the page. Copying it won’t register you or send anything.</p>
      <fieldset>
        <legend>My paths</legend>
        <div className="sp-chips">{paths.map(p =>
          <label key={p.id}><input type="checkbox" checked={ids.includes(p.id)}
            onChange={() => form.toggle(p.id)} /> {p.name.slice(4)}</label>
        )}</div>
      </fieldset>
      <label htmlFor="sp-device">Device (optional)</label>
      <select id="sp-device" value={device} onChange={e => form.changeDevice(e.target.value as Device)}>
        <option value="">Skip device</option>
        {devices.map(d => <option key={d}>{d}</option>)}
      </select>
    </div>
    <div>
      <label htmlFor="sp-draft">Your editable message</label>
      <textarea ref={editor} id="sp-draft" value={text} rows={6}
        aria-describedby="sp-help" placeholder="Choose a path to start your message."
        readOnly={!ids.length && !text}
        onChange={e => form.changeText(e.currentTarget.value)}
        onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()} />
      <p id="sp-help">{!ids.length ? 'Choose at least one path to copy your message.' :
        changed ? 'Your edits are preserved. Rebuild to replace them with your current selections.' :
        'Open the server separately and paste your message in the community discussion.'}</p>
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
