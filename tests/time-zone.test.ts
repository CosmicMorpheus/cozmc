/* A browser that doesn't know its own time zone ("Etc/Unknown", or none at all): the pages go by UTC, instead of waiting forever. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { playerTimeZone } from '../src/cozmling/celestial/observatory'
import { weekDays } from '../src/starprints/week'

test('a time zone that the browser can’t use itself is taken for UTC, and the week can be worked out in it', () => {
  const real = Intl.DateTimeFormat.prototype.resolvedOptions
  try {
    for (const [says, zone] of [['Etc/Unknown', 'UTC'], [undefined, 'UTC'], ['', 'UTC'], ['Asia/Kolkata', 'Asia/Kolkata']] as const) {
      Intl.DateTimeFormat.prototype.resolvedOptions = function () { return { ...real.call(this), timeZone: says as string } }
      assert.equal(playerTimeZone(), zone, `it says ${says}`); assert.equal(weekDays(Date.UTC(2026, 11, 31), playerTimeZone()).length, 7)
    }
  } finally { Intl.DateTimeFormat.prototype.resolvedOptions = real }
})
