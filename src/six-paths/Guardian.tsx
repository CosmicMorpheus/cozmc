import type { CSSProperties } from 'react'
import { labHref, paths, status, type Guardian } from './paths'

export const theme = (p: Guardian) => ({ '--sp-accent': p.color }) as CSSProperties

export function LabInvitation() {
  return <a className="sp-invite" href={labHref}>
    <img src={paths[0].thumb} width="72" height="72" alt="" />
    <span><strong>Playtest Lab · {status}</strong>
    <span>Help test indie games. Six ways to help, free to join.</span></span>
    <span aria-hidden="true">→</span>
  </a>
}

export function GuardianInfo({ guardian: p }: { guardian: Guardian }) {
  const b = p.brief
  return <div className="sp-info sp-brief" style={theme(p)}>
    <div className="sp-label">{p.number} / {p.principle} — {p.motif}</div>
    <p className="sp-story">{b.intro}</p>
    <h3>Your Mission</h3>
    {[b.mission].flat().map(x => <p key={x}>{x}</p>)}
    <h3>How You’ll Contribute</h3>
    <ul>{b.contribute.map(x => <li key={x}>{x}</li>)}</ul>
    <h3>{b.benefitsTitle ?? 'Member Benefits (Planned)'}</h3>
    <ul>{b.benefits.map(x => <li key={x}>{x}</li>)}</ul>
    <h3>Future Cosmetic</h3>
    <p>{p.cosmetic}</p>
    <h3>{b.noExperienceTitle ?? 'No Experience Required'}</h3>
    <p>{b.noExperience}</p>
    <p className="sp-closing">{b.closing}</p>
    <p className="sp-motto">Brick by brick, we build.</p>
    <p className="sp-small">{b.disclaimer}</p>
  </div>
}

/** In the Gallery's enlarged view: the Guardian in a line, and one way on to its page in the Lab. */
export function GalleryPathLink({ guardian: p }: { guardian: Guardian }) {
  return <div className="sp-bridge sp-info" style={theme(p)}>
    <div className="sp-label">{p.number} / {p.principle} — {p.motif}</div>
    <p className="sp-story">{p.brief.intro}</p>
    <a className="sp-primary" href={p.lab}>Join as a {p.title} <span aria-hidden="true">→</span></a>
    <p>Free to join. The full role and the application are in the Playtest Lab.</p>
  </div>
}
