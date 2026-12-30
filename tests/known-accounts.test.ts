/* The labelled wallets (src/config.ts, KNOWN_ACCOUNTS): a wallet of the team's own is never called or counted as a pool. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { BONFIRE_ADDRESS, CREATOR, DAILY_PRIZES, KNOWN_ACCOUNTS } from '../src/config'
import { canWin } from '../src/lib/dailyPrize'

test('the team\'s own wallets are named as the team\'s, are no pools, and can\'t win the daily prizes', () => {
  const team = Object.entries(KNOWN_ACCOUNTS).filter(([, k]) => k.team)
  assert.deepEqual(team.map(([address, k]) => [address, k.label]), [[CREATOR, 'Creator'], ['32QPUTT3L7CXKRTLCZNM46V6FNO4BPMRECAXDR35JNRKO4SN42U2AAP56M', 'COZMC team']])
  for (const [address, { label }] of Object.entries(KNOWN_ACCOUNTS)) {
    assert.equal(/pool/i.test(label), !team.some(([a]) => a === address) && address !== BONFIRE_ADDRESS, label)
    assert.equal(canWin(address), false, label)
  }
  assert.equal(canWin(DAILY_PRIZES.payer), false)
})
