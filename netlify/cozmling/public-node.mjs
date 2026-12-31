/* How the site's functions ask Algorand's public node and indexer (Nodely's free service, formerly AlgoNode): with some patience, and under a name of their own (31 Dec 2026).

   - Whoever asks too much at once is refused (429), counted by address. A function has no address of its own: the functions of many sites go out by the same ones. So a quiet site can be refused as
     well, and a moment later it isn't. What was refused so wasn't looked at, and is asked again after a short wait of a random length, also a transaction that is sent.
   - The day's free quota (403 until 00:00 UTC) isn't helped by asking again: that is passed on at once. It is counted by address, by site, or by the name that a program gives itself. Node.js calls
     itself "node" wherever it runs, so this asks under another name.
   - If the site ever has a paid plan there (nodely.io/pricing), COZMC_NODELY_TOKEN is its key: a secret on Netlify, scope Functions. It goes to the service's own addresses only. With a wrong key
     everything is refused (403), so look at the site after setting it. What visitors' browsers ask is recognised by the site's name instead, and never carries a key. */
import algosdk from 'algosdk'

const NAME = 'algorand-site-functions/1.0'
/** How often a question is asked in all, and how long the first wait is at the longest, in ms: each is twice as long as the one before. (0.4 s, 0.8 s, 1.6 s: within the 5 seconds that the callers give it.) */
const TRIES = 4, WAIT_MS = 400

/** The key of the site's own plan, for the service's addresses, if there is one. */
const key = url => process.env.COZMC_NODELY_TOKEN?.trim() && /(^|\.)(algonode\.cloud|nodely\.(dev|io))$/.test(new URL(url).hostname) ? { 'X-API-Key': process.env.COZMC_NODELY_TOKEN.trim() } : {}

/** fetch, asked again while the answer is "too much at once". signal: for all of it together. */
export async function askPatiently(url, { headers, ...init } = {}) {
  for (let n = 1; ; n++) {
    const answer = await fetch(url, { ...init, headers: { 'User-Agent': NAME, ...key(url), ...headers } })
    if (answer.status !== 429 || n === TRIES) return answer
    await answer.arrayBuffer().catch(() => {})
    await new Promise(done => setTimeout(done, WAIT_MS * 2 ** (n - 1) * (0.5 + Math.random() / 2)))
    init.signal?.throwIfAborted()
  }
}

/** What algosdk asks through: its own way (urlTokenBaseHTTPClient), with askPatiently. An answer other than 2xx is thrown, with what the node said about it. */
function asking(base) {
  const ask = method => async (path, { data, query, headers }) => {
    const url = new URL(`.${path.startsWith('/') ? '' : '/'}${path}`, `${base}/`)
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, String(value))
    const answer = await askPatiently(url, { method, headers, body: data }), body = new Uint8Array(await answer.arrayBuffer()), response = { body, status: answer.status, headers: Object.fromEntries(answer.headers) }
    if (answer.ok) return response
    let why = ''
    try { why = JSON.parse(new TextDecoder().decode(body)).message ?? '' } catch { /* it didn't say */ }
    throw Object.assign(new Error(`Network request error. Received status ${answer.status} (${answer.statusText})${why && `: ${why}`}`), { response })
  }
  const [get, post, del] = ['GET', 'POST', 'DELETE'].map(ask)
  return { get: (path, query, headers) => get(path, { query, headers }), post: (path, data, query, headers) => post(path, { data, query, headers }), delete: (path, data, query, headers) => del(path, { data, query, headers }) }
}
/** The node and the indexer of a network (mint.mjs, MAINNET or TESTNET), as algosdk's clients. */
export const publicNode = net => ({ algod: new algosdk.Algodv2(asking(net.algod)), indexer: new algosdk.Indexer(asking(net.indexer)) })
