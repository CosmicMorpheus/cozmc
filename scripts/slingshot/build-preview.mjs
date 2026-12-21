/* Build Slingshot's practice preview (src/slingshot/demo) into one self-contained page:
   dist-preview/slingshot-preview.html. It plays the real scene with pretend COZMC and no wallet,
   for trying the game and judging its art before the house contract is open. Not part of the site. */
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const out = await build({
  entryPoints: [new URL('src/slingshot/demo/demo.ts', root).pathname],
  bundle: true, format: 'iife', target: 'es2020', minify: false, write: false, legalComments: 'none',
  loader: { '.png': 'dataurl', '.webp': 'dataurl' },   // the art goes inside the page
})
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
const html = readFileSync(new URL('src/slingshot/demo/preview.html', root), 'utf8').replace('<!--SCRIPT-->', `<script>\n${js}</script>`)
mkdirSync(new URL('dist-preview/', root), { recursive: true })
writeFileSync(new URL('dist-preview/slingshot-preview.html', root), html)
console.log(`dist-preview/slingshot-preview.html, ${(html.length / 1024).toFixed(0)} KB`)
