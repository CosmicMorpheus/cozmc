import { useRef, useState, type FormEvent } from 'react'
import { choose, devices, eligibility, paths, stages, wants } from './paths'
import { emailLooksRight, publicPage } from './checks'
import type { useInterest } from './Interest'

/** Netlify Forms registers this form from public/__forms.html, which must list the same field names. */
export const formName = 'lab-application'

/** Typing in a field must not reach the site's keyboard shortcuts. */
const stop = { onKeyDown: (e: { stopPropagation(): void }) => e.stopPropagation(), onKeyUp: (e: { stopPropagation(): void }) => e.stopPropagation() }

export function Apply({ form, discord }: { form: ReturnType<typeof useInterest>, discord: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [problem, setProblem] = useState<'' | 'name' | 'contact' | 'email' | 'link' | 'age'>('')
  const [plays, setPlays] = useState<string[]>([])
  const nameField = useRef<HTMLInputElement>(null)
  const contact = useRef<HTMLInputElement>(null)
  const emailField = useRef<HTMLInputElement>(null)
  const linkField = useRef<HTMLInputElement>(null)
  const ageBox = useRef<HTMLInputElement>(null)
  const done = useRef<HTMLParagraphElement>(null)
  const roles = paths.filter(p => form.ids.includes(p.id)).map(p => p.title).join(', ')
  const tester = form.want.includes('test')
  const developer = form.want.includes('game')
  const label = developer && form.want.length === 1 ? 'Request a playtest' : tester && form.want.length === 1 ? 'Apply to join the Lab' : 'Send application'

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (state === 'sending') return
    const data = new FormData(e.currentTarget)
    const text = (key: string) => String(data.get(key) ?? '').trim()
    if (!text('name')) {
      setProblem('name')
      nameField.current?.focus()
      return
    }
    if (!text('discord') && !text('email')) {
      setProblem('contact')
      contact.current?.focus()
      return
    }
    // optional fields are checked only when filled in, so Discord-only applications still go through
    if (text('email') && !emailLooksRight(text('email'))) {
      setProblem('email')
      emailField.current?.focus()
      return
    }
    if (text('link') && !publicPage(text('link'))) {
      setProblem('link')
      linkField.current?.focus()
      return
    }
    if (data.get('adult') !== 'Yes') {
      setProblem('age')
      ageBox.current?.focus()
      return
    }
    setProblem('')
    setState('sending')
    const body = new URLSearchParams()
    data.forEach((value, key) => body.append(key, String(value).trim()))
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

  return <section className="sp-apply" aria-labelledby="sp-apply">
    <h2 id="sp-apply" tabIndex={-1}>Apply to the Lab</h2>
    <p className="sp-small">{eligibility}</p>
    <div>
      {state === 'sent' ? <p ref={done} tabIndex={-1} role="status" className="sp-sent">
        Application received. We’ll review your interests and contact you about next steps. Join our <a href={discord} target="_blank" rel="noopener noreferrer">public Discord</a> to meet the community.
      </p> :
      <form name={formName} method="POST" onSubmit={submit} noValidate>
        <input type="hidden" name="form-name" value={formName} />
        <input type="hidden" name="subject" value="New Playtest Lab application" />
        <p hidden><label>Leave this empty: <input name="bot-field" tabIndex={-1} autoComplete="off" /></label></p>
        <label htmlFor="sp-name">Name or community display name</label>
        <input id="sp-name" name="name" ref={nameField} required autoComplete="nickname" maxLength={80}
          aria-invalid={problem === 'name' || undefined} aria-describedby={problem === 'name' ? 'sp-name-error' : undefined}
          onInput={() => setProblem('')} {...stop} />
        {problem === 'name' && <p id="sp-name-error" className="sp-error">Add the name you’d like us to use.</p>}
        <label htmlFor="sp-discord">Discord username</label>
        <input id="sp-discord" name="discord" ref={contact} autoComplete="off" maxLength={80}
          aria-describedby="sp-contact" aria-invalid={problem === 'contact' || undefined} onInput={() => setProblem('')} {...stop} />
        <label htmlFor="sp-email">Or email</label>
        <input id="sp-email" name="email" type="email" autoComplete="email" maxLength={120} ref={emailField}
          aria-invalid={problem === 'email' || undefined} aria-describedby={problem === 'email' ? 'sp-email-error sp-contact' : 'sp-contact'}
          onInput={() => setProblem('')} {...stop} />
        {problem === 'email' && <p id="sp-email-error" className="sp-error">Check the email address, for example name@example.com. Or leave it empty and give your Discord username.</p>}
        <p id="sp-contact" className={problem === 'contact' ? 'sp-error' : 'sp-small'}>
          {problem === 'contact' ? 'Add your Discord username or your email so we can reach you.' : 'Give one of these. We’ll use it to follow up.'}</p>

        <fieldset>
          <legend>What brings you here?</legend>
          <div className="sp-chips">{wants.map(w =>
            <label key={w.id}><input type="checkbox" checked={form.want.includes(w.id)}
              onChange={() => form.toggleWant(w.id)} /> {w.label}</label>
          )}</div>
          <input type="hidden" name="interest" value={wants.filter(w => form.want.includes(w.id)).map(w => w.label).join(', ')} />
        </fieldset>

        {tester && <fieldset>
          <legend>What do you play on? (optional)</legend>
          <div className="sp-chips">{devices.map(d =>
            <label key={d}><input type="checkbox" checked={plays.includes(d)}
              onChange={() => setPlays(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d])} /> {d}</label>
          )}</div>
          <input type="hidden" name="devices" value={devices.filter(d => plays.includes(d)).join(', ')} />
        </fieldset>}

        {developer && <fieldset className="sp-dev">
          <legend>About your game (optional)</legend>
          <label htmlFor="sp-game">Game name</label>
          <input id="sp-game" name="game" maxLength={100} {...stop} />
          <label htmlFor="sp-platforms">Platforms it runs on</label>
          <input id="sp-platforms" name="platforms" maxLength={100} placeholder="For example: PC, Android" {...stop} />
          <label htmlFor="sp-stage">Stage</label>
          <select id="sp-stage" name="stage" defaultValue="">
            <option value="">Choose one</option>
            {stages.map(s => <option key={s}>{s}</option>)}
          </select>
          <label htmlFor="sp-link">Public project page</label>
          <input id="sp-link" name="link" type="url" maxLength={200} placeholder="https://" ref={linkField}
            aria-invalid={problem === 'link' || undefined} aria-describedby={problem === 'link' ? 'sp-link-error' : undefined}
            onInput={() => setProblem(p => p === 'link' ? '' : p)} {...stop} />
          {problem === 'link' && <p id="sp-link-error" className="sp-error">Use the full address of a public page, such as https://example.com/your-game, or leave it empty.</p>}
          <label htmlFor="sp-goal">One thing you want to learn from testers</label>
          <input id="sp-goal" name="goal" maxLength={200} {...stop} />
          <p className="sp-small">Please don’t send game files, private build links or passwords. If we go ahead, we’ll arrange a safe way to share your build.</p>
        </fieldset>}

        <fieldset>
          <legend>{choose.title}</legend>
          <p className="sp-small">{choose.intro} Optional.</p>
          <div className="sp-chips sp-roles">{paths.map(p =>
            <label key={p.id}><input type="checkbox" checked={form.ids.includes(p.id)}
              onChange={() => form.toggle(p.id)} /> <span><strong>{p.task}</strong> <small>{p.title} — {p.about}</small></span></label>
          )}</div>
          <input type="hidden" name="roles" value={roles} />
        </fieldset>
        <label htmlFor="sp-note">Anything else? (optional)</label>
        <textarea id="sp-note" name="note" rows={3} maxLength={1000} placeholder="No files, passwords or private links, please." {...stop} />
        <label className="sp-option"><input type="checkbox" name="adult" value="Yes" ref={ageBox} required
          aria-invalid={problem === 'age' || undefined} aria-describedby={problem === 'age' ? 'sp-age-error' : undefined}
          onChange={() => setProblem('')} /> I’m 18 or older</label>
        {problem === 'age' && <p id="sp-age-error" className="sp-error">You need to be 18 or older to join the Lab.</p>}
        <p className="sp-small">Only the COZMC team reads applications, to review them and contact you. We keep yours until you ask us to delete it: open a ticket in our Discord. Applying doesn’t guarantee acceptance or a testing assignment.</p>
        <div className="sp-actions">
          <button type="submit" className="sp-primary" disabled={state === 'sending'}>
            {state === 'sending' ? 'Sending…' : label}</button>
        </div>
        <p role="status" aria-live="polite" className="sp-error">
          {state === 'error' && <>That didn’t send, and your answers are still here. Try again, or <a href={discord} target="_blank" rel="noopener noreferrer">apply in Discord</a> instead.</>}</p>
      </form>}
    </div>
  </section>
}
