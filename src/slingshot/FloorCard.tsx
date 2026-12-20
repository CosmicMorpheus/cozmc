import { useEffect, useRef, useState } from 'react'
import { readHouse, type House } from './core'
import { NET, SLINGSHOT_LIVE, SLINGSHOT_TESTNET, algod } from './config'
import { createScene } from './scene'
import { compact, toWhole } from '../lib/format'
import { Icon } from '../components/Pixel'
import './slingshot.css'

/* Slingshot's cabinet on the Arcade floor: a still of the hole and the house's live numbers.
   Nothing is shown until the house contract is open (SLINGSHOT_APP_ID in src/config.ts). */
export function SlingshotCabinet() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [house, setHouse] = useState<House | null>(null)
  useEffect(() => {
    if (!SLINGSHOT_LIVE) return
    const scene = createScene(canvas.current!, { cover: true })
    readHouse(algod, NET).then(h => { setHouse(h); scene.setTiers(h.tiers.map(t => t.multiplier)) }, () => {})
    return () => scene.destroy()
  }, [])
  if (!SLINGSHOT_LIVE) return null
  return (
    <article className="cab cab--sling">
      <a className="cab__screen crt" href="#/arcade/slingshot" aria-label="Play Slingshot">
        <canvas ref={canvas} className="sling-thumb" aria-hidden="true" />
        <span className="cab__attract" aria-hidden="true">Launch</span>
      </a>
      <div className="cab__body">
        <h2>Slingshot <span className="ad-new">{SLINGSHOT_TESTNET ? 'TestNet' : 'New'}</span></h2>
        <p>Stake COZMC on how close you dare skim a black hole. Algorand’s randomness beacon decides: whip round it, or get swallowed.</p>
        <dl className="cab__stats">
          <div><dt>House</dt><dd>{house ? <><b>{compact(toWhole(house.free))}</b> {SLINGSHOT_TESTNET ? 'test COZMC' : 'COZMC'} to win from</> : 'Reading the house…'}</dd></div>
          <div><dt>Rings</dt><dd>{house ? <b>{house.tiers.map(t => `${t.multiplier}×`).join('  ')}</b> : '…'}</dd></div>
        </dl>
        <div className="row">
          <a className="btn btn--phos" href="#/arcade/slingshot"><Icon name="play" size={10} /> Launch</a>
          <span className="small muted">1 free launch a day</span>
        </div>
      </div>
    </article>
  )
}
