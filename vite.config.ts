import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { SITE_URL } from './src/config'

/** Fills %COZMC_SITE_URL% in index.html (the link-preview tags and the canonical link) from SITE_URL in src/config.ts. */
function siteUrl(): Plugin {
  return { name: 'cozmc-site-url', transformIndexHtml: (html) => html.replaceAll('%COZMC_SITE_URL%', SITE_URL) }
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

/** The code loaded on demand that is precached with the app shell: every tab, the games' art, and the Cozmling panels
    beside each cabinet and on Home (src/companion/: Buddy, Spotlight). Anything else a page loads on demand is missing
    offline until it has been fetched online, so the page must cope without it. */
const PRECACHED_ON_DEMAND = ['/src/tabs/', '/src/arcade/games/art/', '/src/companion/']

/** Writes sw-manifest.js: the built files the service worker precaches so the arcade works offline.
    That's the app shell (main.tsx and the app it starts, boot.tsx) plus PRECACHED_ON_DEMAND; wallet SDKs are left out (connecting needs the network anyway). */
function precacheManifest(): Plugin {
  return {
    name: 'cozmc-precache-manifest',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = new Set<string>()
      const visit = (name: string) => {
        const c = bundle[name]
        if (!c || files.has(name)) return
        files.add(name)
        if (c.type !== 'chunk') return
        c.imports.forEach(visit)
        c.viteMetadata?.importedCss.forEach(css => files.add(css))
        c.viteMetadata?.importedAssets.forEach(asset => files.add(asset))
        c.dynamicImports.forEach(d => { const dc = bundle[d]; if (dc?.type === 'chunk' && (isBoot(dc) || PRECACHED_ON_DEMAND.some(dir => dc.facadeModuleId?.includes(dir)))) visit(d) })
      }
      Object.values(bundle).forEach(c => { if (c.type === 'chunk' && c.isEntry) visit(c.fileName) })
      const list = [...files].sort().map(f => `/${f}`)
      const version = list.map(f => f.replace(/^.*-([\w-]{8})\.\w+$/, '$1')).join('').slice(0, 64)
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

export default defineConfig(({ mode }) => ({
  plugins: [react(), precacheManifest(), siteUrl(), preloadApp(), galleryDemoGuard(mode)],
  define: { global: 'globalThis' },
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
          if (/algosdk|@noble|hi-base32|tweetnacl|js-sha/.test(id)) return 'algosdk'
          if (/@txnlab[\\/]use-wallet(-react)?[\\/]/.test(id)) return 'wallets'   // the core only: each wallet's SDK stays lazy until you pick it
        },
      },
    },
  },
}))
