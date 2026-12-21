/* What #/cozmling (and every page under it) shows while Cozmlings are hidden (COZMLINGS_HIDDEN, src/cozmling/flags.ts):
   a short note and the way on. Nothing anyone saved is touched: browser saves and wallet accounts stay as they are. */
import { Icon } from './Pixel'

export function CozmlingsResting() {
  return (
    <section className="resting" aria-labelledby="resting-title">
      <h1 id="resting-title">Cozmlings are resting</h1>
      <p><b>Live Starprint minting is in the works and coming shortly.</b> Until then, Starprints are minted only in testing, on Algorand TestNet.</p>
      <p>If you adopted a Cozmling, it’s safe: nothing saved in this browser or in your wallet account has been removed.</p>
      <div className="row">
        <a className="btn btn--phos" href="#/starprints"><Icon name="starprint" size={11} /> Make a Starprint</a>
        <a className="btn btn--ghost" href="#/arcade"><Icon name="play" size={10} /> Play the arcade</a>
        <a className="btn btn--ghost" href="#/home">Go to Home</a>
      </div>
    </section>
  )
}
