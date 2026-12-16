import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { devices, paths, message, labHref, galleryHref, status, parseSixPaths } from '../src/six-paths/paths'

const expected = [
  ['wanderer','Purpose','Guiding star','Gold'],
  ['observer','Presence','Falling drop','Cyan'],
  ['builder','Discipline','Fireclay brick','Ember'],
  ['keeper','Nature','Seedling','Green'],
  ['lightbearer','Goodness','Luminous lotus','Pearl white'],
  ['ascendant','Self-Mastery','Eclipsed moon','Violet'],
]
test('all approved paths share one identity and correctly mapped images', () => {
  assert.equal(status,'Gathering interest')
  assert.equal(paths.length,6)
  assert.equal(new Set(paths.map(p => p.id)).size,6)
  paths.forEach((p,i) => {
    assert.deepEqual([p.id,p.principle,p.motif,p.accent],expected[i])
    assert.equal(p.number,String(i+1).padStart(3,'0'))
    assert.equal(p.name.slice(4).toLowerCase(),p.id)
    assert.ok(p.proposed && p.alt && p.story && p.activity && p.perk && p.cosmetic)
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
  assert.match(message(['observer'],'iPhone'),/as an Observer\. I play on an iPhone\.$/)
  assert.match(message(['wanderer','ascendant'],'Android'),/as a Wanderer and .*as an Ascendant\. I play on Android\.$/)
})
