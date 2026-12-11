/* ============================================================
   COZMC Gallery: DEMONSTRATION placeholders. NOT approved content.
   ============================================================
   Only for local work (npm run dev) and the gallery preview build (npm run build:gallery-demo).
   A production build (npm run build) never contains this file: vite.config.ts stops the build if it does.
   Every name says "Demo", every picture says "DEMO PLACEHOLDER", and none of it is a real collection, NFT or ASA.
   It also exercises the gallery's states: a hidden collection, an empty collection, hidden artwork, a missing
   image, artwork with and without a description, and a wide picture.
   Approved content goes in src/gallery/content.ts, never here. */
import { SITE_URL } from '../config'
import type { GalleryArtwork, GalleryCollection, GalleryContent } from './types'

/** A generated placeholder picture (an SVG data address): a gradient, a planet, stars and the words DEMO PLACEHOLDER. */
function placeholder(label: string, from: string, to: string, planet: string, { w = 800, h = 800, seed = 1 } = {}): string {
  let s = seed
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
  const stars = Array.from({ length: 28 }, () => `<rect x="${Math.round(rand() * w)}" y="${Math.round(rand() * h)}" width="${rand() > .8 ? 8 : 4}" height="${rand() > .8 ? 8 : 4}" fill="#fff" opacity="${(.35 + rand() * .6).toFixed(2)}"/>`).join('')
  const r = Math.min(w, h) * .24
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`
    + `<rect width="${w}" height="${h}" fill="url(#g)"/>${stars}`
    + `<circle cx="${w / 2}" cy="${h / 2}" r="${r}" fill="${planet}"/>`
    + `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${r * 1.7}" ry="${r * .32}" fill="none" stroke="#f1efe6" stroke-width="10" opacity=".7"/>`
    + `<rect x="0" y="${h - 132}" width="${w}" height="132" fill="#000" opacity=".72"/>`
    + `<text x="${w / 2}" y="${h - 78}" text-anchor="middle" font-family="monospace" font-weight="700" font-size="40" fill="#8dff6a" letter-spacing="4">DEMO PLACEHOLDER</text>`
    + `<text x="${w / 2}" y="${h - 32}" text-anchor="middle" font-family="monospace" font-size="28" fill="#f1efe6">${label}</text>`
    + `</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export const DEMO_COLLECTIONS: GalleryCollection[] = [
  {
    id: 'demo-nebula-studies',
    name: 'Demo: Nebula Studies',
    description: 'Demonstration placeholder collection. Generated pictures that show how a featured collection will look. Not a real collection.',
    cover: { src: placeholder('Nebula Studies cover', '#2a0f4a', '#06223a', '#b06bff', { w: 1200, h: 800, seed: 3 }), alt: 'Placeholder cover: a violet ringed planet on a dark blue gradient, labelled DEMO PLACEHOLDER' },
    link: { url: SITE_URL, label: 'Demo link (COZMC home)' },
    visible: true,
    order: 1,
  },
  {
    id: 'demo-pixel-relics',
    name: 'Demo: Pixel Relics',
    description: 'Demonstration placeholder collection with a missing image and a hidden artwork, to show those states. Not a real collection.',
    cover: { src: placeholder('Pixel Relics cover', '#3a1a05', '#0a0a0a', '#ffb020', { seed: 7 }), alt: 'Placeholder cover: an amber ringed planet on a dark brown gradient, labelled DEMO PLACEHOLDER' },
    visible: true,
    order: 2,
  },
  {
    id: 'demo-empty-collection',
    name: 'Demo: Empty Collection',
    description: 'Demonstration placeholder collection with no artwork, to show the empty state. Its cover image is missing on purpose.',
    cover: { src: '/gallery/demo/missing-cover.webp', alt: 'Placeholder cover that is missing on purpose' },
    visible: true,
    order: 3,
  },
  {
    id: 'demo-hidden-collection',
    name: 'Demo: Hidden Collection',
    description: 'Hidden on purpose. It must never appear, even through a direct link.',
    cover: { src: placeholder('Hidden collection', '#000', '#300', '#ff2d2d', { seed: 11 }), alt: 'Placeholder for a hidden collection' },
    visible: false,
    order: 0,
  },
]

const NEBULA: [string, string, string, string, string?][] = [
  ['Violet Drift', '#2a0f4a', '#06223a', '#b06bff', 'A demonstration description. Real artwork can have a sentence or two here about the piece and the artist.'],
  ['Cyan Bloom', '#062a3a', '#000814', '#59e6ff'],
  ['Green Signal', '#05240a', '#000', '#8dff6a', 'Another demonstration description, a little longer, to show how text wraps in the enlarged view on a phone and on a wide screen.'],
  ['Gold Orbit', '#2a1d05', '#0a0614', '#f2c45c'],
  ['Rose Static', '#3a0628', '#060614', '#ff8ad8', 'Demonstration placeholder.'],
  ['Ember Field', '#3a1005', '#0a0300', '#ff5a1f'],
]

export const DEMO_ARTWORK: GalleryArtwork[] = [
  ...NEBULA.map(([title, from, to, planet, description], i): GalleryArtwork => ({
    id: `demo-nebula-${i + 1}`,
    collection: 'demo-nebula-studies',
    title: `Demo: ${title}`,
    image: { src: placeholder(title, from, to, planet, { seed: 20 + i }), alt: `Placeholder picture: a ringed planet in ${planet} on a dark gradient, labelled DEMO PLACEHOLDER and ${title}` },
    ...(description ? { description } : {}),
    visible: true,
    order: i + 1,
  })),
  {
    id: 'demo-relic-wide',
    collection: 'demo-pixel-relics',
    title: 'Demo: A Wide Picture With a Long Title That Wraps Onto a Second Line',
    image: { src: placeholder('Wide picture', '#3a1a05', '#0a0a0a', '#ffb020', { w: 1600, h: 900, seed: 40 }), alt: 'Placeholder wide picture: an amber ringed planet on a dark gradient, labelled DEMO PLACEHOLDER' },
    description: 'A wide picture: the grid crops it to a square, the enlarged view shows all of it.',
    visible: true,
    order: 1,
  },
  {
    id: 'demo-relic-missing',
    collection: 'demo-pixel-relics',
    title: 'Demo: Missing Image',
    image: { src: '/gallery/demo/this-file-does-not-exist.webp', alt: 'Placeholder whose image file is missing on purpose' },
    description: 'This image file is missing on purpose, to show what visitors see when a picture cannot load.',
    visible: true,
    order: 2,
  },
  {
    id: 'demo-relic-tall',
    collection: 'demo-pixel-relics',
    title: 'Demo: Tall Picture',
    image: { src: placeholder('Tall picture', '#0a0a2a', '#000', '#cfd3d8', { w: 800, h: 1200, seed: 41 }), alt: 'Placeholder tall picture: a silver ringed planet on a dark gradient, labelled DEMO PLACEHOLDER' },
    visible: true,
    order: 3,
  },
  {
    id: 'demo-relic-hidden',
    collection: 'demo-pixel-relics',
    title: 'Demo: Hidden Artwork',
    image: { src: placeholder('Hidden artwork', '#000', '#300', '#ff2d2d', { seed: 42 }), alt: 'Placeholder for hidden artwork' },
    description: 'Hidden on purpose. It must never appear, even through a direct link.',
    visible: false,
    order: 0,
  },
  {
    id: 'demo-hidden-art',
    collection: 'demo-hidden-collection',
    title: 'Demo: Artwork in a Hidden Collection',
    image: { src: placeholder('In a hidden collection', '#000', '#300', '#ff2d2d', { seed: 43 }), alt: 'Placeholder for artwork in a hidden collection' },
    visible: true,
    order: 1,
  },
]

export const DEMO_GALLERY: GalleryContent = { collections: DEMO_COLLECTIONS, artwork: DEMO_ARTWORK }
