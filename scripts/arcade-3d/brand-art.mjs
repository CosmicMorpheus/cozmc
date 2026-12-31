#!/usr/bin/env node
/* node scripts/arcade-3d/brand-art.mjs [--check]

   The COZMC marks the 3D arcade shows in its world (src/arcade/gfx/brand.ts) are the site's own files in public/,
   copied byte for byte into src/arcade/gfx/brand/. Copies, because the 3D code is fetched apart from the page and a
   game packed into one file cannot fetch from public/. Nothing is redrawn, resized or encoded again here.
   Run it again when a mark in public/ changes. --check only says whether every copy is still the same as its original
   (tests/arcade-brand-art.test.ts does the same on every `npm test`).                                                  */
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
/** copy in src/arcade/gfx/brand/ -> its original in public/ */
export const BRAND_ART = {
  'icon-192.png': 'public/icons/cozmc-icon-192.png',
  'wordmark-408.webp': 'public/assets/cozmc-wordmark-v2-408.webp',
  'wordmark-272.webp': 'public/assets/cozmc-wordmark-v2-272.webp',
}
const check = process.argv.includes('--check'), to = path.join(root, 'src/arcade/gfx/brand')
let wrong = 0
if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  fs.mkdirSync(to, { recursive: true })
  for (const [copy, from] of Object.entries(BRAND_ART)) {
    const a = fs.readFileSync(path.join(root, from)), at = path.join(to, copy), same = fs.existsSync(at) && fs.readFileSync(at).equals(a)
    if (check) { console.log(same ? 'same     ' : 'DIFFERENT', copy, '<-', from); if (!same) wrong++ } else { if (!same) fs.writeFileSync(at, a); console.log(same ? 'unchanged' : 'copied   ', copy, '<-', from, a.length, 'bytes') }
  }
  process.exit(wrong ? 1 : 0)
}
