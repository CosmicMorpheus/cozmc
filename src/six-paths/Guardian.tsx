import type { CSSProperties } from 'react'
import { labHref, notice, paths, stage, status, type Guardian } from './paths'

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
  return <div className="sp-info" style={theme(p)}>
    <div className="sp-label">{p.number} / {p.principle} · {p.motif}</div>
    <p className="sp-story">{p.story}</p>
    <dl>
      <dt>What you’d do</dt><dd>{p.activity}</dd>
      <dt>Member perk (planned)</dt><dd>{p.perk}</dd>
      <dt>Future cosmetic</dt><dd>{p.cosmetic}</dd>
    </dl>
  </div>
}

export function GalleryPathLink({ guardian: p }: { guardian: Guardian }) {
  return <div className="sp-bridge">
    <p><strong>Playtest Lab · {status}.</strong> {stage}</p>
    <p>{notice}</p>
    <a className="sp-primary" href={p.lab}>Explore this path <span aria-hidden="true">→</span></a>
  </div>
}
