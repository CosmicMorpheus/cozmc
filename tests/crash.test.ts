/* Page crashes: what a report may carry, and telling a failed download from a page that broke. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isLoadFailure, reportCrash, scrub, setCrashReporter, type CrashReport } from '../src/lib/crash'

const address = 'BNFIREKGRXEHCFOEQLTX3PU5SUCMRKDU7WHNBGZA4SXPW42OAHZBP7BPHY'
const txid = 'A'.repeat(52)

test('a crash report keeps the error and drops addresses, ids, links and long numbers', () => {
  assert.equal(scrub(`Can't read the account ${address} (txn ${txid}) at https://cozmc.live/#/cozmling?w=${address}: 12345678 left`),
    'Can\'t read the account [id] (txn [id]) at [url] [number] left')
  assert.equal(scrub('x'.repeat(500)).length, 200)
  assert.equal(scrub('Cannot read properties of undefined (reading \'score\')'), 'Cannot read properties of undefined (reading \'score\')')
})

test('the reporter gets only the area, error name and scrubbed message, and can never break recovery', () => {
  const seen: CrashReport[] = []
  setCrashReporter(r => { seen.push(r) })
  try {
    reportCrash('arcade/prizes', Object.assign(new TypeError(`Failed for ${address}`), { stack: 'secret stack', wallet: address }))
    reportCrash('home', 'a thrown string')
    assert.deepEqual(seen, [
      { area: 'arcade/prizes', name: 'TypeError', message: 'Failed for [id]' },
      { area: 'home', name: 'Error', message: 'a thrown string' },
    ])
    setCrashReporter(() => { throw new Error('reporter down') })
    assert.doesNotThrow(() => reportCrash('home', new Error('boom')))
  } finally { setCrashReporter(null) }
})

test('a part of the site that could not be downloaded is told apart from a page that broke', () => {
  for (const m of ['Failed to fetch dynamically imported module: https://cozmc.live/static/Prizes-x.js',
    'Importing a module script failed.', 'error loading dynamically imported module', 'ChunkLoadError: Loading chunk 7 failed.', 'Unable to preload CSS for /static/HoloStudio-x.css'])
    assert.equal(isLoadFailure(new TypeError(m)), true, m)
  assert.equal(isLoadFailure(new TypeError('Cannot read properties of undefined')), false)
})
