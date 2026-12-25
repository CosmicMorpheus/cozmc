/* Finding a birthplace by name or postal code, searched in this browser: what a player types never leaves it.
   - GeoNames (CC BY 4.0, built by scripts/build-geonames-places.mjs into public/places/g1/): every postal code
     GeoNames has (about 1.5 million in around 100 countries) and every town of 500 people or more in every country.
     Only the small file a search needs is fetched (postal codes by their first 3 characters, towns by the first
     3 letters of a word of their name). Two letters search the site's own atlas of larger cities.
   - If those files can't be loaded, the site's own atlas (Natural Earth, about 7,300 cities) is searched instead.
   A found place carries its coordinates and IANA time zone, which is what the chart needs. */
import { zoneSupported } from '../cozmling/celestial/birthplace'
import { fold, loadPlaces, toBirthplace } from '../cozmling/celestial/places/places'
import type { Birthplace } from '../cozmling/celestial/types'

export interface FoundPlace { kind: 'town' | 'postal'; label: string; place: Birthplace }

export const PLACES_ROOT = '/places/g1'

interface Meta { source: string; version: number; countries: [code: string, name: string, people?: number][]; zones: string[]; postalKeys: string[]; townKeys: string[] }
type Loaded = Meta & { postal: Set<string>; towns: Set<string> }
type PostalRow = [code: string, place: string, region: string, country: number, lat: number, lon: number, zone: number]
type TownRow = [name: string, region: string, country: number, lat: number, lon: number, zone: number, population: number, id: number, ascii?: string, also?: string]

/** Other names people type for a country, by its ISO code. */
const ALIASES: Record<string, string> = {
  US: 'usa us america united states', GB: 'uk britain great britain england scotland wales northern ireland', RU: 'russian federation',
  NL: 'holland', KR: 'korea south korea', KP: 'north korea', CZ: 'czechia czech republic', AE: 'uae emirates', CD: 'drc congo kinshasa',
  CG: 'congo brazzaville', CI: 'ivory coast cote d ivoire', VN: 'vietnam', IR: 'iran persia', MM: 'burma myanmar', TR: 'turkiye turkey',
}
/** US state abbreviations, so "Austin, TX" finds Austin, Texas. */
const US_STATES: Record<string, string> = {
  Alabama: 'al', Alaska: 'ak', Arizona: 'az', Arkansas: 'ar', California: 'ca', Colorado: 'co', Connecticut: 'ct', Delaware: 'de',
  'Washington, D.C.': 'dc', 'District of Columbia': 'dc', Florida: 'fl', Georgia: 'ga', Hawaii: 'hi', Idaho: 'id', Illinois: 'il', Indiana: 'in', Iowa: 'ia',
  Kansas: 'ks', Kentucky: 'ky', Louisiana: 'la', Maine: 'me', Maryland: 'md', Massachusetts: 'ma', Michigan: 'mi', Minnesota: 'mn',
  Mississippi: 'ms', Missouri: 'mo', Montana: 'mt', Nebraska: 'ne', Nevada: 'nv', 'New Hampshire': 'nh', 'New Jersey': 'nj',
  'New Mexico': 'nm', 'New York': 'ny', 'North Carolina': 'nc', 'North Dakota': 'nd', Ohio: 'oh', Oklahoma: 'ok', Oregon: 'or',
  Pennsylvania: 'pa', 'Rhode Island': 'ri', 'South Carolina': 'sc', 'South Dakota': 'sd', Tennessee: 'tn', Texas: 'tx', Utah: 'ut',
  Vermont: 'vt', Virginia: 'va', Washington: 'wa', 'West Virginia': 'wv', Wisconsin: 'wi', Wyoming: 'wy', 'Puerto Rico': 'pr',
}
/** A postal code with the spaces and dashes taken out, in capitals: "sw1a 1aa" → "SW1A1AA". */
export const codeKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

const json = async <T,>(path: string): Promise<T> => {
  const res = await fetch(`${PLACES_ROOT}/${path}`)
  // a missing file can come back as the site's page (the single-page fallback): only JSON counts
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) throw new Error(`places ${path}: ${res.status}`)
  return res.json() as Promise<T>
}
let meta: Promise<Loaded> | null = null
const loadMeta = () => (meta ??= json<Meta>('meta.json').then(m => ({ ...m, postal: new Set(m.postalKeys), towns: new Set(m.townKeys) })).catch(e => { meta = null; throw e }))
const shards = new Map<string, Promise<unknown[]>>()
const shard = <T,>(path: string) => {
  if (!shards.has(path)) shards.set(path, json<unknown[]>(path).catch(e => { shards.delete(path); throw e }))
  return shards.get(path) as Promise<T[]>
}

const countryWords = (m: Meta, ci: number) => { const [cc, name] = m.countries[ci]; return `${fold(name)} ${cc.toLowerCase()} ${ALIASES[cc] ?? ''}` }
const label = (...parts: string[]) => parts.filter((p, i) => p && parts.indexOf(p) === i).join(', ')

function found(m: Meta, kind: 'town' | 'postal', id: string, name: string, text: string, lat: number, lon: number, zone: number): FoundPlace {
  return { kind, label: text, place: { id, version: m.version, name, place: text, latitude: lat, longitude: lon, elevationM: null, timeZone: m.zones[zone], fictional: false, choice: 'chosen', source: m.source } }
}

/** Postal codes matching what was typed: "90210", "SW1A 1AA" (found as SW1A, as GeoNames lists it), "75001 Paris",
    "K1A 0B1 Canada". The code comes first; any words after it must start a word of the place, region or country.
    Each way of splitting what was typed into a code and words is tried; the one matching a code most exactly wins
    ("75001 louvre" is the code 75001 and the word louvre, "SW1A 1AA" the code SW1A1AA found as SW1A). */
async function searchPostal(m: Loaded, query: string, limit: number): Promise<FoundPlace[]> {
  const tokens = query.split(/[\s,]+/).filter(Boolean)
  let best: { r: PostalRow; rank: number }[] = []
  for (let k = tokens.length; k >= 1; k--) {
    const code = codeKey(tokens.slice(0, k).join('')), rest = fold(tokens.slice(k).join(' ')).split(' ').filter(Boolean)
    if (code.length < 3 || !/\d/.test(code) || !m.postal.has(code.slice(0, 3))) continue
    const rows = await shard<PostalRow>(`postal/${code.slice(0, 3)}.json`)
    const hits: { r: PostalRow; rank: number }[] = []
    for (const r of rows) {
      const key = codeKey(r[0])
      const rank = key === code ? 0 : code.startsWith(key) ? 1 : key.startsWith(code) ? 2 : -1
      if (rank < 0 || !zoneSupported(m.zones[r[6]])) continue
      if (rest.length) {
        const words = `${fold(r[1])} ${fold(r[2])} ${countryWords(m, r[3])}`.split(' ')
        if (!rest.every(w => words.some(x => x.startsWith(w)))) continue
      }
      hits.push({ r, rank })
    }
    const top = (h: typeof hits) => Math.min(...h.map(x => x.rank))
    if (hits.length && (!best.length || top(hits) < top(best))) best = hits
  }
  // the same code in several countries: the most populous country first
  const people = (r: PostalRow) => m.countries[r[3]][2] ?? 0
  return best.sort((a, b) => a.rank - b.rank || codeKey(a.r[0]).length - codeKey(b.r[0]).length || people(b.r) - people(a.r) || a.r[0].localeCompare(b.r[0])).slice(0, limit).map(({ r }) =>
    found(m, 'postal', `postal:${m.countries[r[3]][0]}:${r[0]}:${r[4]},${r[5]}`, r[1], `${r[0]} ${label(r[1], r[2], m.countries[r[3]][1])}`, r[4], r[5], r[6]))
}

/** Towns matching what was typed: every word must start a word of the town (or its plain-letters name), its
    region, its country or a usual short name for them ("Austin TX", "york uk"). Best match, then largest, first. */
async function searchTowns(m: Loaded, query: string, limit: number): Promise<FoundPlace[]> {
  const words = fold(query).split(' ').filter(Boolean)
  const lead = words[0]                                   // its file: towns with a word starting with these 3 letters
  if (!lead || lead.length < 2 || !m.towns.has(lead.slice(0, 3))) return []
  const q = words.join(' ')
  const rows = await shard<TownRow>(`towns/${lead.slice(0, 3)}.json`)
  const hits: { r: TownRow; rank: number }[] = []
  for (const r of rows) {
    const name = fold(r[0]), ascii = r[8] ? fold(r[8]) : '', also = r[9] ? r[9].split('|').map(fold) : []
    const own = `${name} ${ascii} ${also.join(' ')}`.split(' ').filter(Boolean)
    if (!own.some(w => w.startsWith(lead))) continue
    const state = m.countries[r[2]][0] === 'US' ? US_STATES[r[1]] ?? '' : ''
    const all = [...own, ...`${fold(r[1])} ${state} ${countryWords(m, r[2])}`.split(' ')]
    if (!words.every(w => all.some(x => x.startsWith(w))) || !zoneSupported(m.zones[r[5]])) continue
    const names = [name, ascii, ...also].filter(Boolean)
    hits.push({ r, rank: names.includes(q) ? 0 : names.some(n => n.startsWith(q)) ? 1 : names.some(n => n.startsWith(words[0])) ? 2 : 3 })
  }
  // rows are stored largest first, so a stable sort keeps the larger of two equal matches first
  return hits.sort((a, b) => a.rank - b.rank).slice(0, limit).map(({ r }) =>
    found(m, 'town', `geonames:${r[7]}`, r[0], label(r[0], r[1], m.countries[r[2]][1]), r[3], r[4], r[5]))
}

async function searchAtlas(query: string, limit: number): Promise<FoundPlace[]> {
  const book = await loadPlaces()
  return book.search(query, limit).map(p => ({ kind: 'town' as const, label: p.label, place: toBirthplace(p, 'chosen', book) }))
}

/** Places matching what was typed, best first: postal codes first when it has a digit, towns first otherwise.
    A first word of two letters ("Pa", "St Louis") also searches the atlas, whose larger cities come first. */
export async function searchPlaces(query: string, limit = 8): Promise<FoundPlace[]> {
  const words = fold(query).split(' ').filter(Boolean)
  if (!words.length || words.join(' ').length < 2) return []
  try {
    const m = await loadMeta()
    const [postal, towns, atlas] = await Promise.all([searchPostal(m, query, limit), searchTowns(m, query, limit),
      words[0].length < 3 && !/\d/.test(query) ? searchAtlas(query, limit) : []])
    const seen = new Set<string>()
    // the atlas only adds cities GeoNames didn't find (its own names for countries differ, so by town name)
    const named = new Set(towns.map(t => fold(t.place.name)))
    const all = /\d/.test(query) ? [...postal, ...towns] : [...towns, ...atlas.filter(a => !named.has(fold(a.place.name))), ...postal]
    return all.filter(p => !seen.has(p.label) && !!seen.add(p.label)).slice(0, limit)
  } catch {
    return searchAtlas(query, limit)
  }
}
