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
  perk: string
  cosmetic: string
  phrase: string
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
  disclaimer: string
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
    perk: 'An early draw for two spots in a ten-player test. The other eight stay open to everyone.',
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
        'Recognition for meaningful contributions to the gaming community.',
        'Potential rewards for completing eligible playtests.',
      ],
      noExperience: 'You don’t need to be a professional game tester. Your perspective as a gamer is valuable.',
      closing: 'Play with purpose. Share your experience. Help others build something greater.',
      disclaimer: 'Playtest availability, rewards, member benefits, and cosmetics are subject to development and eligibility. Participation is not guaranteed.',
    },
  }),
  path('observer', {
    id: 'skywatcher', title: 'Skywatcher',
    color: '#75e6ff', task: 'Evaluate gameplay and player experience',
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
        'Recognition for valuable insights and contributions.',
        'Potential rewards for completing eligible playtests.',
      ],
      noExperience: 'Curiosity, patience, and attention to detail are all you need to get started.',
      closing: 'Observe with intention. Understand before judging. Help create better experiences.',
      disclaimer: 'Playtest opportunities, member benefits, rewards, and cosmetics are subject to development and eligibility. Participation is not guaranteed.',
    },
  }),
  path('builder', {
    id: 'starsmith', title: 'Starsmith',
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
      // The owner's text was cut off after "Joining is": finish it once they send the rest.
      disclaimer: 'Playtesting services, promotional opportunities, member benefits, and cosmetics are subject to development, availability, and eligibility.',
    },
  }),
  path('keeper', {
    id: 'nebula-warden', title: 'Nebula Warden',
    color: '#acf78b', task: 'Support and mentor fellow playtesters',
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
        'Recognition for supporting community growth.',
        'Potential advancement into community leadership roles.',
        'Potential rewards for eligible community contributions.',
      ],
      noExperienceTitle: 'Everyone Has Something to Teach',
      noExperience: 'You don’t need to be an expert to make a difference. Sometimes, the most valuable contribution is helping someone else take their first step.',
      closing: 'Plant the seed. Nurture potential. Grow together.',
      disclaimer: 'Member benefits, leadership opportunities, rewards, and cosmetics are subject to development and eligibility.',
    },
  }),
  path('lightbearer', {
    id: 'beaconcaller', title: 'Beaconcaller',
    color: '#fff2ed', task: 'Discover and connect with indie developers',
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
        'Recognition for meaningful introductions and partnerships.',
        'Potential rewards for eligible contributions.',
      ],
      noExperienceTitle: 'Be the Connection That Makes a Difference',
      noExperience: 'You don’t need a large following or industry experience. Sometimes, a single introduction can change the direction of someone’s journey.',
      closing: 'Discover potential. Create opportunities. Encourage others to shine.',
      disclaimer: 'Member benefits, promotional opportunities, rewards, and cosmetics are subject to development and eligibility.',
    },
  }),
  path('ascendant', {
    id: 'glitchbreaker', title: 'Glitchbreaker',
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
        'Recognition for verified discoveries and meaningful contributions.',
        'Potential rewards for completing eligible testing assignments.',
      ],
      noExperienceTitle: 'Turn Your Curiosity Into a Skill',
      noExperience: 'No programming or professional testing experience is required to get started. Attention to detail, patience, and a willingness to learn are your greatest tools.',
      closing: 'Challenge the expected. Discover the unexpected. Master your craft.',
      disclaimer: 'Testing opportunities, member benefits, rewards, and cosmetics are subject to development, availability, and eligibility.',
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
