/* node render.mjs <scene> [out.png] [--w 1280] [--n 96] [--crop x,y,w,h] [--set key=value ...] [--no-title] [--art file.png]
   Draws a scene of src/scenes. --w: width (height is 3/4 of it; 480 to 640 for a quick look). --n: how many jittered pictures are averaged.
   --crop: only that part of the picture (in shares of 1), at the same number of pixels: a close look. --set: anything the scene reads from opt. */
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'
const { chromium } = createRequire('/opt/')('playwright'), here = import.meta.dirname, args = process.argv.slice(2), scene = args.shift(), o = { w: 640, n: 16, title: true, set: {} }; let out
while (args.length) { const a = args.shift(); if (a === '--w') o.w = +args.shift(); else if (a === '--n') o.n = +args.shift(); else if (a === '--crop') o.crop = args.shift().split(',').map(Number); else if (a === '--no-title') o.title = false; else if (a === '--art') o.art = args.shift(); else if (a === '--set') { const [k, v] = args.shift().split('='); o.set[k] = isNaN(+v) ? v : +v } else out = a }
out ??= path.join(here, `../rounds/${scene}.png`)
const b64 = f => fs.readFileSync(path.join(here, 'fonts', f)).toString('base64'), face = (family, file, more) => `@font-face{font-family:${family};${more};src:url(data:font/woff2;base64,${b64(file)})}`
const css = face('Silkscreen', 'silkscreen-latin-700-normal.woff2', 'font-weight:700') + face('Saira', 'saira-latin-wdth-normal.woff2', 'font-style:normal;font-weight:100 900;font-stretch:50% 125%') + face('Saira', 'saira-latin-wdth-italic.woff2', 'font-style:italic;font-weight:100 900;font-stretch:50% 125%')
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 800, height: 600 } }), t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1) + 's'
p.setDefaultTimeout(0); p.on('pageerror', e => { console.log('ERROR', e.message, e.stack?.slice(0, 600)) }); p.on('console', m => { if (!/GPU stall|GL Driver Message/.test(m.text())) console.log(m.type(), m.text().slice(0, 1800)) })
try {
  await p.route('http://studio.test/**', r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><style>body{margin:0;background:#000}${css}</style><canvas id=c></canvas>` })); await p.goto('http://studio.test/')
  await p.evaluate(() => Promise.all(['700 40px Silkscreen', '900 40px Saira', 'italic 900 40px Saira'].map(f => document.fonts.load(f, 'MOON'))))
  await p.addScriptTag({ path: path.join(here, 'dist/studio.js') })
  await p.evaluate(([s, o]) => STUDIO.open(s, o), [scene, o]); console.log('scene ready', at())
  for (let i = 0; i < o.n; i++) { await p.evaluate(i => STUDIO.frame(i), i); if (i === 0 || (i + 1) % 16 === 0) console.log(`picture ${i + 1} of ${o.n}`, at()) }
  const save = (f, d) => fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64')), got = await p.evaluate(() => STUDIO.finish())
  save(out, got.picture); if (o.art) save(o.art, got.art); console.log('saved', out, at())
} finally { await b.close() }
