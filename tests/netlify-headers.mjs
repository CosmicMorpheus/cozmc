/* The headers Netlify adds to each path, read from netlify.toml with Netlify's own parser (@netlify/headers-parser,
   the one its build uses), for the local stand-ins for Netlify in tests/headers.browser.mjs and tests/move-e2e.mjs.
   The stand-ins add them to the site's files; the functions (/api/...) answer with their own headers. */
import { parseAllHeaders } from '@netlify/headers-parser'
import { fileURLToPath } from 'node:url'

const { headers: rules, errors } = await parseAllHeaders({ netlifyConfigPath: fileURLToPath(new URL('../netlify.toml', import.meta.url)), minimal: false })
if (errors.length) throw new Error(`netlify.toml's [[headers]] don't parse:\n${errors.map(e => e.message).join('\n')}`)

/** Every header the netlify.toml rules matching `pathname` set, by lower-case name. With `enforce`, the
    Content-Security-Policy that Netlify only reports (…-Report-Only) is sent as the real one, so a test sees
    whatever the policy would block. */
export function netlifyHeaders(pathname, { enforce = false } = {}) {
  const out = {}
  for (const rule of rules) {
    if (!rule.forRegExp.test(pathname)) continue
    for (const [name, value] of Object.entries(rule.values)) {
      const key = name.toLowerCase()
      // Netlify's way of combining two rules' values for one header isn't something these tests should guess
      if (key in out) throw new Error(`two [[headers]] rules in netlify.toml set ${name} for ${pathname}`)
      out[key] = value
    }
  }
  if (enforce && out['content-security-policy-report-only']) {
    out['content-security-policy'] = out['content-security-policy-report-only']
    delete out['content-security-policy-report-only']
  }
  return out
}
