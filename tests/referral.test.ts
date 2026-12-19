/* Haystack links carry COZMC's referral invite: each one says so right beside it. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { HaystackLink } from '../src/components/Community'
import { HAYSTACK_INVITE } from '../src/config'

const files = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? files(path) : /\.(tsx?|html)$/.test(name) ? [path] : []
})
const sources = files('src').map(path => ({ path, text: readFileSync(path, 'utf8') }))

test('a Haystack link shows its referral note beside it', () => {
  const html = renderToStaticMarkup(createElement(HaystackLink, { className: 'btn' }, 'Get COZMC on Haystack ↗'))
  assert.equal(html, `<span class="ref-link"><a class="btn" href="${HAYSTACK_INVITE.replace(/&/g, '&amp;')}" target="_blank" rel="noopener">Get COZMC on Haystack ↗</a> <span class="ref-note">(referral link)</span></span>`)
})

test('every Haystack link goes through HaystackLink, except the Haystack panel, which explains the invite itself', () => {
  // the invite address itself lives in config.ts only
  const host = new URL(HAYSTACK_INVITE).host
  assert.deepEqual(sources.filter(s => s.text.includes(host)).map(s => s.path), [join('src', 'config.ts')])
  // the invite constant is used only in components/Community.tsx: in HaystackLink and in HaystackPanel
  assert.deepEqual(sources.filter(s => /\bHAYSTACK_INVITE\b/.test(s.text) && !s.path.endsWith('config.ts')).map(s => s.path), [join('src', 'components', 'Community.tsx')])
  const community = sources.find(s => s.path.endsWith(join('components', 'Community.tsx')))!.text
  const blocks = community.split(/\nexport function /).map(block => ({ name: block.match(/^(\w+)/)?.[1], block }))
  const users = blocks.filter(b => /\bHAYSTACK_INVITE\b/.test(b.block.replace(/^import[^\n]*\n/gm, ''))).map(b => b.name)
  assert.deepEqual(users, ['HaystackLink', 'HaystackPanel'])
  assert.match(blocks.find(b => b.name === 'HaystackPanel')!.block, /referral rewards/)
  // and the pages that offer Haystack use it
  for (const page of ['tabs/Home.tsx', 'tabs/Card.tsx', 'tabs/Holders.tsx', 'components/Burn.tsx', 'App.tsx'])
    assert.match(sources.find(s => s.path.endsWith(join(...page.split('/'))))!.text, /<HaystackLink\b/, page)
})
