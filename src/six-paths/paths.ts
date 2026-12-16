import wanderer from './metadata/001.json'
import observer from './metadata/002.json'
import builder from './metadata/003.json'
import keeper from './metadata/004.json'
import lightbearer from './metadata/005.json'
import ascendant from './metadata/006.json'

export const labHref = '#/arcade/playtest-lab'
export const galleryHref = '#/community/gallery/six-paths'
export const status = 'Gathering interest'
export const invitation = 'Six Guardians. Six ways to help a game grow.'
export const stage = 'Anyone can volunteer for free. No wallet, tokens or NFT required. We’re only gathering interest in Discord. Bookings and game submissions are closed.'
export const notice = 'Holder perks and cosmetics are proposals. No place, vote or benefit is guaranteed.'

/** The artworks' own metadata, unchanged: the names in it (The Wanderer and so on) are the artworks' original names. */
const originals = { wanderer, observer, builder, keeper, lightbearer, ascendant }
type Original = keyof typeof originals
/** The Guardians' names on the site, which are also their slugs in links (#/arcade/playtest-lab/skywatcher). */
export const slugs = ['starrunner', 'skywatcher', 'starsmith', 'nebula-warden', 'beaconcaller', 'glitchbreaker'] as const
export type PathId = typeof slugs[number]
export const devices = ['PC', 'Mac', 'Android', 'iPhone', 'iPad', 'Xbox', 'PlayStation', 'Switch', 'Other'] as const
export type Device = typeof devices[number] | ''
type Details = {
  id: PathId
  title: string
  color: string
  alt: string
  task: string
  activity: string
  perk: string
  cosmetic: string
  phrase: string
}

function path(original: Original, d: Details) {
  const { image, description, properties } = originals[original]
  const number = image.split('-')[1]
  const was = properties.Guardian.replace(/^The /, '')
  const id = d.id
  return {
    ...d, id, number, name: 'The ' + d.title, artworkName: properties.Guardian,
    story: description.replace(new RegExp('\\b' + was + '\\b', 'g'), d.title),
    principle: properties.Path, motif: properties.Motif, accent: properties.Accent,
    src: '/gallery/six-paths/' + image.replace(/\.png$/, '.webp'),
    thumb: '/gallery/six-paths/' + original + '-small.webp',
    lab: labHref + '/' + id, art: galleryHref + '/' + id,
    proposed: true as const,
  }
}
export type Guardian = ReturnType<typeof path>
export const paths: readonly Guardian[] = [
  path('wanderer', {
    id: 'starrunner', title: 'Starrunner',
    color: '#ffd478', task: 'Try the first five minutes',
    alt: 'A hooded Guardian follows a gold star above a winding mountain trail.',
    activity: 'Play for five minutes without hints. Tell the developer when the goal clicked or where you lost the trail.',
    perk: 'You could enter a 24-hour draw for one of two early places in a ten-player test. At least eight places stay public, and any early place left unused goes back to everyone.',
    cosmetic: 'A gold guiding star on your player card.',
    phrase: 'try the first five minutes as a Starrunner',
  }),
  path('observer', {
    id: 'skywatcher', title: 'Skywatcher',
    color: '#75e6ff', task: 'Notice a moment of hesitation',
    alt: 'A silver-armored Guardian watches a drop fall toward ripples on a blue lake.',
    activity: 'With permission, watch a player. Note one pause and ask what they expected to happen next. No recording needed.',
    perk: 'You could pick one of two developer-approved closing questions and receive a short anonymous summary of the answers.',
    cosmetic: 'Cyan ripples around your profile portrait.',
    phrase: 'watch a session with permission as a Skywatcher',
  }),
  path('builder', {
    id: 'starsmith', title: 'Starsmith',
    color: '#ffa376', task: 'Ask a question about your game',
    alt: 'A Guardian lays a glowing fireclay brick beneath a half-built arch.',
    activity: 'Tell us one thing you want to learn about your game. In a future session, bring a playable build for review and show what changed. Please keep files out of Discord replies.',
    perk: 'You could request a 15-minute test-plan review with the host for yourself or a developer you choose. Game selection stays independent.',
    cosmetic: 'An ember brick border on your player card.',
    phrase: 'discuss a question about my game as a Starsmith',
  }),
  path('keeper', {
    id: 'nebula-warden', title: 'Nebula Warden',
    color: '#acf78b', task: 'Welcome a first-time tester',
    alt: 'A leafy Guardian turns a small seedling on one shoulder toward the forest light.',
    activity: 'Help someone get set up, then let them play without hints. Ask what would have made joining easier.',
    perk: 'You could request a hosted ten-minute practice with a newcomer using a sample report. You would each apply separately for a playtest seat.',
    cosmetic: 'A green seedling around your profile portrait.',
    phrase: 'welcome a first-time tester as a Nebula Warden',
  }),
  path('lightbearer', {
    id: 'beaconcaller', title: 'Beaconcaller',
    color: '#fff2ed', task: 'Introduce an indie developer',
    alt: 'A white-cloaked Guardian holds a glowing lotus above an open palm.',
    activity: 'Ask a developer if they want an introduction. Find out who their game is for and what they want to learn.',
    perk: 'You could nominate a willing developer for a three-question Discord spotlight. The team reviews it and the developer approves the post. It carries no test slot.',
    cosmetic: 'A luminous white lotus on your nameplate.',
    phrase: 'introduce a willing developer as a Beaconcaller',
  }),
  path('ascendant', {
    id: 'glitchbreaker', title: 'Glitchbreaker',
    color: '#d6a6ff', task: 'Reproduce a bug and retest it',
    alt: 'A violet-armored Guardian stands among floating peaks under an eclipsed moon.',
    activity: 'Find the shortest steps that trigger a problem. Repeat those steps on the same device after the fix.',
    perk: 'You could choose an approved fix or design change for a host-led demonstration. See the same steps before and after the change, with no extra seat required.',
    cosmetic: 'A violet eclipse behind your player name.',
    phrase: 'retest bug fixes as a Glitchbreaker',
  }),
]

export function findPath(slug: string) {
  return paths.find(p => p.id === slug)
}

export function message(ids: readonly PathId[], device: Device = '') {
  const phrases = paths.filter(p => ids.includes(p.id)).map(p => p.phrase)
  if (!phrases.length) return ''
  const articles: Record<string,string> = { PC: 'a ', Mac: 'a ', iPhone: 'an ', iPad: 'an ' }
  const platform = !device ? '' : device === 'Other' ? ' I play on another device.' :
    ' I play on ' + (articles[device] || '') + device + '.'
  const list = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' })
  return 'I’m interested in the COZMC Playtest Lab. I’d like to ' + list.format(phrases) + '.' + platform
}

export function parseSixPaths(hash: string) {
  const url = hash.split('?')[0].replace(/\/+$/, '')
  for (const base of [labHref, galleryHref]) {
    if (url !== base && !url.startsWith(base + '/')) continue
    const slug = url.slice(base.length + 1)
    const guardian = findPath(slug)
    return { lab: base === labHref, guardian, missing: Boolean(slug && !guardian) }
  }
  return null
}
