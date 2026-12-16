import { useRef, useState, type FormEvent } from 'react'
import { paths, steps, walletHelp } from './paths'
import type { useInterest } from './Interest'

/** Netlify Forms registers this form from public/__forms.html, which must list the same field names. */
export const formName = 'lab-application'

export function Apply({ form, discord }: { form: ReturnType<typeof useInterest>, discord: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [missing, setMissing] = useState(false)
  const contact = useRef<HTMLInputElement>(null)
  const done = useRef<HTMLParagraphElement>(null)
  const roles = paths.filter(p => form.ids.includes(p.id)).map(p => p.title).join(', ')

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    if (!String(data.get('discord')).trim() && !String(data.get('email')).trim()) {
      setMissing(true)
      contact.current?.focus()
      return
    }
    setMissing(false)
    setState('sending')
    const body = new URLSearchParams()
    data.forEach((value, key) => body.append(key, String(value)))
    try {
      const res = await fetch('/__forms.html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      })
      setState(res.ok ? 'sent' : 'error')
      if (res.ok) requestAnimationFrame(() => done.current?.focus())
    } catch {
      setState('error')
    }
  }

  return <section className="sp-message sp-apply" aria-labelledby="sp-apply">
    <div>
      <span className="sp-label">Join the Lab</span>
      <h2 id="sp-apply" tabIndex={-1}>Apply to the Lab</h2>
      <ol>{steps.map(s => <li key={s}>{s}</li>)}</ol>
      <p>{walletHelp}</p>
      <p>Prefer Discord? <button type="button" className="sp-link" onClick={() => { const el = document.getElementById('sp-share'); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'start' }) }}>Draft a message ↓</button></p>
    </div>
    <div>
      {state === 'sent' ? <p ref={done} tabIndex={-1} role="status" className="sp-sent">
        Thanks! We’ll be in touch. Come say hi in <a href={discord} target="_blank" rel="noopener noreferrer">Discord</a>.
      </p> :
      <form name={formName} method="POST" onSubmit={submit}>
        <input type="hidden" name="form-name" value={formName} />
        <input type="hidden" name="subject" value="New Playtest Lab application" />
        <p hidden><label>Leave this empty: <input name="bot-field" tabIndex={-1} autoComplete="off" /></label></p>
        <label htmlFor="sp-name">Name</label>
        <input id="sp-name" name="name" required autoComplete="nickname" maxLength={80} />
        <label htmlFor="sp-discord">Discord username</label>
        <input id="sp-discord" name="discord" ref={contact} autoComplete="off" maxLength={80}
          aria-describedby="sp-contact" aria-invalid={missing || undefined} onInput={() => setMissing(false)} />
        <label htmlFor="sp-email">Or email</label>
        <input id="sp-email" name="email" type="email" autoComplete="email" maxLength={120}
          aria-describedby="sp-contact" onInput={() => setMissing(false)} />
        <p id="sp-contact" className={missing ? 'sp-error' : 'sp-small'}>
          {missing ? 'Add your Discord username or your email so we can reach you.' : 'We need one of these to reach you.'}</p>
        <fieldset>
          <legend>Paths you’re into</legend>
          <div className="sp-chips sp-roles">{paths.map(p =>
            <label key={p.id}><input type="checkbox" checked={form.ids.includes(p.id)}
              onChange={() => form.toggle(p.id)} /> <span>{p.task} <small>{p.title}</small></span></label>
          )}</div>
          <input type="hidden" name="roles" value={roles} />
        </fieldset>
        <label htmlFor="sp-note">Anything else? (optional)</label>
        <textarea id="sp-note" name="note" rows={3} maxLength={1000} placeholder="Making a game? Tell us about it."
          onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()} />
        <p className="sp-small">Only the COZMC team reads applications. Applying doesn’t guarantee a spot. Want yours deleted? Just ask us in Discord.</p>
        <div className="sp-actions">
          <button type="submit" className="sp-primary" disabled={state === 'sending'}>
            {state === 'sending' ? 'Sending…' : 'Send application'}</button>
        </div>
        <p role="status" aria-live="polite" className="sp-error">
          {state === 'error' && 'That didn’t send. Try again, or apply in Discord instead.'}</p>
      </form>}
    </div>
  </section>
}
