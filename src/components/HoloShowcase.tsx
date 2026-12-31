/* The Holo Studio's place on Home and on the Gallery's front page: three of the gallery's artworks as finished holo cards, a way
   into the free Studio, and the twelve signs of BEX's Zodiac artworks. The cards are still pictures of the Studio's own renderer
   (public/assets/holo-showcase, captured on cozmc.live on 31 Dec 2026 with the default look), so no card renderer runs on these
   pages: the Studio itself (src/holo/) loads only on #/holo-studio. Only the light across them moves, and not for anyone who asks
   for less motion. */
import { ZODIAC_PATHS } from '../cozmling/components/zodiacPaths'
import { galleryHref } from '../gallery/model'
import { Icon } from './Pixel'

/** The artwork the Studio opens with for each sign: BEX's Zodiac series (src/holo/artworks.json, tests/holo-showcase.test.ts). */
export const ZODIAC_SIGNS = [
  ['aries', 'Aries', 'The Pathfinder'], ['taurus', 'Taurus', 'The Keeper'], ['gemini', 'Gemini', 'The Messenger'],
  ['cancer', 'Cancer', 'The Nurturer'], ['leo', 'Leo', 'The Radiant Heart'], ['virgo', 'Virgo', 'The Inventor'],
  ['libra', 'Libra', 'The Harmonizer'], ['scorpio', 'Scorpio', 'The Seeker'], ['sagittarius', 'Sagittarius', 'The Wanderer'],
  ['capricorn', 'Capricorn', 'The Builder'], ['aquarius', 'Aquarius', 'The Visionary'], ['pisces', 'Pisces', 'The Dreamer'],
] as const
export const studioHref = (artworkId: string) => `#/holo-studio?artwork=${artworkId}`
const zodiacId = (sign: string) => `bex-v31-${sign}`

/** The three cards: one from each collection, BEX's in the middle. `art` names the collection and who made it, as the card does. */
const CARDS = [
  { id: 'cozmc-og', title: 'COZMC OG', art: 'COZMC Originals · Art by COZMC', src: 'cozmc-og', w: [240, 420], side: 'left' },
  { id: 'bex-v31-leo', title: 'The Radiant Heart', art: 'Zodiac Reapers · Art by BEX', src: 'leo', w: [320, 560], side: 'mid' },
  { id: 'nebula-warden', title: 'The Nebula Warden', art: 'The Six Paths · Art by COZMC', src: 'nebula-warden', w: [240, 420], side: 'right' },
] as const

/** Twelve signs, each opening its Zodiac Reaper in the Studio. A Starprint (a birth chart of a real moment) is something else,
    and the line under the signs says so. */
export function ZodiacPicker({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`zpick${compact ? ' zpick--compact' : ''}`}>
      <p className="zpick__title" id={compact ? 'zpick-g' : 'zpick-h'}>Find your sign</p>
      <p className="zpick__lead">Choose a Zodiac Reaper by BEX to try in the Holo Studio.</p>
      <ul className="zpick__signs" aria-labelledby={compact ? 'zpick-g' : 'zpick-h'}>
        {ZODIAC_SIGNS.map(([sign, name, title]) => (
          <li key={sign}>
            <a className="zpick__sign" href={studioHref(zodiacId(sign))} aria-label={`${name}: open ${title} by BEX in the Holo Studio`}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {ZODIAC_PATHS[sign].map(d => <path key={d} d={d} />)}
              </svg>
              <span>{name}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="zpick__note">
        <a className="link" href={galleryHref('zodiac-starprints')}>Read what BEX put into each one</a>.
        {' '}Looking for your own birth chart? That’s a <a className="link" href="#/starprints">Starprint</a>.
      </p>
    </div>
  )
}

/** The Holo Studio's showcase. `place` sets the heading level and which way on is offered second. */
export function HoloShowcase({ place = 'home' }: { place?: 'home' | 'gallery' }) {
  return (
    <section className={`holo-show holo-show--${place}`} aria-labelledby={`holo-show-${place}`}>
      <div className="holo-show__copy">
        <p className="holo-show__kicker"><Icon name="holo" size={12} /> COZMC Holo Studio</p>
        <h2 id={`holo-show-${place}`} className="holo-show__title">Art reimagined by you.</h2>
        <p className="holo-show__verbs" aria-label="Discover, personalize, create">Discover <span aria-hidden="true">·</span> Personalize <span aria-hidden="true">·</span> Create</p>
        <p className="holo-show__lead">Explore our collections. Experiment with holographic effects, illuminate hidden details and give each artwork your own personal touch.</p>
        <div className="row holo-show__actions">
          <a className="btn btn--phos" href="#/holo-studio">Enter the Holo Studio</a>
          {place === 'home' ? <a className="btn btn--ghost" href={galleryHref()}>Explore the Gallery</a>
            : <a className="btn btn--ghost" href={galleryHref('zodiac-starprints')}>See the Zodiac Reapers</a>}
        </div>
        <p className="holo-show__fine"><b>Free to explore. No wallet required.</b> Your looks stay in this browser. Trying a look doesn’t mint anything or make you the owner of the artwork.</p>
      </div>
      <div className="holo-show__stage">
        {CARDS.map(c => (
          <a key={c.id} className={`holo-show__card holo-show__card--${c.side}`} href={studioHref(c.id)} aria-label={`${c.title}, ${c.art}: open it in the Holo Studio`}>
            <img src={`/assets/holo-showcase/${c.src}-${c.w[1]}.webp`} srcSet={`/assets/holo-showcase/${c.src}-${c.w[0]}.webp ${c.w[0]}w, /assets/holo-showcase/${c.src}-${c.w[1]}.webp ${c.w[1]}w`}
              sizes={c.side === 'mid' ? '(max-width: 600px) 46vw, 280px' : '(max-width: 600px) 34vw, 210px'} width={c.w[1]} height={Math.round(c.w[1] * 1.4)} alt="" loading="lazy" decoding="async" />
            <span className="holo-show__shine" aria-hidden="true" />
          </a>
        ))}
        <p className="holo-show__credit">Artwork by BEX and COZMC</p>
      </div>
      <ZodiacPicker compact={place === 'gallery'} />
    </section>
  )
}
