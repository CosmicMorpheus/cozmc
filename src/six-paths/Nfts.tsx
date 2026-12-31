import { paths } from './paths'
import { theme } from './Guardian'
import { assetLink, COPIES, guardianAssets } from './release'

/** Lounge access, in one line: what a Guardian opens, and what it never opens. */
export const loungeLine = 'Holding one opens the Guardian Lounge on our Discord. It never opens the Lab’s private channels or gets you a test seat: those come with the Lab Member role, which the team gives by hand.'

/** The Guardian NFTs, once released: the six asset numbers, how to reach the Guardian Lounge, and its limits.
    preview (local review only) shows the section before anything is minted, without numbers. */
export function GuardianNfts({ discord, preview = false }: { discord: string, preview?: boolean }) {
  return <section className="sp-notes sp-nfts" aria-labelledby="sp-nfts">
    <h2 id="sp-nfts" tabIndex={-1}>Guardian NFTs</h2>
    {preview && <p role="note"><strong>Local preview.</strong> Nothing is minted yet: the numbers appear once the six assets exist.</p>}
    <p>Each Guardian is an Algorand asset with {COPIES} copies. {loungeLine}</p>
    <p>The COZMC team sends Guardians by hand, free, to accepted Lab members. They aren’t sold on this site.</p>
    <ul className="sp-nft-list">{paths.map(p => {
      const id = guardianAssets[p.id]
      return <li key={p.id} style={theme(p)}>
        <img src={p.thumb} width="48" height="48" loading="lazy" alt="" />
        <span><strong>{p.name}</strong>
          {id != null
            ? <a href={assetLink(id)} target="_blank" rel="noopener noreferrer">Asset {id} ↗</a>
            : <span>Not minted yet</span>}</span>
      </li>
    })}</ul>
    <h3>Getting into the Guardian Lounge</h3>
    <ol>
      <li>Add the Guardian to your Algorand wallet first, by its asset number (in Pera: Add asset, then search for the number). Your wallet sets aside 0.1 ALGO while you hold it.</li>
      <li>Give the COZMC team your wallet address in <a href={discord} target="_blank" rel="noopener noreferrer">our Discord ↗</a>. They send your Guardian.</li>
      <li>In the Discord, verify your wallet with NFT Pal. Your Guardian’s role opens the Guardian Lounge.</li>
    </ol>
    <h3>Good to know</h3>
    <ul>
      <li>Roles follow the NFT. If you sell or send your last copy, the Lounge goes with it: NFT Pal updates your roles the next time you post in the server. Run /my_assets there to see yours.</li>
      <li>A wallet can be verified by one Discord account only.</li>
      <li>Only the six asset numbers above are COZMC Guardians. Check the number before you accept one. COZMC will never ask for your recovery phrase, or for a payment for a Guardian.</li>
    </ul>
  </section>
}
