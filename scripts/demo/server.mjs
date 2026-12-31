/* The site's own functions (netlify/functions), running in a process of their own for the demonstration, so that it can be
   killed like any real one: node scripts/demo/server.mjs <folder with the built functions> <address of the site> <name>...
   zodiac.mjs starts it. Each function is reached at the path it names itself (its config), as on Netlify.

   Its way out is closed: what the functions ask of Algorand's public addresses goes to the private network instead, and
   anything else is refused. */
import http from 'node:http'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const [folder, site, ...names] = process.argv.slice(2), door = process.env.DEMO_GATEWAY, real = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const asked = input instanceof Request ? input.url : String(input), url = new URL(asked), again = to => input instanceof Request ? real(new Request(to, input), init) : real(to, init)
  if (url.host === 'testnet-api.algonode.cloud') return again(`${door}/node${url.pathname}${url.search}`)
  if (url.host === 'testnet-idx.algonode.cloud') return again(`${door}/indexer${url.pathname}${url.search}`)
  // signing in asks MainNet's node one thing: may another key sign for this account? Here the private network says it
  if (url.host === 'mainnet-api.algonode.cloud' && /^\/v2\/accounts\/[A-Z2-7]{58}$/.test(url.pathname)) return again(`${door}/node${url.pathname}${url.search}`)
  if (url.origin === site) return real(input, init)
  throw new Error(`the demonstration's server has no way to ${url.host}`)
}

const functions = await Promise.all(names.map(async name => {
  const { default: run, config } = await import(pathToFileURL(join(folder, `${name}.mjs`)))
  return { name, run, path: config.path && new RegExp(`^${config.path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`) }
}))
const server = http.createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const url = new URL(req.url, site), found = functions.find(f => f.path?.test(url.pathname))
  try {
    if (!found) return res.writeHead(404).end()
    const headers = new Headers()
    for (let i = 0; i < req.rawHeaders.length; i += 2) if (!/^(host|connection|content-length|transfer-encoding)$/i.test(req.rawHeaders[i])) headers.append(req.rawHeaders[i], req.rawHeaders[i + 1])
    const answer = await found.run(new Request(url, { method: req.method, headers, ...(chunks.length && { body: Buffer.concat(chunks) }) }), { deploy: { context: process.env.CONTEXT }, site: { id: process.env.SITE_ID }, params: { ...found.path.exec(url.pathname).groups } })
    const out = Object.fromEntries(answer.headers), cookies = answer.headers.getSetCookie()
    if (cookies.length) out['set-cookie'] = cookies
    res.writeHead(answer.status, out).end(Buffer.from(await answer.arrayBuffer()))
  } catch (e) { console.error(`${found?.name}: ${e?.stack ?? e}`); res.writeHead(500).end() }
})
server.listen(0, '127.0.0.1', () => process.send({ ready: server.address().port }))
/** The watch has no address: Netlify starts it by the clock, the demonstration by a message. */
process.on('message', async ({ start }) => {
  try { await functions.find(f => f.name === start).run() } catch (e) { console.error(`${start}: ${e?.stack ?? e}`) }
  process.send({ done: start })
})
process.on('disconnect', () => process.exit())
