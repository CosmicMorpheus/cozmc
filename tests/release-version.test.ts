/* The service worker's release name (releaseVersion in vite.config.ts) changes whenever a visitor's kept files must. */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { releaseVersion } from '../vite.config'

test('a release is named after its built files and the pictures whose names carry no hash', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cozmc-release-'))
  try {
    mkdirSync(join(dir, 'assets/game'), { recursive: true })
    const cover = join(dir, 'assets/game/cover.webp')
    writeFileSync(cover, 'old')
    const files = Array.from({ length: 20 }, (_, i) => `/static/page${i}-AAAAAAAA.js`)
    const first = releaseVersion(files, dir)
    assert.equal(releaseVersion(files, dir), first, 'the same release keeps its name')
    assert.notEqual(releaseVersion([...files.slice(0, -1), '/static/page19-BBBBBBBB.js'], dir), first, 'the last file counts as much as the first')
    writeFileSync(cover, 'new')
    const replaced = releaseVersion(files, dir)
    assert.notEqual(replaced, first, 'a picture replaced under the same name, and nothing else')
    renameSync(cover, join(dir, 'assets/game/other.webp'))
    assert.notEqual(releaseVersion(files, dir), replaced, 'a renamed picture')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
