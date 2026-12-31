/* What the page shows is what the NFT has. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { ZODIAC_STARPRINTS_ARTWORK } from '../src/gallery/additions/zodiac-starprints'
import listed from '../src/holo/artworks.json' with { type: 'json' }
import { SIGNS } from '../src/zodiac/purchase.mjs'

test('the sale’s page shows the picture that the NFT has: the gallery’s largest file, byte for byte (if the gallery’s has changed, the page must show /nft/zodiac/<sign>.webp from then on; never change that file)', () => {
  for (const sign of SIGNS) {
    const art = ZODIAC_STARPRINTS_ARTWORK.find(a => a.id === listed.find(l => l.sign === sign)?.id)!
    assert.ok(readFileSync(`public${art.image.src}`).equals(readFileSync(`public/nft/zodiac/${sign}.webp`)), sign)
  }
})
