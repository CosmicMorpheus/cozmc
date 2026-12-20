import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { devices, paths, message, labHref, galleryHref, status, parseSixPaths, slugs } from '../src/six-paths/paths'

const expected = [
  ['starrunner','Purpose','Guiding star','Gold'],
  ['skywatcher','Presence','Falling drop','Cyan'],
  ['starsmith','Discipline','Fireclay brick','Ember'],
  ['nebula-warden','Nature','Seedling','Green'],
  ['beaconcaller','Goodness','Luminous lotus','Pearl white'],
  ['glitchbreaker','Self-Mastery','Eclipsed moon','Violet'],
]
// the site's names, and the artworks' original names, which stay in their metadata
const names = [
  ['The Starrunner','The Wanderer'], ['The Skywatcher','The Observer'], ['The Starsmith','The Builder'],
  ['The Nebula Warden','The Keeper'], ['The Beaconcaller','The Lightbearer'], ['The Glitchbreaker','The Ascendant'],
]
test('all approved paths share one identity and correctly mapped images', () => {
  assert.equal(status,'Recruiting founding members')
  assert.equal(paths.length,6)
  assert.equal(new Set(paths.map(p => p.id)).size,6)
  paths.forEach((p,i) => {
    assert.deepEqual([p.id,p.principle,p.motif,p.accent],expected[i])
    assert.equal(p.number,String(i+1).padStart(3,'0'))
    assert.deepEqual([p.name,p.artworkName],names[i])
    assert.equal(p.title.toLowerCase().replace(' ','-'),p.id)
    assert.equal(slugs[i],p.id)
    // the story uses the site's name, never the original one
    assert.ok(p.story.includes(p.title),p.story)
    assert.ok(!p.story.includes(p.artworkName.slice(4)),p.story)
    assert.ok(p.proposed && p.alt && p.story && p.perk && p.cosmetic)
    assert.ok(p.brief.intro.includes(p.title) && p.brief.contribute.length && p.brief.benefits.length)
    assert.ok(!JSON.stringify(p).match(/reward/i), p.id)
    for (const src of [p.src,p.thumb]) assert.ok(existsSync('public'+src),src)
    assert.equal(p.lab,labHref+'/'+p.id)
    assert.equal(p.art,galleryHref+'/'+p.id)
    assert.equal(parseSixPaths(p.lab)?.guardian,p)
    assert.equal(parseSixPaths(p.art)?.guardian,p)
    assert.equal(parseSixPaths(p.art)?.lab,false)
    assert.equal(parseSixPaths(p.lab)?.lab,true)
  })
})
test('routes stay scoped', () => {
  assert.equal(parseSixPaths(labHref)?.guardian,undefined)
  assert.equal(parseSixPaths(labHref+'/absent')?.missing,true)
  assert.equal(parseSixPaths('#/community/gallery/originals'),null)
  assert.equal(parseSixPaths(labHref+'-other'),null)
})
test('draft is empty or includes exactly the chosen roles, once each', () => {
  for (let bits=0; bits<64; bits++) {
    const ids=paths.filter((_,i) => bits & (1<<i)).map(p => p.id)
    for (const device of ['', ...devices] as const) {
      const draft=message(ids,device)
      assert.equal(!!draft,!!ids.length)
      assert.equal(message([...ids,...ids],device),draft)
      for (const p of paths) assert.equal(draft.includes(p.phrase),ids.includes(p.id))
      if (ids.length && device && device !== 'Other') assert.ok(draft.includes(device))
    }
  }
  assert.equal(message(['skywatcher'],'iPhone'),'Hey! I’d like to join the COZMC Playtest Lab. I’m up for watching people play. I play on iPhone.')
  assert.equal(message(['starrunner','glitchbreaker'],'Android'),'Hey! I’d like to join the COZMC Playtest Lab. I’m up for trying new games and hunting bugs. I play on Android.')
  assert.match(message(['starrunner','skywatcher','glitchbreaker']),/trying new games, watching people play, and hunting bugs\.$/)
})

test('the application form and its Netlify skeleton send the same fields', () => {
  const skeleton=readFileSync('public/__forms.html','utf8').split('<form')[1]
  const component=readFileSync('src/six-paths/Apply.tsx','utf8')
  assert.match(skeleton,/^ name="lab-application" data-netlify="true" netlify-honeypot="bot-field"/)
  const names=(text:string)=>new Set([...text.matchAll(/name="([^"]+)"/g)].map(m=>m[1]).filter(n=>n!=='lab-application'))
  assert.deepEqual([...names(component)].sort(),[...names(skeleton)].sort())
  assert.ok(component.includes("fetch('/__forms.html'"))
})

test('a supplied email or project page must be usable; empty ones are never checked', async () => {
  const { emailLooksRight, publicPage } = await import('../src/six-paths/checks')
  for (const ok of ['player@example.com', 'sam.plays+lab@mail.co.uk', 'tester@bücher.de'])
    assert.ok(emailLooksRight(ok), ok)
  for (const bad of ['player@', 'player', '@example.com', 'player@mail', 'player@mail.', 'player@.com', 'player@mail..com', 'two words@example.com', 'a@b@example.com'])
    assert.equal(emailLooksRight(bad), false, bad)
  for (const ok of ['https://lanternferry.itch.io/demo', 'http://example.com', 'https://store.steampowered.com/app/1/', 'https://bücher.de/spiel', 'https://example.com./'])
    assert.ok(publicPage(ok), ok)
  for (const bad of ['not a url', 'itch.io/lantern', 'www.example.com', 'ftp://example.com/game.zip', 'javascript:alert(1)', 'mailto:dev@example.com',
    'https://localhost:5173', 'http://127.0.0.1/build', 'http://2130706433/', 'http://192.168.1.20/game', 'http://[::1]/', 'https://mygame',
    'https://build.local/', 'https://nas.lan/game', 'https://my.game.test/', 'https://user:secret@example.com/build'])
    assert.equal(publicPage(bad), false, bad)
})

test('the Lab says how it works before anyone applies, and adds no new gate', async () => {
  const { eligibility } = await import('../src/six-paths/paths')
  assert.equal(eligibility, 'You can express interest without a wallet. Applicants must be 18 or older. We’ll share the eligibility rules before the first private session. The host confirms each seat.')
  assert.doesNotMatch(eligibility, /NFT|hold|token|COZMC|%/i)
})
