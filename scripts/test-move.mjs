#!/usr/bin/env node
/* npm run test:move — builds the site twice (as it is, and with SITE_URL switched to cozmc.live, in a temporary
   copy) and runs tests/move-e2e.mjs: a real browser moving a player's progress from cozmc.us to cozmc.live.
   Needs Playwright's Chromium (preinstalled in Claude's cloud sessions; elsewhere: npx playwright install chromium). */
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const run = (cwd, cmd, args, env = {}) => execFileSync(cmd, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } })
const work = mkdtempSync(join(tmpdir(), 'cozmc-move-'))
try {
  run(root, 'npx', ['vite', 'build', '--outDir', join(work, 'before'), '--emptyOutDir'])
  const copy = join(work, 'src')
  cpSync(root, copy, { recursive: true, filter: p => !/[\\/](node_modules|dist|\.git)([\\/]|$)/.test(p.slice(root.length)) })
  symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'))
  const config = join(copy, 'src/config.ts'), text = readFileSync(config, 'utf8')
  const switched = text.replace(/^export const SITE_URL = '[^']+'/m, "export const SITE_URL = 'https://cozmc.live'")
  if (!switched.includes("SITE_URL = 'https://cozmc.live'")) throw new Error('could not set SITE_URL in the copy')
  writeFileSync(config, switched)
  run(copy, 'npx', ['vite', 'build', '--outDir', join(work, 'after'), '--emptyOutDir'])
  const globalModules = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim()
  run(root, 'node', ['tests/move-e2e.mjs', join(work, 'before'), join(work, 'after')],
    { NODE_PATH: [process.env.NODE_PATH, globalModules].filter(Boolean).join(':') })
} finally {
  rmSync(work, { recursive: true, force: true })
}
