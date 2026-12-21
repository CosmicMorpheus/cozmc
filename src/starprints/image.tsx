/* A Starprint NFT's image: its own birth chart wheel (the same drawing the page shows, celestial/ui/ChartWheel.tsx),
   framed with its number and its Sun, Moon and Rising signs, as one SVG. The server turns it into a PNG
   (netlify/functions/starprint-image.mts), which is what wallets and marketplaces show.

   Everything is drawn from the saved chart, so the same Starprint always gives the same picture. Shown: what the
   asset's public description already says (number, signs, element, archetype, and the name only if the player
   chose to put it on the NFT). The wheel shows the moment of its chart (a chosen birthday), never a place name. */
import { renderToStaticMarkup } from 'react-dom/server'
import { ChartWheel } from '../cozmling/celestial/ui/ChartWheel'
import { signInfo } from '../cozmling/domain/starprint'
import type { ZodiacSign } from '../cozmling/types'
import type { StarprintRecord } from './model'

export const IMAGE_SIZE = 1000
/** The font the PNG is drawn with: it has every zodiac and planet symbol (bundled with the function). */
export const IMAGE_FONT = 'DejaVu Sans'

/* The wheel's look from celestial.css, with the site's colours written out (an image has no stylesheet). */
const WHEEL_CSS = `
.sk-w-bg { fill: #04060d; stroke: #3d3d3d; stroke-width: 1.5 }
.sk-w-sign { stroke: #262b40; stroke-width: 1 }
.sk-w-sign--fire { fill: #ff6f61; fill-opacity: .12 }
.sk-w-sign--earth { fill: #3fe08a; fill-opacity: .09 }
.sk-w-sign--air { fill: #f4f1df; fill-opacity: .06 }
.sk-w-sign--water { fill: #468cff; fill-opacity: .14 }
.sk-w-zod { font-size: 17px; text-anchor: middle; dominant-baseline: central }
.sk-w-zod--fire { fill: #ff9a8c }
.sk-w-zod--earth { fill: #67e6a2 }
.sk-w-zod--air { fill: #f4f1df }
.sk-w-zod--water { fill: #7cb8ff }
.sk-w-tick { stroke: #4d5370; stroke-width: 1 }
.sk-w-ring { fill: none; stroke: #2a2f44; stroke-width: 1 }
.sk-w-spoke { stroke: #1c2133; stroke-width: 1 }
.sk-w-house { fill: #7d7c76; font-size: 12px; font-weight: 700; text-anchor: middle; dominant-baseline: central }
.sk-w-axis line { stroke: #4f5574; stroke-width: 1.2; stroke-dasharray: 3 3 }
.sk-w-axis text { fill: #8fa0c8; font-size: 12px; font-weight: 700; text-anchor: middle; dominant-baseline: central }
.is-main line { stroke: #00bffe; stroke-dasharray: none; stroke-width: 1.6 }
.is-main text { fill: #00bffe }
.sk-w-asp { stroke-width: 1.2; stroke-linecap: round }
.sk-w-asp--flow { stroke: #00bffe }
.sk-w-asp--tension { stroke: #ff6f61 }
.sk-w-asp--blend { stroke: #fff3c4 }
.sk-w-star { fill: #fff3c4; opacity: .85 }
.sk-w-pltick { stroke: #f1efe6; stroke-width: 1.6 }
.sk-w-lead { stroke: #6b7090; stroke-width: .8 }
.sk-w-plbg { fill: #04060d }
.sk-w-glyph { fill: #f1efe6; font-size: 18px; text-anchor: middle; dominant-baseline: central }
.sk-w-deg { fill: #a3a199; font-size: 9.5px; text-anchor: middle; dominant-baseline: central }
`

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const signLine = (glyph: string, sign: ZodiacSign | null) => (sign ? `${glyph} ${signInfo(sign).name}` : null)

/** A small, fixed field of stars for the background: the same for the same serial. */
function stars(seed: number) {
  let x = (seed * 2654435761) >>> 0
  const next = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  return Array.from({ length: 90 }, () => {
    const cx = next() * IMAGE_SIZE, cy = next() * IMAGE_SIZE, r = 0.6 + next() * 1.6, o = 0.25 + next() * 0.6
    return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(2)}" fill="#fff" fill-opacity="${o.toFixed(2)}"/>`
  }).join('')
}

export function starprintImageSvg(s: Pick<StarprintRecord, 'chart' | 'sun' | 'moon' | 'rising' | 'element' | 'archetype'>, { serial, publicName = null }: { serial: number; publicName?: string | null }): string {
  const wheel = renderToStaticMarkup(
    <ChartWheel sky={s.chart} title={`Starprint #${serial}`} desc="Its birth chart" focus={null} focusAspect={null} onPick={() => {}} />,
  ).replace('<svg ', '<svg x="140" y="150" width="720" height="720" ')
  const signs = [signLine('☉︎', s.sun), signLine('☽︎', s.moon), s.rising ? `AC ${signInfo(s.rising).name}` : null].filter(Boolean).join('  ·  ')
  const kind = `${s.element[0].toUpperCase()}${s.element.slice(1)} · ${s.archetype}`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${IMAGE_SIZE}" height="${IMAGE_SIZE}" viewBox="0 0 ${IMAGE_SIZE} ${IMAGE_SIZE}" font-family="${IMAGE_FONT}">
<defs>
<radialGradient id="space" cx="50%" cy="46%" r="70%"><stop offset="0" stop-color="#14183a"/><stop offset=".55" stop-color="#090c1f"/><stop offset="1" stop-color="#03040b"/></radialGradient>
<radialGradient id="halo" cx="50%" cy="50%" r="50%"><stop offset=".72" stop-color="#00bffe" stop-opacity="0"/><stop offset=".86" stop-color="#00bffe" stop-opacity=".18"/><stop offset="1" stop-color="#00bffe" stop-opacity="0"/></radialGradient>
<style>${WHEEL_CSS}</style>
</defs>
<rect width="${IMAGE_SIZE}" height="${IMAGE_SIZE}" fill="url(#space)"/>
${stars(serial)}
<circle cx="500" cy="510" r="420" fill="url(#halo)"/>
<text x="500" y="78" fill="#ccf2ff" font-size="40" font-weight="700" text-anchor="middle" letter-spacing="6">STARPRINT #${serial}</text>
${publicName ? `<text x="500" y="122" fill="#f1efe6" font-size="26" text-anchor="middle">${esc(publicName)}</text>` : ''}
${wheel}
<text x="500" y="922" fill="#f1efe6" font-size="30" text-anchor="middle">${esc(signs)}</text>
<text x="500" y="962" fill="#a3a199" font-size="22" text-anchor="middle">${esc(kind)}</text>
<text x="970" y="984" fill="#7d7c76" font-size="16" text-anchor="end" letter-spacing="3">COZMC</text>
</svg>`
}
