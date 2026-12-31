/* When a page fails to draw, the rest of the site keeps working: this takes the page's place with a way back.
   App.tsx wraps each page in one (a new page starts fresh) and boot.tsx wraps the whole site in another. */
import { Component, type ReactNode } from 'react'
import { isLoadFailure, reportCrash } from '../lib/crash'
import { fetchNewVersion } from '../lib/updated'
import { SOCIAL } from '../config'

interface Props { area: string; whole?: boolean; children: ReactNode }

export class Recovery extends Component<Props, { error: unknown }> {
  state: { error: unknown } = { error: null }
  static getDerivedStateFromError(error: unknown) { return { error: error ?? new Error('Unknown error') } }
  componentDidCatch(error: unknown) {
    reportCrash(this.props.area, error)
    if (isLoadFailure(error)) void fetchNewVersion()   // the site was updated while this page was open: it gets the new version by itself
  }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const download = isLoadFailure(error)
    return (
      <section className={`recovery${this.props.whole ? ' recovery--whole' : ''}`} role="alert" aria-labelledby="recovery-title">
        <h1 id="recovery-title">{download ? 'This page couldn’t be downloaded' : 'This page stopped working'}</h1>
        <p>{download
          ? 'Check your connection, then reload. If the site was just updated, reloading gets the new version.'
          : 'Something on this page went wrong. Reloading usually fixes it.'} Your saves in this browser and anything on Algorand aren’t affected.</p>
        <div className="row">
          <button type="button" className="btn btn--phos" onClick={() => location.reload()}>Reload the page</button>
          {/* App.tsx keys each page's Recovery to its address, so leaving the page starts it fresh: no reset here,
              which would only draw the broken page again (a failed download stays failed until a reload) */}
          {!this.props.whole && !this.props.area.startsWith('home/') && <a className="btn btn--ghost" href="#/home">Go to Home</a>}
        </div>
        {SOCIAL.discord && <p className="small muted">If it keeps happening, tell us in <a href={SOCIAL.discord} target="_blank" rel="noopener">Discord ↗</a> which page it was.</p>}
      </section>
    )
  }
}
