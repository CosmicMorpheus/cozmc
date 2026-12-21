import { adriftToday, readStats } from './storage'
import { durationText } from './engine'
import { Icon } from '../components/Pixel'

/* Adrift's cabinet on the Arcade floor: the cover art, today's Daily Rescue in this browser and the Rescue Run best. */
export function AdriftCabinet() {
  const today = adriftToday(), best = readStats().best
  const status = today === 'won' ? 'Rescued today ✓' : today === 'lost' ? 'Signal lost today' : today === 'playing' ? 'Mission in progress' : 'Today’s rescue is waiting'
  return (
    <article className="cab cab--adrift">
      {/* a mouse shortcut to the rescue: keyboards and screen readers use the buttons below, so the picture
          (whose words COZMC, ADRIFT, TETHER CONNECTED are art, not a label) isn't a second stop */}
      <a className="cab__screen ad-thumb crt" href="#/arcade/adrift" tabIndex={-1} aria-hidden="true">
        <img src="/assets/adrift/cover.webp" alt="" width={1280} height={960} loading="lazy" decoding="async" />
        <span className="cab__attract" aria-hidden="true">Press start</span>
      </a>
      <div className="cab__body">
        <h2>Adrift <span className="ad-new">New Rescue Run</span></h2>
        <p>One word. One astronaut. One shot. A word rescue: today’s shared word with {durationText()} and six misses, or a Rescue Run of five explorers against the clock.</p>
        <dl className="cab__stats">
          <div><dt>Today</dt><dd>{status}</dd></div>
          {best > 0 && <div><dt>Run best</dt><dd>{best.toLocaleString('en-US')}</dd></div>}
          <div><dt>Wallet</dt><dd>Not needed</dd></div>
        </dl>
        <div className="row">
          <a className="btn btn--phos" href="#/arcade/adrift"><Icon name="play" size={10} /> {today === 'none' || today === 'playing' ? 'Play today’s rescue' : 'See today’s result'}</a>
          <a className="btn btn--ghost" href="#/arcade/adrift/run">Rescue Run</a>
        </div>
      </div>
    </article>
  )
}
