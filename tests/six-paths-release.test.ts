import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import algosdk from 'algosdk'
import { paths, slugs } from '../src/six-paths/paths'
import { assetParams, COPIES, guardianAssets, guardianMetadata, LIMITS, metadataFile, metadataText, NFT_BASE, original, released, releasedGuardians } from '../src/six-paths/release'
import { SITE_URL } from '../src/config'

const bytes = (s: string) => Buffer.byteLength(s, 'utf8')

test('each Guardian is one asset of 100 copies, inside Algorand\'s limits', () => {
  assert.equal(COPIES, 100)
  const units = new Set(paths.map(p => assetParams(p).unitName))
  assert.equal(units.size, 6)
  for (const p of paths) {
    const a = assetParams(p)
    assert.deepEqual([a.total, a.decimals, a.defaultFrozen], [100, 0, false])
    assert.equal(a.unitName, 'COZMC' + p.number)
    assert.equal(a.assetName, `COZMC ${p.number} - ${p.title}`)
    assert.ok(bytes(a.unitName) <= LIMITS.unitName && bytes(a.assetName) <= LIMITS.assetName && bytes(a.assetURL) <= LIMITS.url, p.id)
    // ARC-3: the URL ends in #arc3 and is on the site's own address, which never moves again
    assert.equal(a.assetURL, `${SITE_URL}/nft/six-paths/${p.number}.json#arc3`)
  }
})

test('the metadata uses the site\'s names with the approved art, and the committed files match it byte for byte', () => {
  for (const p of paths) {
    const m = guardianMetadata(p), art = original(p)
    assert.equal(m.name, assetParams(p).assetName)
    assert.equal(m.description, p.story)
    assert.ok(m.description.includes(p.title) && !m.description.includes(p.artworkName.slice(4)), m.description)
    assert.equal(m.image, NFT_BASE + art.image)
    assert.equal(m.image_integrity, art.image_integrity)
    assert.equal(m.image_mimetype, 'image/png')
    assert.equal(m.properties.Guardian, p.title)
    assert.equal(m.properties.Path, p.principle)
    assert.equal(m.external_url, SITE_URL + '/' + p.lab)
    assert.equal(readFileSync('public/nft/six-paths/' + metadataFile(p), 'utf8'), metadataText(p), 'run: npx tsx scripts/guardians.ts metadata')
    assert.ok(!/reward|price|profit|invest/i.test(metadataText(p)), p.id)
  }
})

test('the creator\'s transactions: no freeze, no clawback, the creator manages, the metadata hash pinned', () => {
  const creator = algosdk.generateAccount()
  const sp = { fee: 0n, minFee: 1000n, flatFee: false, firstValid: 1000n, lastValid: 2000n, genesisID: 'testnet-v1.0',
    genesisHash: new Uint8Array(Buffer.from('SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=', 'base64')) }
  const txns = paths.map(p => algosdk.makeAssetCreateTxnWithSuggestedParamsFromObject({
    sender: creator.addr, ...assetParams(p), assetMetadataHash: new Uint8Array(createHash('sha256').update(metadataText(p)).digest()),
    manager: creator.addr, reserve: undefined, freeze: undefined, clawback: undefined, suggestedParams: sp }))
  algosdk.assignGroupID(txns)
  for (const [i, t] of txns.entries()) {
    const c = t.assetConfig
    assert.equal(c.total, 100n)
    assert.equal(c.manager?.toString(), creator.addr.toString())
    assert.equal(c.freeze, undefined)
    assert.equal(c.clawback, undefined)
    assert.equal(Buffer.from(c.assetMetadataHash!).toString('hex'), createHash('sha256').update(metadataText(paths[i])).digest('hex'))
    assert.ok(t.signTxn(creator.sk).length)
  }
})

test('the mint script uses the same transaction settings as this test', () => {
  const script = readFileSync('scripts/guardians.ts', 'utf8')
  assert.match(script, /manager: creator, reserve: undefined, freeze: undefined, clawback: undefined/)
  assert.match(script, /'yes-mainnet'/)
})

test('the site says "planned" until every asset ID is filled in', () => {
  assert.deepEqual(Object.keys(guardianAssets).sort(), [...slugs].sort())
  const filled = Object.values(guardianAssets).filter(id => id != null)
  assert.equal(released, filled.length === 6)
  assert.equal(releasedGuardians().length, released ? 6 : 0)
  for (const id of filled) assert.ok(Number.isSafeInteger(id) && id! > 0)
  assert.equal(new Set(filled).size, filled.length)
})

test('the NFT files are readable by wallets and explorers on other sites', () => {
  const toml = readFileSync('netlify.toml', 'utf8')
  const block = toml.split('[[headers]]').find(b => b.includes('for = "/nft/*"'))
  assert.ok(block, 'netlify.toml needs a /nft/* header block')
  assert.match(block!, /Access-Control-Allow-Origin = "\*"/)
})
