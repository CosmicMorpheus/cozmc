import wanderer from './metadata/001.json'
import observer from './metadata/002.json'
import builder from './metadata/003.json'
import keeper from './metadata/004.json'
import lightbearer from './metadata/005.json'
import ascendant from './metadata/006.json'

export const labHref = '#/arcade/playtest-lab'
export const galleryHref = '#/community/gallery/six-paths'
export const status = 'Applications open'
export const invitation = 'Six Guardians. Six ways to help a game grow.'
/** The application form's path list. */
export const choose = {
  title: 'Choose Your Path',
  intro: 'Whether you’re a gamer, game developer, or community builder, there’s a place for you in the COZMC Playtest Lab. Select all the paths that interest you.',
}
export const stage = 'Free to join. No wallet or crypto needed to apply.'
export const notice = 'Member perks and cosmetics are plans, not promises. Applying doesn’t guarantee a spot.'
/** What an accepted member gets. Copy only: nothing on the site mints, checks a wallet or opens a channel. */
export const reward = 'Get accepted and you get a free Guardian NFT. It unlocks the Lab’s private Discord channels, and we’ll help you set up a wallet for it.'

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
  /** One line under the task in the application form's path list. */
  about: string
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
    color: '#ffd478', task: 'Play games before they officially launch',
    about: 'Discover upcoming games and provide feedback on gameplay, enjoyment, difficulty, and replayability.',
    alt: 'A hooded Guardian follows a gold star above a winding mountain trail.',
    activity: 'Jump into a new game with no hints. Tell the dev when it clicked, or where you got lost.',
    perk: 'An early draw for two spots in a ten-player test. The other eight stay open to everyone.',
    cosmetic: 'A gold guiding star on your player card.',
    phrase: 'trying new games',
  }),
  path('observer', {
    id: 'skywatcher', title: 'Skywatcher',
    color: '#75e6ff', task: 'Evaluate gameplay and player experience',
    about: 'Help developers understand first impressions, tutorials, controls, accessibility, and overall player experience.',
    alt: 'A silver-armored Guardian watches a drop fall toward ripples on a blue lake.',
    activity: 'Watch someone play (ask first). Spot where they get stuck, then ask what they expected.',
    perk: 'Pick a question for players at the end of a test, and see a short summary of the answers.',
    cosmetic: 'Cyan ripples around your profile portrait.',
    phrase: 'watching people play',
  }),
  path('builder', {
    id: 'starsmith', title: 'Starsmith',
    color: '#ffa376', task: 'Get your game playtested',
    about: 'Connect with a community of gamers to uncover bugs, gather constructive feedback, and improve your game before launch.',
    alt: 'A Guardian lays a glowing fireclay brick beneath a half-built arch.',
    activity: 'Making a game? Tell us what you want to find out, and we’ll set up a test. Don’t post game files in chat.',
    perk: 'A 15-minute chat with the host to plan your test.',
    cosmetic: 'An ember brick border on your player card.',
    phrase: 'getting feedback on my own game',
  }),
  path('keeper', {
    id: 'nebula-warden', title: 'Nebula Warden',
    color: '#acf78b', task: 'Support and mentor fellow playtesters',
    about: 'Help new testers develop their skills, provide meaningful feedback, and participate in testing events.',
    alt: 'A leafy Guardian turns a small seedling on one shoulder toward the forest light.',
    activity: 'Help a new tester get set up, then let them play. Ask what would have made it easier.',
    perk: 'A short practice run with a newcomer before a real test.',
    cosmetic: 'A green seedling around your profile portrait.',
    phrase: 'helping new testers',
  }),
  path('lightbearer', {
    id: 'beaconcaller', title: 'Beaconcaller',
    color: '#fff2ed', task: 'Discover and connect with indie developers',
    about: 'Build relationships with game developers and introduce new games to the COZMC community.',
    alt: 'A white-cloaked Guardian holds a glowing lotus above an open palm.',
    activity: 'Know an indie dev? Ask if they’d like testers, then introduce them to us.',
    perk: 'Put forward a dev for a spotlight post in our Discord.',
    cosmetic: 'A luminous white lotus on your nameplate.',
    phrase: 'bringing in indie devs',
  }),
  path('ascendant', {
    id: 'glitchbreaker', title: 'Glitchbreaker',
    color: '#d6a6ff', task: 'Find bugs and technical issues',
    about: 'Identify glitches, performance issues, exploits, and unexpected behavior through structured game testing.',
    alt: 'A violet-armored Guardian stands among floating peaks under an eclipsed moon.',
    activity: 'Find the steps that make a bug happen. Once it’s fixed, try the same steps again.',
    perk: 'Pick a fix and watch the host show it before and after.',
    cosmetic: 'A violet eclipse behind your player name.',
    phrase: 'hunting bugs',
  }),
]

export function findPath(slug: string) {
  return paths.find(p => p.id === slug)
}

export function message(ids: readonly PathId[], device: Device = '') {
  const phrases = paths.filter(p => ids.includes(p.id)).map(p => p.phrase)
  if (!phrases.length) return ''
  const platform = !device ? '' : device === 'Other' ? ' I play on another device.' : ' I play on ' + device + '.'
  const list = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' })
  return 'Hey! I’d like to join the COZMC Playtest Lab. I’m up for ' + list.format(phrases) + '.' + platform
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
