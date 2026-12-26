/* The three arcade games that have a 3D picture, for the tools in this folder (docs/arcade-3d.md). */
import { build } from 'vite'
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

export const root = path.resolve(import.meta.dirname, '../..')
/** name on the command line -> the game's file, what it exports, and the folder of its 3D */
export const GAMES = {
  'moonshot': { file: 'moonshot.ts', name: 'moonshot', folder: 'moonshot3d' },
  'moon-bounce': { file: 'moonBounce.ts', name: 'moonBounce', folder: 'moonbounce3d' },
  'brick-by-brick': { file: 'brickByBrick.ts', name: 'brickByBrick', folder: 'brick3d' },
}
export const gameNamed = word => GAMES[word] ?? (console.error(`Which game? One of: ${Object.keys(GAMES).join(', ')}`), process.exit(1))

/** One game with its 3D in a single file (no network needed), with the tools' hook window.__gfx switched on (src/arcade/gfx/stage.ts). */
export async function bundle(game, out) {
  const entry = out + '.entry.ts'
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(entry, `import { ${game.name} } from ${JSON.stringify(path.join(root, 'src/arcade/games', game.file))};(window as any).GAME = ${game.name}\n`)
  try {
    await build({ configFile: false, root, logLevel: 'error', publicDir: false, define: { 'import.meta.env.DEV': 'true' },
      build: { outDir: path.dirname(out), emptyOutDir: false, assetsInlineLimit: 1e8, minify: false, target: 'es2022', lib: { entry, formats: ['iife'], name: 'KIT', fileName: () => path.basename(out) },
        rollupOptions: { output: { inlineDynamicImports: true } } } })
  } finally { fs.rmSync(entry) }
}

/** A browser that draws WebGL with the processor (no graphics card needed: slow, and the same wherever it runs). */
export const browser = () => chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })

/** A page with the bundled game on a 768 px canvas, 3D on at `tier`. `init` (text) runs before the game is made; `gfx` is added to window.__gfx. */
export async function page(file, { tier, init, gfx = {} } = {}) {
  const b = await browser(), p = await b.newPage({ viewport: { width: 768, height: 600 } })
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message))
  await p.route('http://kit.test/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><style>body{margin:0;background:#000}#s{position:relative;width:768px;overflow:hidden}canvas{width:100%;height:auto;image-rendering:pixelated;display:block}</style><div id=s><canvas id=c tabindex=0></canvas></div>' }))
  await p.goto('http://kit.test/')
  await p.evaluate(g => { localStorage.setItem('cozmc-arcade-3d', 'on'); window.__gfx = g }, { software: true, governor: false, tier, ...gfx })
  if (init) await p.evaluate(init)
  await p.addScriptTag({ path: file })
  await p.evaluate(async () => {
    window.H = GAME.create(document.getElementById('c'), { onHud() {}, onOver() {}, onEvent() {} }, { skin: 'classic' }); H.setMuted(true)
    await new Promise(r => setTimeout(r, 150)); await window.__gfx.ready
  })
  p.state = () => p.evaluate(() => ({ state: __gfx.state, tier: __gfx.running, error: __gfx.error && String(__gfx.error.stack ?? __gfx.error).slice(0, 1500) }))
  return { p, b }
}
