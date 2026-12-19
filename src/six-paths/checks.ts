/**
 * Checks for the optional contact details in the Lab application.
 * Both fields are optional: an empty one is never checked, so Discord-only applications still go through.
 */

/** Something@domain.tld with no spaces: catches "player@" and "player@mail", not every rule in the standard. */
export function emailLooksRight(value: string): boolean {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value)
}

/** Names that never point at a public page: this computer, home and office networks, and the reserved test names. */
const privateNames = ['localhost', 'local', 'internal', 'intranet', 'lan', 'home', 'corp', 'arpa', 'test', 'invalid', 'example']

/** A public web page: a full http(s) address on a named host, with no login details in it. */
export function publicPage(value: string): boolean {
  let url: URL
  try { url = new URL(value) } catch { return false }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
  if (url.username || url.password) return false
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  // an IPv6 address keeps its brackets in hostname; an IPv4 one ends in a number (the URL parser also turns 2130706433 into 127.0.0.1)
  if (host.startsWith('[') || /\.\d+$/.test(host)) return false
  const labels = host.split('.')
  return labels.length > 1 && labels.every(Boolean) && !privateNames.includes(labels[labels.length - 1])
}
