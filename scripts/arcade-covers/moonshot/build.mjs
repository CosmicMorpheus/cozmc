// node build.mjs : bundles src/main.ts (every scene in src/scenes) with the games' own models into dist/studio.js
import path from 'path'; import fs from 'fs'
const here = import.meta.dirname, site = path.resolve(process.env.SITE ?? path.join(here, '../../..')), { build } = await import(fs.realpathSync(path.join(here, '../../../node_modules')) + '/vite/dist/node/index.js')
/* Offline stills have no triangle limit: the games' builders are read as they are, and only their numbers of sides and sizes of maps are raised, in
   memory, while bundling. Nothing in the site's folder is written. Each rule must match, or the build stops: the game changed and the rule must follow. */
const FINER = [
  ['moonshot3d/heroBody.ts', [['fine ? hi : level', 'fine ? hi * 3 : level']]],
  ['moonshot3d/heroMaps.ts', [['Math.min(size, 512)', 'size'], ['float e = 1.0 / 1024.0;', 'float e = 1.0 / 2400.0;'], ['const target = (w: number, h: number, half: boolean) => new', 'const target = (w: number, h: number, half: boolean) => new'], ['anisotropy: 4', 'anisotropy: 16'],
    ['kind > 3.5 && kind < 4.5 ? 0.15 : 0.55);', 'kind > 3.5 && kind < 4.5 ? 0.15 : 0.22);'], ['s.col = mix(s.col, vec3(0.045), max(toe, low));', 's.col = mix(s.col, vec3(0.80, 0.80, 0.79), max(toe, low));'], ['s.col = vec3(0.038) *', 's.col = vec3(0.30) *']]],      // the last three: lighter boots, or they are black holes in a night picture (Moonshot: toe caps nearly as white as the suit)
  ['moonshot3d/cannon.ts', [['hi ? 32 : lo ? 9 : 14, fine', 'hi ? 112 : lo ? 9 : 14, fine'], ['hi ? 32 : lo ? 9 : 14, fine = hi ? 0.12', 'hi ? 112 : lo ? 9 : 14, fine = hi ? 0.12'], ['hi ? 28 : lo ? 9 : 13', 'hi ? 72 : lo ? 9 : 13']]],
  ['moonshot3d/hazards-hole.ts', [["n = tier.textures < 512 ? 128 : 256", "n = tier.textures < 512 ? 128 : 1024"]]],
]
const finer = { name: 'finer', enforce: 'pre', transform(code, id) {
  for (const [file, rules] of FINER) if (id.split('?')[0].endsWith(file)) { for (const [a, b] of rules) { if (!code.includes(a) && !code.includes(b)) throw new Error(`${file}: no longer says "${a}"`); code = code.replace(a, b) } return { code, map: null } }
} }
await build({ configFile: false, root: here, logLevel: 'error', publicDir: false, plugins: [finer], define: { 'import.meta.env.DEV': 'true' }, resolve: { alias: { '@game': site + '/src/arcade' }, preserveSymlinks: false, dedupe: ['three'] },
  build: { outDir: path.join(here, 'dist'), emptyOutDir: false, assetsInlineLimit: 1e8, minify: false, target: 'es2022', lib: { entry: path.join(here, 'src/main.ts'), formats: ['iife'], name: 'STUDIO', fileName: () => 'studio.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } })
console.log('built', Math.round(fs.statSync(path.join(here, 'dist/studio.js')).size / 1024) + ' KB')
