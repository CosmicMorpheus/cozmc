#!/usr/bin/env node
/* node scripts/arcade-3d/prebake.mjs <moonshot|moon-bounce|brick-by-brick> [tiers=high,medium,low] [--raw <folder>] [--out <folder>] [--encode]

   Makes a 3D arcade game's pictures again (docs/arcade-3d.md). Every map the game would draw on the graphics card at
   start-up (suits, hills, sky, ground, surfaces, the light all round) comes out the same on every visit, so it is drawn
   once, here, and written as WebP pictures into src/arcade/games/<game>3d/premade/ with their list, maps.json. The game
   then copies them in instead of drawing them (src/arcade/gfx/premade.ts).

   Run it whenever a shader that draws a map changes, or a map's size: a map whose size is not in the list is simply
   drawn as before, but a stale PICTURE of the right size is used as it is, and nothing notices.

     step 1 (minutes: the processor stands in for a graphics card): each tier is built with every look, and each map is
            read back into the raw folder (default: a folder under the system's temporary one; hundreds of megabytes)
     step 2 (prebake-encode.py; needs Python 3 with numpy and Pillow): the numbers become WebP files.
            --encode does only this step, from the raw folder of an earlier step 1
   --out writes the pictures somewhere else, to compare before replacing.                                              */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { bundle, gameNamed, page, root } from './games.mjs'

const args = process.argv.slice(2)
const flag = name => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1] }
const rawAt = flag('--raw'), outAt = flag('--out'), only = args.includes('--encode'), [word, tiers = 'high,medium,low'] = args.filter(a => a !== '--encode')
const game = gameNamed(word)
const raw = path.resolve(rawAt ?? path.join(os.tmpdir(), `cozmc-prebake-${word}`)), out = path.resolve(outAt ?? path.join(root, 'src/arcade/games', game.folder, 'premade'))
const file = path.join(raw, 'bake.js'), index = path.join(raw, 'index.json')
fs.mkdirSync(raw, { recursive: true })

if (!only) {
  await bundle(game, file)
  const have = {}                                                       // name@WxH -> { w, h, float, layers, for }
  for (const f of fs.readdirSync(raw)) if (f.endsWith('.bin')) fs.rmSync(path.join(raw, f))
  for (const tier of tiers.split(',')) {
    const t0 = Date.now()
    // told by the game (premade.ts: MapTest.capture) for every map it has just drawn; one already kept from another tier is the same picture
    const init = `window.CAP = []; window.SEEN = new Set(); window.HAVE = new Set(${JSON.stringify(Object.keys(have))}); window.__gfx.maps = { capture(name, layer, w, h, float, data) { const key = name + '@' + w + 'x' + h; SEEN.add(key); if (!HAVE.has(key)) CAP.push({ key, layer, w, h, float, data }) } }`
    const { p, b } = await page(file, { tier, init })
    const s = await p.state()
    if (s.state !== '3d') { console.error(tier, 'did not reach 3D:', s, p.errors); await b.close(); process.exit(1) }
    await p.route('http://kit.test/raw/**', async r => { fs.writeFileSync(path.join(raw, decodeURIComponent(new URL(r.request().url()).pathname.slice(5))), r.request().postDataBuffer()); await r.fulfill({ body: 'ok' }) })
    const got = await p.evaluate(async () => {
      const list = []
      for (const c of CAP) { const file = c.key.replace(/[^\w.@-]/g, '-') + '#' + c.layer + '.bin'; await fetch('/raw/' + encodeURIComponent(file), { method: 'POST', body: c.data }); list.push({ key: c.key, layer: c.layer, w: c.w, h: c.h, float: c.float, file }) }
      return { list, seen: [...SEEN], drawn: __gfx.maps.drawn }
    })
    await b.close()
    for (const c of got.list) { const e = have[c.key] ??= { w: c.w, h: c.h, float: c.float, layers: {}, for: '' }; e.layers[c.layer] = c.file }
    for (const key of got.seen) have[key].for += tier[0]                // which tiers use it: the game fetches no other tier's pictures
    console.log(tier, 'drew', got.drawn, 'maps, kept', got.list.length, 'new layers,', Math.round((Date.now() - t0) / 1000) + ' s (the processor drawing: says nothing about a graphics card)')
  }
  fs.writeFileSync(index, JSON.stringify(have, null, 1))
}
execFileSync('python3', [path.join(import.meta.dirname, 'prebake-encode.py'), word, raw, out], { stdio: 'inherit' })
