/* A player card NFT's picture: the card as the My player card page draws it (src/tabs/Card.tsx, .pcard in styles.css),
   tier colours, pixel art and all, as one SVG drawn from the snapshot saved when it was minted (card-mint.mjs). The
   server turns it into a PNG (netlify/functions/card-image.mts), which is what wallets and marketplaces show.
   The same snapshot always gives the same picture. */
import { TIERS } from '../lib/tiers'
import { compact } from '../lib/format'
import { ASA_ID } from '../config'

export const CARD_IMAGE_WIDTH = 1000
export const CARD_IMAGE_HEIGHT = 1400
export const CARD_IMAGE_FONT = 'DejaVu Sans'

/** What a minted card holds (card-mint.mjs cardSnapshot). */
export interface CardSnapshot {
  name: string; tier: string; holding: number; rank: number; holders: number; burned: number; streak: number
  games: { id: string; title: string; best: number; onChain: boolean }[]
  badges: { earned: number; total: number }; takenAt: string
}

/** How loud the foil is, Stardust → Black Hole (as on the page). */
const FOIL = [0.14, 0.26, 0.4, 0.58, 0.8, 1]
const W = CARD_IMAGE_WIDTH, H = CARD_IMAGE_HEIGHT

/** Only characters XML allows (an SVG with any other can't be drawn at all), then escaped. */
const esc = (s: string) => s.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** Cut to fit: `max` characters, with an ellipsis. */
const fit = (s: string, max: number) => ([...s].length > max ? `${[...s].slice(0, max - 1).join('')}…` : s)

/** A fixed field of stars for the art window: the same for the same serial. */
function stars(seed: number, x0: number, y0: number, w: number, h: number) {
  let x = (seed * 2654435761) >>> 0
  const next = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  return Array.from({ length: 40 }, () => {
    const cx = x0 + next() * w, cy = y0 + next() * h, r = 0.8 + next() * 1.8, o = 0.2 + next() * 0.6
    return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(2)}" fill="#f1efe6" fill-opacity="${o.toFixed(2)}"/>`
  }).join('')
}

export function cardImageSvg(c: CardSnapshot, { serial, network = 'mainnet' }: { serial: number; network?: string }): string {
  const tier = TIERS.find(t => t.id === c.tier) ?? TIERS[0]
  const foil = FOIL[TIERS.indexOf(tier)] ?? 0.14
  const [a, b, d] = tier.palette
  const colours: Record<string, string> = { a, b, c: d }

  // the tier's pixel art, centred in its window
  const win = { x: 85, y: 168, w: 830, h: 504 }
  const rows = tier.art, cols = Math.max(...rows.map(r => r.length))
  const px = Math.floor(Math.min(380 / cols, 380 / rows.length))
  const ax = win.x + (win.w - px * cols) / 2, ay = win.y + (win.h - px * rows.length) / 2
  const art = rows.flatMap((row, y) => [...row].map((ch, x) => colours[ch]
    ? `<rect x="${ax + x * px}" y="${ay + y * px}" width="${px}" height="${px}" fill="${colours[ch]}"/>` : '')).join('')

  // the stats, as the card lists them: two columns
  const stats: [string, string][] = [
    ['Holding', compact(c.holding)],
    ['Rank', c.rank ? `#${c.rank}` : '—'],
    ['Burned', compact(c.burned)],
    ['Streak', c.streak ? `${c.streak} day${c.streak === 1 ? '' : 's'}` : '0'],
    ...c.games.map(g => [g.title, g.best ? compact(g.best) : '—'] as [string, string]),
  ]
  const top = 948, rowH = Math.min(52, Math.floor(260 / Math.ceil(stats.length / 2))), colW = 390
  const statRows = stats.map(([k, v], i) => {
    const x = 95 + (i % 2) * (colW + 30), y = top + Math.floor(i / 2) * rowH
    return `<text x="${x}" y="${y}" fill="#7d7c76" font-size="22" font-weight="700" letter-spacing="1">${esc(fit(k.toUpperCase(), 18))}</text>`
      + `<text x="${x + colW}" y="${y}" fill="#f1efe6" font-size="24" font-weight="700" text-anchor="end">${esc(v)}</text>`
      + `<line x1="${x}" y1="${y + 12}" x2="${x + colW}" y2="${y + 12}" stroke="#ffffff" stroke-opacity=".16" stroke-dasharray="2 4"/>`
  }).join('')

  const day = c.takenAt.slice(0, 10)
  const rankLine = c.rank ? `\u00a0· #${c.rank} of ${c.holders}` : ''
  const name = fit(c.name.toUpperCase(), 18)
  const nameSize = Math.min(86, Math.floor(1500 / Math.max(8, [...name].length)))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${CARD_IMAGE_FONT}">
<defs>
<radialGradient id="face" cx="50%" cy="25%" r="80%"><stop offset="0" stop-color="${tier.color}" stop-opacity=".22"/><stop offset=".72" stop-color="#000" stop-opacity="1"/></radialGradient>
<radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${tier.color}" stop-opacity=".28"/><stop offset="1" stop-color="${tier.color}" stop-opacity="0"/></radialGradient>
<linearGradient id="foil" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#ff6fd8" stop-opacity="${(foil * 0.32).toFixed(2)}"/><stop offset=".3" stop-color="#59e6ff" stop-opacity="${(foil * 0.22).toFixed(2)}"/>
<stop offset=".55" stop-color="#8dff6a" stop-opacity="${(foil * 0.2).toFixed(2)}"/><stop offset=".8" stop-color="#ffd36a" stop-opacity="${(foil * 0.26).toFixed(2)}"/>
<stop offset="1" stop-color="#b56aff" stop-opacity="${(foil * 0.32).toFixed(2)}"/></linearGradient>
<pattern id="dots" width="40" height="40" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" fill="#fff" fill-opacity=".06"/></pattern>
<clipPath id="win"><rect x="${win.x}" y="${win.y}" width="${win.w}" height="${win.h}"/></clipPath>
</defs>
<rect width="${W}" height="${H}" rx="28" fill="#000"/>
<rect width="${W}" height="${H}" rx="28" fill="url(#face)"/>
<rect width="${W}" height="${H}" rx="28" fill="url(#dots)"/>
<rect width="${W}" height="${H}" rx="28" fill="url(#foil)"/>
<rect x="34" y="34" width="${W - 68}" height="${H - 68}" fill="none" stroke="${tier.color}" stroke-width="4"/>
<rect x="40" y="40" width="${W - 80}" height="${H - 80}" fill="none" stroke="#000" stroke-width="8"/>
<rect x="45" y="45" width="${W - 90}" height="${H - 90}" fill="none" stroke="${tier.color}" stroke-opacity=".38" stroke-width="2"/>
<text x="85" y="128" fill="#8dff6a" font-size="30" font-weight="700" letter-spacing="2">COZMC</text>
<text x="915" y="128" fill="${tier.color}" font-size="30" font-weight="700" letter-spacing="2" text-anchor="end">PLAYER CARD</text>
<g clip-path="url(#win)">
<rect x="${win.x}" y="${win.y}" width="${win.w}" height="${win.h}" fill="#000"/>
<ellipse cx="500" cy="${win.y + win.h / 2}" rx="380" ry="260" fill="url(#glow)"/>
${stars(serial, win.x, win.y, win.w, win.h)}
${art}
</g>
<rect x="${win.x}" y="${win.y}" width="${win.w}" height="${win.h}" fill="none" stroke="#262626" stroke-width="2"/>
<text x="500" y="${780}" fill="#f1efe6" font-size="${nameSize}" font-weight="700" text-anchor="middle">${esc(name)}</text>
<text x="500" y="${850}" fill="${tier.color}" font-size="34" font-weight="700" text-anchor="middle" letter-spacing="3">${esc(tier.name.toUpperCase())}<tspan fill="#a3a199">${esc(rankLine)}</tspan></text>
${statRows}
<text x="85" y="1300" fill="#a3a199" font-size="22" font-weight="700" letter-spacing="1">${c.badges.earned}/${c.badges.total} BADGES</text>
<text x="915" y="1300" fill="#a3a199" font-size="22" font-weight="700" letter-spacing="1" text-anchor="end">ASA ${ASA_ID}</text>
<text x="85" y="1338" fill="#7d7c76" font-size="20" letter-spacing="1">#${serial} · ${esc(day)}${network === 'mainnet' ? '' : ' · TESTNET'}</text>
<text x="915" y="1338" fill="#7d7c76" font-size="20" letter-spacing="2" text-anchor="end">COZMC.LIVE</text>
</svg>`
}
