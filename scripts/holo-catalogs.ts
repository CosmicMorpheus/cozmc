/* npm run holo:catalogs — puts the gallery's artworks in the Holo Studio.
   For every visible gallery collection but the Zodiac (whose catalog BEX approved and is never touched here), writes
     public/holo/<collection>/catalog.json   its words, pictures, sizes and checksums, taken from src/gallery/content.ts
     src/holo/artworks.json                  what is on each card; the Zodiac's lines stay as they are
   Run it after changing the gallery's content or a picture: `npm test` fails while the two differ. */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { APPROVED_GALLERY } from '../src/gallery/content'
import { galleryView } from '../src/gallery/model'
import type { GalleryArtwork } from '../src/gallery/types'
import { validateCatalog } from '../src/holo/holo-adapter.mjs'
import type { ListedArtwork } from '../src/holo/looks'
import { paths } from '../src/six-paths/paths'

const at = (path: string) => new URL(`../${path}`, import.meta.url)
const ZODIAC = 'zodiac-starprints'
const LIST = 'src/holo/artworks.json'

/** Who each collection's cards credit ("ART BY …"). A new collection needs its line: a credit is never guessed. */
const CREDITS: Record<string, { artist: string; artistId: string }> = {
  'cozmc-originals': { artist: 'COZMC', artistId: 'cozmc' },
  'six-paths': { artist: 'COZMC', artistId: 'cozmc' },
}

/** The width and height of a WebP file, from its header. */
export function webpSize(file: Buffer): { width: number; height: number } {
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WEBP') throw Error('Not a WebP file.')
  const kind = file.toString('latin1', 12, 16)
  if (kind === 'VP8X') return { width: 1 + file.readUIntLE(24, 3), height: 1 + file.readUIntLE(27, 3) }
  if (kind === 'VP8 ') return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff }
  if (kind === 'VP8L') { const bits = file.readUInt32LE(21); return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) } }
  throw Error('Not a WebP file.')
}

function variant(src: string) {
  const file = readFileSync(at(`public${src}`))
  return { src, ...webpSize(file), bytes: file.length, sha256: createHash('sha256').update(file).digest('hex') }
}

function piece(art: GalleryArtwork, artist: string) {
  const thumb = paths.find(p => p.id === art.id)?.thumb   // the Guardians' small copies are listed with the paths
  const smaller = art.image.smaller?.map(s => s.src) ?? (thumb ? [thumb] : [])
  const variants = [...smaller, art.image.src].map(variant).sort((a, b) => a.width - b.width)
  const primary = variants[variants.length - 1]
  return {
    id: art.id, title: art.title, artist, masterSha256: primary.sha256, faces: 1,
    image: { src: primary.src, width: primary.width, alt: art.image.alt, smaller: variants.slice(0, -1).map(({ src, width }) => ({ src, width })) },
    variants,
  }
}

/** Every file this makes: its path in the repository and its text. */
export function holoFiles(): Map<string, string> {
  const zodiac = JSON.parse(readFileSync(at(`public/holo/${ZODIAC}/catalog.json`), 'utf8'))
  const inZodiac = new Set(zodiac.artworks.map((a: { id: string }) => a.id))
  const listed = (JSON.parse(readFileSync(at(LIST), 'utf8')) as ListedArtwork[]).filter(a => inZodiac.has(a.id))
  const files = new Map<string, string>(), view = galleryView(APPROVED_GALLERY)
  for (const { id, name } of view.collections) {
    const artworks = view.artworkOf(id)
    if (id === ZODIAC || !artworks.length) continue
    const credit = CREDITS[id]
    if (!credit) throw Error(`Collection "${id}" needs its credit in scripts/holo-catalogs.ts.`)
    const catalog = validateCatalog({
      schema: 'cozmc-public-catalog/1', schemaVersion: 1,
      collection: { id, name, series: name, version: 'V1', kind: 'open' as const, ...credit },
      signature: null, holo: zodiac.holo,
      artworks: artworks.map(a => piece(a, credit.artist)),
    })
    files.set(`public/holo/${id}/catalog.json`, JSON.stringify(catalog, null, 2) + '\n')
    for (const a of catalog.artworks) {
      const seed = (from: number) => Number.parseInt(a.masterSha256.slice(from, from + 8), 16)
      listed.push({ id: a.id, title: a.title, artist: credit.artist, cardLine: name, seed: seed(0), seed2: seed(8) })
    }
  }
  files.set(LIST, `[\n${listed.map(a => '  ' + JSON.stringify(a).replace(/":/g, '": ').replace(/,"/g, ', "')).join(',\n')}\n]\n`)
  return files
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const [path, text] of holoFiles()) {
    mkdirSync(new URL('.', at(path)), { recursive: true })
    writeFileSync(at(path), text)
    console.log(path)
  }
}
