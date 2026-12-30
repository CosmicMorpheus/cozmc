import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { COZMLINGS_ON_LIVE, SITE_URL } from './src/config'

/** Fills %COZMC_SITE_URL% in index.html (the link-preview tags and the canonical link) from SITE_URL in src/config.ts. */
function siteUrl(): Plugin {
  return { name: 'cozmc-site-url', transformIndexHtml: (html) => html.replaceAll('%COZMC_SITE_URL%', SITE_URL) }
}

/** The Netlify project that serves cozmc.live (c0zmc). Netlify sets SITE_ID in every build it makes. */
export const LIVE_SITE_ID = 'e7ab8d5b-45c4-4182-8bcf-efc3ed4e3609'
/** Cozmlings are left out of the live site's builds while COZMLINGS_ON_LIVE (src/config.ts) is false, and out of any
    build made with VITE_COZMLINGS_HIDDEN=1 (the tests build the live site that way). Previews and local work keep them.
    tests/cozmlings-hidden.test.ts checks this. */
export const cozmlingsHidden = (env: Record<string, string | undefined>) =>
  env.VITE_COZMLINGS_HIDDEN === '1' || (env.SITE_ID === LIVE_SITE_ID && !COZMLINGS_ON_LIVE)
const COZMLINGS_HIDDEN = cozmlingsHidden(process.env)
/** Games still being built (IN_THE_WORKS in src/arcade/games/index.ts) are shown by `npm run dev` and by a build made
    with VITE_GAMES_IN_THE_WORKS=1 for a test site. The live site's builds never show them, whatever is set. */
export const gamesInTheWorks = (env: Record<string, string | undefined>, command: string) =>
  env.SITE_ID !== LIVE_SITE_ID && (command === 'serve' ? env.VITE_GAMES_IN_THE_WORKS !== '0' : env.VITE_GAMES_IN_THE_WORKS === '1')

/** With Cozmlings hidden, the page's descriptions and the app manifest don't offer them either. The descriptions speak
    of Starprints in every build (index.html, public/manifest.webmanifest: the founder's call, 24 Dec 2026); a hidden
    build leaves out the manifest's "My Cozmling" shortcut, and fails if a mention is left, so new wording can't slip past. */
export function hideCozmlings(hidden: boolean): Plugin {
  const mentions = (text: string) => /cozmling/i.test(text)
  let publicDir = ''
  return {
    name: 'cozmc-hide-cozmlings',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir },
    transformIndexHtml(html) {
      if (!hidden) return
      const left = html.match(/<meta [^>]*description[^>]*>/g)?.filter(mentions) ?? []
      if (left.length) throw new Error(`index.html still offers Cozmlings in a build that hides them: ${left.join(' ')}. Reword its descriptions.`)
      return html
    },
    generateBundle() {
      if (!hidden) return
      const manifest = JSON.parse(readFileSync(join(publicDir, 'manifest.webmanifest'), 'utf8'))
      manifest.shortcuts = manifest.shortcuts.filter((s: { url: string }) => !s.url.includes('cozmling'))
      const source = JSON.stringify(manifest, null, 2) + '\n'
      if (mentions(source)) this.error('manifest.webmanifest still offers Cozmlings in a build that hides them. Reword public/manifest.webmanifest.')
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source })
    },
  }
}

/** The chunk holding src/boot.tsx (its facadeModuleId isn't always set, so look at its modules). */
const isBoot = (c: { type: string; moduleIds?: string[] }) => c.type === 'chunk' && !!c.moduleIds?.some(id => id.endsWith('/src/boot.tsx'))

/** The app (src/boot.tsx) is loaded by main.tsx after any move to a new address is dealt with (src/move/move.ts).
    Fetch it, its imports and its styles with the page, as before the split, instead of only once main.tsx runs. */
function preloadApp(): Plugin {
  return {
    name: 'cozmc-preload-app',
    apply: 'build',
    transformIndexHtml: { order: 'post', handler(html, ctx) {
      const bundle = ctx.bundle
      if (!bundle) return
      const boot = Object.values(bundle).find(isBoot)
      if (!boot || boot.type !== 'chunk') return
      const js = new Set<string>(), css = new Set<string>()
      const visit = (name: string) => {
        const c = bundle[name]
        if (!c || c.type !== 'chunk' || js.has(name)) return
        js.add(name)
        c.viteMetadata?.importedCss.forEach(f => css.add(f))
        c.imports.forEach(visit)
      }
      visit(boot.fileName)
      const missing = (f: string) => !html.includes(`/${f}"`)
      return [
        ...[...css].filter(missing).map(f => ({ tag: 'link', attrs: { rel: 'stylesheet', crossorigin: true, href: `/${f}` }, injectTo: 'head' as const })),
        ...[...js].filter(missing).map(f => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${f}` }, injectTo: 'head' as const })),
      ]
    } },
  }
}

/** The code loaded on demand that is precached with the app shell (each entry a folder or a file): every tab, the games'
    art, Nightshift Salvage's 3D scene, the Cozmling panels beside
    each cabinet and on Home (src/companion/: Buddy, Spotlight), and the rebuilt Cozmling page with its store, its
    observatory and the sky engine, and the arcade's Starprint cheer (src/cozmling/), and the Starprints maker's sky
    caster (src/starprints/cast.ts, with the sky engine: on the live site, where every Cozmling address goes on to
    Starprints, it is what draws a sky offline). Left out:
    the list of real places for choosing a birthplace (120 KB compressed: offline the picker says it can't load it and
    keeps the COZMC default), the preview tools, and what NOT_PRECACHED names. Anything else a page loads on demand is
    missing offline until it has been fetched online, so the page must cope without it. */
const PRECACHED_ON_DEMAND = [
  '/src/tabs/', '/src/arcade/games/art/', '/src/arcade/games/salvageScene.ts', '/src/companion/',
  '/src/cozmling/screens/', '/src/cozmling/core.ts', '/src/cozmling/celestial/ui/', '/src/cozmling/celestial/engine.ts', '/src/cozmling/domain/',
  '/src/starprints/cast.ts',
]
/** What a chunk loaded on demand is made from: its facade module, or, when Rollup has merged it with other modules and
    it has none (the rebuilt Cozmling page, for one), all of its modules. */
const madeFrom = (c: { facadeModuleId: string | null; moduleIds: string[] }) => (c.facadeModuleId ? [c.facadeModuleId] : c.moduleIds)
const precachedOnDemand = (c: { facadeModuleId: string | null; moduleIds: string[] }) => madeFrom(c).some(id => PRECACHED_ON_DEMAND.some(dir => id.includes(dir)))

/** Files that precached code refers to but that stay out of the precache, by source: the Star Chart's nebula video
    (1.2 MB; offline the page shows its poster) and the Grove's art (src/cozmling/community/, shown only while the
    Community Hatch is switched on, which needs the network anyway). */
const NOT_PRECACHED = ['/src/cozmling/celestial/ui/media/nebula-720.', '/src/cozmling/community/']
const leftOut = (a: { type: string; originalFileNames?: string[] } | undefined) =>    // (its source names are relative: src/…)
  a?.type === 'asset' && !!a.originalFileNames?.some(f => NOT_PRECACHED.some(src => `/${f}`.includes(src)))

/** Names a release for the service worker, which installs again and clears its older cache when this changes. It covers
    every precached file's name (they carry a hash) and what is inside public/assets and public/icons, whose names don't:
    replacing a picture alone is a new release too. */
export function releaseVersion(files: string[], publicDir: string) {
  const hash = createHash('sha256').update(JSON.stringify(files))
  for (const folder of ['assets', 'icons']) {
    const dir = join(publicDir, folder)
    if (!existsSync(dir)) continue
    const inside = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => join(f.parentPath, f.name)).sort()
    for (const file of inside) hash.update(`\0${file.slice(publicDir.length)}\0`).update(createHash('sha256').update(readFileSync(file)).digest())
  }
  return hash.digest('hex').slice(0, 20)
}

/** Writes sw-manifest.js: the built files the service worker precaches so the arcade and the Cozmling page work offline.
    That's the app shell (main.tsx and the app it starts, boot.tsx) plus PRECACHED_ON_DEMAND; wallet SDKs are left out (connecting needs the network anyway). */
function precacheManifest(): Plugin {
  let publicDir = ''
  return {
    name: 'cozmc-precache-manifest',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir },
    generateBundle(_, bundle) {
      const files = new Set<string>()
      const visit = (name: string) => {
        const c = bundle[name]
        if (!c || files.has(name)) return
        files.add(name)
        if (c.type !== 'chunk') return
        c.imports.forEach(visit)
        c.viteMetadata?.importedCss.forEach(css => files.add(css))
        c.viteMetadata?.importedAssets.forEach(asset => { if (!leftOut(bundle[asset])) files.add(asset) })
        c.dynamicImports.forEach(d => { const dc = bundle[d]; if (dc?.type === 'chunk' && (isBoot(dc) || precachedOnDemand(dc))) visit(d) })
      }
      Object.values(bundle).forEach(c => { if (c.type === 'chunk' && c.isEntry) visit(c.fileName) })
      const list = [...files].sort().map(f => `/${f}`)
      const version = releaseVersion(list, publicDir)
      this.emitFile({ type: 'asset', fileName: 'sw-manifest.js', source: `self.__BUILD = ${JSON.stringify({ version, files: list })}\n` })
    },
  }
}

/** The gallery's demonstration placeholders (src/gallery/demo.ts) belong only in local work and the gallery preview
    (`npm run build:gallery-demo`). Any other build that contains them fails here, so they can never go live. */
function galleryDemoGuard(mode: string): Plugin {
  return {
    name: 'cozmc-gallery-demo-guard',
    apply: 'build',
    generateBundle(_, bundle) {
      if (mode === 'gallery-demo') return
      for (const c of Object.values(bundle)) {
        if (c.type === 'chunk' && Object.keys(c.modules).some(id => /[\\/]src[\\/]gallery[\\/]demo\.ts$/.test(id))) {
          this.error(`The gallery's demonstration placeholders (src/gallery/demo.ts) are in a "${mode}" build. They may only be in "npm run build:gallery-demo".`)
        }
      }
    },
  }
}

export default defineConfig(({ mode, command }) => ({
  plugins: [react(), precacheManifest(), siteUrl(), hideCozmlings(COZMLINGS_HIDDEN), preloadApp(), galleryDemoGuard(mode)],
  // the hiding switch reaches the code as import.meta.env.VITE_COZMLINGS_HIDDEN (src/cozmling/flags.ts)
  // and the games still being built as __GAMES_IN_THE_WORKS__ (src/arcade/games/index.ts)
  define: {
    global: 'globalThis', 'import.meta.env.VITE_COZMLINGS_HIDDEN': JSON.stringify(COZMLINGS_HIDDEN ? '1' : ''),
    __GAMES_IN_THE_WORKS__: JSON.stringify(gamesInTheWorks(process.env, command)),
  },
  build: {
    target: 'es2022',
    assetsDir: 'static',
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        // vendor code changes rarely: separate files so returning players keep them cached
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react'
          if (/[\\/]node_modules[\\/]three[\\/]/.test(id)) return 'three'   // one file for Nightshift Salvage's scene (precached with it) and the 3D arcade games: only their lazy chunks ask for it
          if (/algosdk|@noble|hi-base32|tweetnacl|js-sha/.test(id)) return 'algosdk'
          if (/@txnlab[\\/]use-wallet(-react)?[\\/]/.test(id)) return 'wallets'   // the core only: each wallet's SDK stays lazy until you pick it
        },
      },
    },
  },
}))
