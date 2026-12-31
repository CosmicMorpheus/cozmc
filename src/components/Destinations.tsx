/* Home's five ways in: one card per kind of thing to do at COZMC, each in its section's colour, each saying plainly whether a
   wallet is needed. Replaces Home's three numbered paths (Join, Explore, Discover), whose places are all here. */
import { GAMES } from '../arcade/games'
import { Icon, type ICONS } from './Pixel'
import { socialLinks } from './Community'

type Way = { verb: string; title: string; text: string; href: string; go: string; icon: keyof typeof ICONS; tone: string; wallet: string; external?: boolean }

export function Destinations() {
  const discord = socialLinks()[0]
  const WAYS: Way[] = [
    { verb: 'Play', title: 'The Arcade', text: `${GAMES.length} games plus Adrift, the word rescue, with a fresh Daily every day.`, href: '#/arcade', go: 'Pick a game', icon: 'arcade', tone: 'phos', wallet: 'Free · wallet only to post a score' },
    { verb: 'Build', title: 'Playtest Lab', text: 'Try indie games before they launch, or bring your own game for honest feedback.', href: '#/arcade/playtest-lab', go: 'Apply to the Lab', icon: 'lab', tone: 'cyan', wallet: 'Free to apply · no wallet' },
    { verb: 'Create', title: 'Holo Studio', text: 'Give the gallery’s artworks your own foil, sparkle and glow.', href: '#/holo-studio', go: 'Enter the Studio', icon: 'holo', tone: 'foil', wallet: 'Free · no wallet' },
    { verb: 'Discover', title: 'Gallery & Starprints', text: 'Collections by BEX and COZMC, and the sky of any moment you choose.', href: '#/community/gallery', go: 'Visit the Gallery', icon: 'gallery', tone: 'violet', wallet: 'Free to explore · a wallet keeps a Starprint' },
    { verb: 'Connect', title: 'The community', text: 'Meet the people building COZMC on Discord and help decide what comes next.', href: discord?.url ?? '#/community/holders', go: discord ? 'Join the Discord' : 'Meet the community', icon: 'holders', tone: 'gold', wallet: 'Everyone welcome', external: Boolean(discord) },
  ]
  return (
    <section className="ways" aria-labelledby="ways-h">
      <h2 id="ways-h" className="ways__h">What you can do here</h2>
      <ul className="ways__list">
        {WAYS.map(w => (
          <li key={w.verb}>
            <a className={`way way--${w.tone}`} href={w.href} target={w.external ? '_blank' : undefined} rel={w.external ? 'noopener' : undefined}>
              <span className="way__verb"><Icon name={w.icon} size={12} /> {w.verb}</span>
              <span className="way__title">{w.title}</span>
              <span className="way__text">{w.text}</span>
              <span className="way__wallet">{w.wallet}</span>
              <span className="way__go">{w.go} <span aria-hidden="true">{w.external ? '↗' : '→'}</span>{w.external && <span className="sr-only"> (opens in a new tab)</span>}</span>
            </a>
          </li>
        ))}
      </ul>
      {/* the Starprints half of Discover gets its own way in, so neither hides behind the other */}
      <p className="ways__also"><Icon name="starprint" size={11} /> <a className="link" href="#/starprints">Make your Starprint</a>: a birth chart of any moment, cast from the real sky.</p>
    </section>
  )
}
