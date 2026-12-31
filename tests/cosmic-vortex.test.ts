/* The Cosmic Vortex's arithmetic: loops that never jump, a pixel budget for phones, the shape of
   the disk, and a repeatable sky. `npm test`. (The drawing itself is checked in a browser, in
   tests/celestial-sky.mjs.) */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { along, diskFor, diskHeight, DISK, dprFor, ORIGIN_PALETTE, ringFade, ringPhase, rng, streakAt, twinkle } from '../src/cozmling/render/cosmicVortex'

test('the same seed always gives the same sky, and a different seed a different one', () => {
  const a = rng('origin'), b = rng('origin'), c = rng('another')
  const xs = Array.from({ length: 50 }, () => a()), ys = Array.from({ length: 50 }, () => b()), zs = Array.from({ length: 50 }, () => c())
  assert.deepEqual(xs, ys)
  assert.notDeepEqual(xs, zs)
  assert.ok(xs.every(x => x >= 0 && x < 1))
})

test('the canvas never goes past its pixel budget, and is never sharper than the screen', () => {
  for (const [w, h, dpr] of [[390, 844, 3], [360, 740, 2], [1280, 900, 1], [1920, 1080, 2], [2560, 1440, 2], [3840, 2160, 1.5]] as const) {
    const d = dprFor(w, h, dpr)
    assert.ok(d <= dpr && d <= 1.5 && d >= 0.5, `${w}×${h}@${dpr}: ${d}`)
    assert.ok(w * h * d * d <= 2_600_000 * 1.0001, `${w}×${h}@${dpr}: ${Math.round(w * h * d * d)} pixels`)
  }
  assert.equal(dprFor(390, 844, 3), 1.5)            // a phone gets a sharp, but not full-resolution, sky
})

test('the disk: wider than the sphere on both sides, reaching above and below it, tilted a little', () => {
  const d = diskFor(100)
  assert.ok(d.rIn > 100 && d.rOut > d.rIn * 2)
  assert.ok(diskHeight(100) > 100, 'some of it shows above and below the wheel')
  assert.ok(DISK.k > 0.2 && DISK.k < 0.6, 'seen from a little above, not edge-on or face-on')
  assert.ok(Math.abs(DISK.tilt) < 0.3)
})

test('the rings drift inward forever, and only ever wrap round while invisible', () => {
  const n = 46, period = 150
  for (let i = 0; i < n; i++) {
    let prev = ringPhase(i, n, 0)
    for (let t = 0.05; t <= period * 1.2; t += 0.05) {
      const s = ringPhase(i, n, t)
      if (Math.abs(s - prev) > 0.5) assert.ok(ringFade(prev) < 0.03 && ringFade(s) < 0.03, `ring ${i} wraps visibly at ${t.toFixed(2)}s`)
      else assert.ok(prev - s >= 0 && prev - s < 0.001, `ring ${i} moves smoothly inward`)
      prev = s
    }
  }
})

test('streaks of light only restart while invisible', () => {
  for (const [period, offset] of [[8, 0], [11.3, 0.4], [14.9, 0.93]]) {
    let prev = streakAt(0, period, offset)
    for (let t = 0.02; t <= period * 2.5; t += 0.02) {
      const now = streakAt(t, period, offset)
      if (now.u < prev.u) assert.ok(prev.alpha < 0.03 && now.alpha < 0.03, `restarts visibly at ${t.toFixed(2)}s`)
      prev = now
    }
  }
})

test('stars twinkle smoothly between dim and bright', () => {
  let prev = twinkle(0, 1.7, 0.3)
  for (let t = 0.01; t < 20; t += 0.01) {
    const k = twinkle(t, 1.7, 0.3)
    assert.ok(k >= 0 && k <= 1 && Math.abs(k - prev) < 0.02)
    prev = k
  }
})

test('the palette is crimson, gold and midnight, as in the references', () => {
  const p = ORIGIN_PALETTE
  assert.ok(p.edge[0] > 2 * p.edge[2], 'cloud edges are crimson')
  assert.ok(p.dust[1][0] > p.dust[1][2] * 1.5 && p.dust[1][1] > 150, 'the disk is gold')
  assert.ok(p.wash[2] > p.wash[0] * 2, 'the dark has midnight blue in it')
  assert.deepEqual(along(p.dust, 0), [...p.dust[0]]); assert.deepEqual(along(p.dust, 1), [...p.dust[p.dust.length - 1]])
  assert.deepEqual([...p.dust[p.dust.length - 1]], [0, 191, 254], 'the disk cools to Nebula Cyan, #00BFFE')
  assert.deepEqual([...p.streak[0]], [0, 191, 254])
})

test('no new library was added for it', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  // The server functions (netlify/) use these; the star readings call Claude through @anthropic-ai/sdk,
  // falcon-1024 checks quantum-account sign-ins, @netlify/blobs holds progress moving to a new address, and
  // @resvg/resvg-wasm with the DejaVu fonts draws each Starprint NFT's picture;
  // @napi-rs/canvas and h264-mp4-encoder draw the picture and the video of a Holo card. The site itself gained none.
  // (three, added later, draws the 3D scene of the arcade's Nightshift Salvage and the 3D pictures of
  // Moonshot, Moon Bounce and Brick by Brick: it loads only when one of those cabinets opens. README,
  // "Nightshift Salvage"; docs/arcade-3d.md. The next test keeps it out of what loads with the page.)
  const serverOnly = ['@anthropic-ai/sdk', '@napi-rs/canvas', '@netlify/blobs', '@netlify/database', '@noble/curves', '@resvg/resvg-wasm', 'dejavu-fonts-ttf', 'falcon-1024', 'h264-mp4-encoder', 'pg']
  assert.deepEqual(Object.keys(pkg.dependencies).filter(name => !serverOnly.includes(name)).sort(), ['@galaxypay/use-wallet-lute', '@perawallet/use-wallet-pera', '@phosphor-icons/react', '@txnlab/use-wallet-defly', '@txnlab/use-wallet-exodus', '@txnlab/use-wallet-react', 'algosdk', 'astronomy-engine', 'react', 'react-dom', 'three'])
  const imports = (dir: URL): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? imports(new URL(`${entry.name}/`, dir)) : /\.(ts|tsx)$/.test(entry.name) ? [readFileSync(new URL(entry.name, dir), 'utf8')] : [])
  for (const source of imports(new URL('../src/', import.meta.url))) {
    for (const name of serverOnly) assert.ok(!source.includes(`from '${name}`), `${name} is for the server functions only`)
  }
})

test('three loads only when a 3D cabinet opens: nothing that loads with the page, a tab or the arcade floor imports it', () => {
  const src = new URL('../src/', import.meta.url)
  const read = (file: URL) => { try { return readFileSync(file, 'utf8') } catch { return null } }
  /** The file a relative import names, as Vite finds it (code only: styles and pictures import nothing). */
  const find = (from: URL, name: string) => ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map(end => new URL(name + end, from))
    .find(file => /\.(ts|tsx)$/.test(file.pathname) && read(file) !== null)
  /** What a file imports for good when it loads: `import type` and names all marked `type` are gone from the built code,
      and `import('…')` is fetched only when that line runs. */
  const loads = (source: string) => [...source.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:([^'"]*?)\s+from\s+)?['"]([^'"]+)['"]/gm)]
    .filter(([, names]) => !names || !/^\{[^}]*\}$/.test(names.trim()) || names.replace(/[{}]/g, '').split(',').some(n => n.trim() && !/^type\s/.test(n.trim())))
    .map(([, , name]) => name)
  const seen = new Map<string, string>()                       // file -> the file that imports it
  const visit = (file: URL, from: string) => {
    if (seen.has(file.href)) return
    seen.set(file.href, from)
    const trail = () => { const path: string[] = []; for (let f = file.href; f; f = seen.get(f)!) path.unshift(f.slice(src.href.length)); return path.join(' > ') }
    for (const name of loads(read(file)!)) {
      assert.ok(name !== 'three' && !name.startsWith('three/'), `three would load with the page: ${trail()} imports it. Reach it through import() from a 3D game's own files.`)
      if (!name.startsWith('.')) continue
      const next = find(file, name)
      if (next) visit(next, file.href)
    }
  }
  // the page (main.tsx starts boot.tsx, which index.html preloads) and every tab, the arcade's among them
  const tabs = readdirSync(new URL('tabs/', src)).filter(f => /\.tsx$/.test(f)).map(f => `tabs/${f}`)
  for (const root of ['main.tsx', 'boot.tsx', ...tabs]) visit(new URL(root, src), '')
  const reached = [...seen.keys()].map(f => f.slice(src.href.length))
  for (const must of ['arcade/games/index.ts', 'arcade/games/moonshot.ts', 'arcade/games/moonBounce.ts', 'arcade/games/brickByBrick.ts', 'arcade/games/salvage.ts', 'arcade/gfx/stage.ts']) {
    assert.ok(reached.includes(must), `${must} is checked (if it has moved, name its new place here)`)
  }
  // and the other way round: the 3D files do import it, so the check above is looking at the right word
  assert.match(read(new URL('arcade/gfx/pipeline.ts', src))!, /from 'three'/)
})
