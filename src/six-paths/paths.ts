import wanderer from './metadata/001.json'
import observer from './metadata/002.json'
import builder from './metadata/003.json'
import keeper from './metadata/004.json'
import lightbearer from './metadata/005.json'
import ascendant from './metadata/006.json'

export const labHref = '#/arcade/playtest-lab'
export const galleryHref = '#/community/gallery/six-paths'
export const status = 'Recruiting founding members'
export const invitation = 'Play new games. Help build better ones.'
/** The application form's path list. */
export const choose = {
  title: 'Choose Your Path',
  intro: 'Whether you’re a gamer, game developer, or community builder, there’s a place for you in the COZMC Playtest Lab. Select all the paths that interest you.',
}
/** The Lab's opening (North Star's review, 16 Dec 2026). */
export const pitch = {
  gamers: 'Discover indie games in development and share what you enjoy, what feels confusing and what needs improvement.',
  devs: 'Connect with players who can help uncover bugs, evaluate player experience and improve your game.',
}
export const stage = 'Free to apply. No wallet or crypto required. We’re building our founding playtest community.'
export const notice = 'Playtests, recognition, member benefits and cosmetics depend on availability and program development. Applying does not guarantee acceptance or a testing assignment.'
/** Interim wording (North Star review, 18 Dec 2026) until the eligibility rules for private sessions are settled. It adds no gate: the age box was already on the form. */
export const eligibility = 'You can express interest without a wallet. Applicants must be 18 or older. We’ll share the eligibility rules before the first private session. The host confirms each seat.'
/** Guardian NFTs are planned, not live: say so wherever they come up. Nothing on the site mints, checks a wallet or opens a channel. */
export const nftShort = 'If you’re accepted, the COZMC team gives you a Discord role for the Lab’s private channels. Guardian NFTs are planned for later as a free way to recognize accepted members. They aren’t live yet, and you don’t need a wallet or NFT to apply.'
export const nftFull = 'If you’re accepted, the COZMC team gives you a Discord role by hand that opens the Lab’s private channels. Guardian NFTs are a planned, later way to recognize accepted members and connect them with their chosen paths. We intend to offer them free to eligible members when the system is ready. NFT issuance and wallet verification are not live yet. You do not need a wallet or NFT to apply.'
/** The same two, once all six Guardians are minted (released in release.ts). */
export const nftShortReleased = 'If you’re accepted, the COZMC team gives you a Discord role for the Lab’s private channels. Guardian NFTs are separate: holding one opens the Guardian Lounge. You don’t need a wallet or NFT to apply.'
export const nftFullReleased = 'If you’re accepted, the COZMC team gives you a Discord role by hand that opens the Lab’s private channels. Guardian NFTs are separate: the team sends them free to accepted members, and holding one opens the Guardian Lounge on our Discord, never the Lab’s private channels or a test seat. You do not need a wallet or NFT to apply.'
/** What someone applying is here for. The Lab's two buttons and each Guardian's Apply button tick one. */
export const wants = [
  { id: 'test', label: 'Test games' },
  { id: 'game', label: 'Get my game tested' },
  { id: 'community', label: 'Support the community' },
  { id: 'unsure', label: 'Not sure yet' },
] as const
export type Want = typeof wants[number]['id']
export const stages = ['Prototype', 'Alpha', 'Beta', 'Released', 'Other'] as const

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
  perk: string
  cosmetic: string
  phrase: string
  /** What applying through this Guardian means. */
  want: Want
  /** The owner's full write-up for the Guardian's panel. */
  brief: Brief
}
type Brief = {
  intro: string
  /** One paragraph, or several. */
  mission: string | string[]
  contribute: string[]
  /** Heading for the benefits list; "Member Benefits (Planned)" if not given. */
  benefitsTitle?: string
  benefits: string[]
  /** Heading for the line about experience; "No Experience Required" if not given. */
  noExperienceTitle?: string
  noExperience: string
  closing: string
  /** Added before the shared disclaimer (notice). */
  note?: string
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
    id: 'starrunner', title: 'Starrunner', want: 'test',
    color: '#ffd478', task: 'Play new games and share honest feedback',
    about: 'Discover upcoming games and provide feedback on gameplay, enjoyment, difficulty, and replayability.',
    alt: 'A hooded Guardian follows a gold star above a winding mountain trail.',
    perk: 'An early draw for two spots in a ten-player test, for Starrunners who are Lab Members. The other eight stay open to all Lab Members.',
    cosmetic: 'A gold Guiding Star on your COZMC player card, representing your role in helping creators find their direction.',
    phrase: 'trying new games',
    brief: {
      intro: 'Every great journey begins with a single step. The Starrunner ventures into unexplored worlds, helping creators discover what works, what inspires, and where their games can become something greater.',
      mission: 'Discover and play games in development. Share your honest experiences with developers, helping them create games that players genuinely enjoy.',
      contribute: [
        'Discover and play unreleased indie games.',
        'Provide feedback on gameplay, enjoyment, and replayability.',
        'Evaluate difficulty, controls, tutorials, and progression.',
        'Identify frustrating or confusing experiences.',
        'Share ideas that could improve the game.',
      ],
      benefits: [
        'Opportunities to participate in early-access playtests.',
        'Direct interaction with independent game developers.',
        'Opportunities to influence games before their official release.',
        'Recognition for thoughtful gameplay feedback.',
      ],
      noExperience: 'You don’t need to be a professional game tester. Your perspective as a gamer is valuable.',
      closing: 'Play with purpose. Share your experience. Help others build something greater.',
    },
  }),
  path('observer', {
    id: 'skywatcher', title: 'Skywatcher', want: 'test',
    color: '#75e6ff', task: 'Evaluate the player experience',
    about: 'Help developers understand first impressions, tutorials, controls, accessibility, and overall player experience.',
    alt: 'A silver-armored Guardian watches a drop fall toward ripples on a blue lake.',
    perk: 'Pick a question for players at the end of a test, and see a short summary of the answers.',
    cosmetic: 'Cyan ripples surrounding your COZMC profile portrait, symbolizing the lasting impact of awareness and understanding.',
    phrase: 'watching people play',
    brief: {
      intro: 'Every action creates a ripple. The Skywatcher observes with patience and curiosity, discovering the little details that shape a player’s experience.',
      mission: 'Help game developers understand their games through the eyes of their players. Look beyond the gameplay itself to discover what makes an experience intuitive, engaging, and memorable.',
      contribute: [
        'Evaluate menus, navigation, controls, and tutorials.',
        'Identify confusing mechanics and frustrating experiences.',
        'Assess accessibility and ease of use.',
        'Observe player behavior during playtests, with their permission.',
        'Identify what keeps players engaged and what causes them to lose interest.',
        'Provide constructive feedback and recommendations to developers.',
      ],
      benefits: [
        'Opportunities to participate in structured player experience testing.',
        'Collaboration with independent game developers.',
        'Develop skills in user experience research and game design.',
        'Recognition for actionable player-experience insights.',
      ],
      noExperience: 'Curiosity, patience, and attention to detail are all you need to get started.',
      closing: 'Observe with intention. Understand before judging. Help create better experiences.',
    },
  }),
  path('builder', {
    id: 'starsmith', title: 'Starsmith', want: 'game',
    color: '#ffa376', task: 'Get your game playtested',
    about: 'Connect with a community of gamers to uncover bugs, gather constructive feedback, and improve your game before launch.',
    alt: 'A Guardian lays a glowing fireclay brick beneath a half-built arch.',
    perk: 'A 15-minute chat with the host to plan your test.',
    cosmetic: 'An ember brick border surrounding your COZMC profile portrait, representing the discipline, patience, and dedication required to build something meaningful.',
    phrase: 'getting feedback on my own game',
    brief: {
      intro: 'Great worlds are not built overnight. The Starsmith understands that every improvement, every lesson, and every contribution lays the foundation for something greater.',
      mission: [
        'Bring your game to the COZMC Playtest Lab and connect with a community of gamers who want to help independent developers succeed.',
        'Whether you’re developing your first prototype or preparing for an official release, meaningful player feedback can help turn your vision into a better gaming experience.',
      ],
      contribute: [
        'Introduce your game to the COZMC community.',
        'Recruit playtesters at different stages of development.',
        'Identify bugs, glitches, and performance issues.',
        'Gather feedback on gameplay, enjoyment, and replayability.',
        'Evaluate game mechanics, accessibility, and player experience.',
        'Use player feedback to guide development decisions.',
        'Build relationships with gamers and fellow developers.',
      ],
      benefitsTitle: 'Developer Benefits (Planned)',
      benefits: [
        'Access to a community of dedicated playtesters.',
        'Coordinated playtesting sessions tailored to your game’s needs.',
        'Structured feedback and bug reports.',
        'Community exposure and promotional opportunities.',
        'Opportunities to build an early player base.',
        'Potential opportunities to showcase your game within the COZMC Arcade.',
      ],
      noExperienceTitle: 'Every Developer Starts Somewhere',
      noExperience: 'Whether you’re a solo developer, a small independent studio, or an aspiring game creator, there’s a place for you to connect, learn, and build.',
      closing: 'Create with purpose. Build with discipline. Grow through collaboration.',
      note: 'Joining is free. Any future developer services may have separate terms.',
    },
  }),
  path('keeper', {
    id: 'nebula-warden', title: 'Nebula Warden', want: 'community',
    color: '#acf78b', task: 'Mentor and support fellow testers',
    about: 'Help new testers develop their skills, provide meaningful feedback, and participate in testing events.',
    alt: 'A leafy Guardian turns a small seedling on one shoulder toward the forest light.',
    perk: 'A short practice run with a newcomer before a real test.',
    cosmetic: 'A green seedling surrounding your COZMC profile portrait, representing growth, mentorship, and the potential we nurture in others.',
    phrase: 'helping new testers',
    brief: {
      intro: 'Even the strongest forest begins with a single seed. The Nebula Warden nurtures the potential in others, understanding that when we help those around us grow, we grow together.',
      mission: 'Help build a welcoming, knowledgeable, and dependable gaming community where players and developers can learn, collaborate, and succeed together.',
      contribute: [
        'Welcome and guide new playtesters.',
        'Teach members how to provide constructive feedback.',
        'Help organize community playtesting sessions.',
        'Assist players with game setup and testing requirements.',
        'Encourage participation and collaboration between gamers and developers.',
        'Help establish a positive and respectful testing environment.',
        'Share knowledge and help others develop their skills.',
      ],
      benefits: [
        'Opportunities to develop leadership and mentoring skills.',
        'Opportunities to help coordinate community events.',
        'Collaboration with gamers and independent developers.',
        'Recognition for mentoring and dependable community support.',
        'Potential advancement into community leadership roles.',
      ],
      noExperienceTitle: 'Everyone Has Something to Teach',
      noExperience: 'You don’t need to be an expert to make a difference. Sometimes, the most valuable contribution is helping someone else take their first step.',
      closing: 'Plant the seed. Nurture potential. Grow together.',
    },
  }),
  path('lightbearer', {
    id: 'beaconcaller', title: 'Beaconcaller', want: 'community',
    color: '#fff2ed', task: 'Connect indie developers and gamers',
    about: 'Build relationships with game developers and introduce new games to the COZMC community.',
    alt: 'A white-cloaked Guardian holds a glowing lotus above an open palm.',
    perk: 'Put forward a dev for a spotlight post in our Discord.',
    cosmetic: 'A luminous white lotus on your COZMC nameplate, representing kindness, opportunity, and the light we share with others.',
    phrase: 'bringing in indie devs',
    brief: {
      intro: 'One light can illuminate the path for countless others. The Beaconcaller seeks out potential, creates connections, and helps others find opportunities to shine.',
      mission: 'Connect independent game developers, gamers, content creators, and gaming communities with the COZMC Playtest Lab. Help talented creators find the support, feedback, and exposure they need to succeed.',
      contribute: [
        'Discover independent games and emerging developers.',
        'Introduce developers to the COZMC Playtest Lab.',
        'Recruit gamers interested in playtesting new games.',
        'Connect with streamers, content creators, and gaming communities.',
        'Help promote indie games and community testing events.',
        'Identify opportunities for meaningful partnerships.',
        'Help talented creators gain recognition and reach new audiences.',
      ],
      benefits: [
        'Opportunities to build relationships within the gaming industry.',
        'Collaboration with independent developers and content creators.',
        'Opportunities to nominate developers for community spotlights.',
        'Develop networking, marketing, and community-building skills.',
        'Recognition for meaningful, permission-based introductions.',
      ],
      noExperienceTitle: 'Be the Connection That Makes a Difference',
      noExperience: 'You don’t need a large following or industry experience. Sometimes, a single introduction can change the direction of someone’s journey.',
      closing: 'Discover potential. Create opportunities. Encourage others to shine.',
    },
  }),
  path('ascendant', {
    id: 'glitchbreaker', title: 'Glitchbreaker', want: 'test',
    color: '#d6a6ff', task: 'Find bugs and technical issues',
    about: 'Identify glitches, performance issues, exploits, and unexpected behavior through structured game testing.',
    alt: 'A violet-armored Guardian stands among floating peaks under an eclipsed moon.',
    perk: 'Pick a fix and watch the host show it before and after.',
    cosmetic: 'A violet eclipse behind your COZMC player name, representing perseverance, self-mastery, and the pursuit of continuous improvement.',
    phrase: 'hunting bugs',
    brief: {
      intro: 'Every challenge presents an opportunity to improve. The Glitchbreaker approaches the unknown with patience, persistence, and curiosity, understanding that mastery is achieved through continuous learning.',
      mission: 'Help game developers identify technical issues, uncover unexpected behavior, and improve the quality, stability, and reliability of their games.',
      contribute: [
        'Discover and document bugs, glitches, and crashes.',
        'Identify performance and stability issues.',
        'Test game mechanics and unexpected player interactions.',
        'Evaluate compatibility across supported devices and hardware.',
        'Provide detailed bug reports, screenshots, and recordings.',
        'Reproduce reported issues to help developers identify their causes.',
        'Retest updates and verify whether reported issues have been resolved.',
      ],
      benefits: [
        'Opportunities to participate in technical game testing.',
        'Collaboration with independent game developers.',
        'Develop professional quality assurance and bug-reporting skills.',
        'Gain practical experience in the game development process.',
        'Recognition for reproducible issue reports and fix verification.',
      ],
      noExperienceTitle: 'Turn Your Curiosity Into a Skill',
      noExperience: 'No programming or professional testing experience is required to get started. Attention to detail, patience, and a willingness to learn are your greatest tools.',
      closing: 'Challenge the expected. Discover the unexpected. Master your craft.',
    },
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
