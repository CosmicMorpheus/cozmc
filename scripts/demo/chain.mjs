/* The private Algorand network of the demonstration (scripts/demo/zodiac.mjs), and what stands between it and everybody who asks it something:
   - startNetwork(): a network of its own in Docker, from Algorand's own node software. It makes a block for every transaction. It calls itself
     "testnet-v1.0", because the page refuses any other network than the one it was built for; its fingerprint (genesis hash) is its own, so nothing
     signed here is worth anything anywhere else.
   - Chain: sending from throwaway accounts, and reading what really happened.
   - Books: the "indexer" (the searchable history that the site asks), made from the network's own blocks and answering in the form of the real one.
   - gateway(): the one door to the node and the books, for the page and the server alike. The steps use it to let something happen at an exact moment. */
import { execFile, spawnSync } from 'node:child_process'
import http from 'node:http'
import { promisify } from 'node:util'
import algosdk from 'algosdk'
import { decodeMulti } from 'algorand-msgpack'

const run = promisify(execFile), TOKEN = 'a'.repeat(64), IMAGE = 'algorand/algod:latest'
const b64 = bytes => Buffer.from(bytes).toString('base64'), pause = ms => new Promise(done => setTimeout(done, ms))
const enc = text => new TextEncoder().encode(text)

/* ---------------- the network ---------------- */

const TEMPLATE = { Genesis: { NetworkName: 'testnet', VersionModifier: '.0', RewardsPoolBalance: 0, FirstPartKeyRound: 0, LastPartKeyRound: 20000, DevMode: true, Wallets: [{ Name: 'Wallet1', Stake: 100, Online: true }] },
  Nodes: [{ Name: 'data', IsRelay: true, Wallets: [{ Name: 'Wallet1', ParticipationOnly: false }] }] }
const CONFIG = { GossipFanout: 0, EndpointAddress: '0.0.0.0:8080', DNSBootstrapID: '', IncomingConnectionsLimit: 0, Archival: true, EnableDeveloperAPI: true }

/** stops: what to put away at the end (zodiac.mjs). The network is on it before it is there, because it can be stopped while it starts. */
export async function startNetwork(stops) {
  const name = `cozmc-zodiac-demo-${process.pid}`
  let last
  const docker = async (...args) => { try { return (await (last = run('docker', args))).stdout.trim() } catch (e) { throw new Error(`docker ${args[0]} didn't work: ${String(e.stderr || e.message).trim().split('\n').at(-1)}`) } }
  const stop = async () => {
    // stopped while Docker was at work: what it had begun may be there only a moment later
    if (last?.child.exitCode === null) { last.child.kill(); await pause(1500) }
    spawnSync('docker', ['rm', '--force', '--volumes', name], { stdio: 'ignore' })
  }
  stops.push(stop)
  // (the image's own start script gives a private network a fixed name; only that is changed)
  await docker('run', '--detach', '--init', '--name', name, '--publish', '127.0.0.1::8080', '--publish', '127.0.0.1::7833', '--env', `DEMO_TEMPLATE=${JSON.stringify(TEMPLATE)}`, '--env', `DEMO_CONFIG=${JSON.stringify(CONFIG)}`,
    '--env', `TOKEN=${TOKEN}`, '--env', `ADMIN_TOKEN=${TOKEN}`, '--env', `KMD_TOKEN=${TOKEN}`, '--env', 'START_KMD=1', '--env', 'GOSSIP_PORT=10000', '--entrypoint', 'bash', IMAGE, '-c',
    'mkdir -p /etc/algorand && echo "$DEMO_TEMPLATE" > /etc/algorand/template.json && echo "$DEMO_CONFIG" > /etc/algorand/config.json && chmod -R a+r /etc/algorand && sed -i "s/-n dockernet/-n testnet/" /node/run/run.sh && exec /node/run/run.sh')
  try {
    const port = async inside => Number((await docker('port', name, String(inside))).split('\n')[0].split(':').at(-1))
    const nodePort = await port(8080), kmdPort = await port(7833), algod = new algosdk.Algodv2(TOKEN, 'http://127.0.0.1', nodePort)
    let bank, why
    for (const until = Date.now() + 90_000; !bank && Date.now() < until; await pause(400)) try {
      await algod.status().do()
      const kmd = new algosdk.Kmd(TOKEN, 'http://127.0.0.1', kmdPort), wallet = (await kmd.listWallets()).wallets.find(w => w.name === 'unencrypted-default-wallet')
      const handle = (await kmd.initWalletHandle(wallet.id, '')).wallet_handle_token, [address] = (await kmd.listKeys(handle)).addresses
      if (address) bank = { addr: algosdk.Address.fromString(address), sk: (await kmd.exportKey(handle, '', address)).private_key }
    } catch (e) { why = e }
    if (!bank) throw new Error(`the private network didn't start: ${why?.message}\n${await docker('logs', '--tail', '20', name).catch(() => '')}`)
    const version = await algod.versionsCheck().do(), { major, minor, buildNumber } = version.build
    return { algod, bank, url: `http://127.0.0.1:${nodePort}`, about: { software: `Algorand node ${major}.${minor}.${buildNumber}`, image: await docker('image', 'inspect', IMAGE, '--format', '{{.Id}}'), name: version.genesisId, genesisHash: b64(version.genesisHashB64) } }
  } catch (e) { await stop(); throw e }
}

/* ---------------- sending and reading ---------------- */

/** The signed transactions of a group that was sent as one, each by itself. */
const apart = bytes => [...decodeMulti(bytes, { useBigInt64: true })].map(raw => algosdk.msgpackRawEncode(raw))

export class Chain {
  #keys = new Map(); #count = 0
  constructor(algod, bank) { this.algod = algod; this.bank = bank; this.know(bank) }
  know(account) { this.#keys.set(account.addr.toString(), account.sk); return account }
  account() { return this.know(algosdk.generateAccount()) }
  round = async () => Number((await this.algod.status().do()).lastRound)
  params = async () => { const p = await this.algod.getTransactionParams().do(); return { ...p, flatFee: true, fee: 1000n, lastValid: BigInt(p.firstValid) + 200n } }
  /** Signed by each sender, sent as one group, and there when this returns. Gives the first one's id. */
  async send(...txns) {
    if (txns.length > 1) algosdk.assignGroupID(txns)
    await this.algod.sendRawTransaction(txns.map(t => t.signTxn(this.#keys.get(String(t.sender))))).do()
    await algosdk.waitForConfirmation(this.algod, txns[0].txID(), 8)
    return txns[0].txID()
  }
  /** Lets the network's clock go on until this round: one block for each payment of nothing. */
  async until(round) {
    const from = await this.round(), sp = await this.params()
    for (let left = round - from; left > 0; left -= 50) await Promise.all(Array.from({ length: Math.min(50, left) }, () =>
      this.algod.sendRawTransaction(algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: this.bank.addr, receiver: String(this.bank.addr), amount: 0, note: enc(`demo ${++this.#count}`), suggestedParams: { ...sp, lastValid: BigInt(sp.firstValid) + 1000n } }).signTxn(this.bank.sk)).do()))
    while (await this.round() < round) await this.pay(this.bank, this.bank.addr, 0)
  }
  /** (a note of its own, so that two equal transactions are never the same one) */
  pay = async (from, to, microAlgo) => this.send(algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: from.addr, receiver: String(to), amount: microAlgo, note: enc(`demo ${++this.#count}`), suggestedParams: await this.params() }))
  give = async (from, to, asset, amount) => this.send(algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: from.addr, receiver: String(to), assetIndex: asset, amount, note: enc(`demo ${++this.#count}`), suggestedParams: await this.params() }))
  accept = (who, asset) => this.give(who, who.addr, asset, 0)
  /** What an address has, in microALGO; 0 for one that has never had anything. */
  algo = async who => BigInt((await this.algod.accountInformation(String(who)).do()).amount)
  /** How much of an asset an address holds; null: it hasn't accepted it. */
  async holds(who, asset) {
    try { return BigInt((await this.algod.accountAssetInformation(String(who), asset).do()).assetHolding.amount) } catch (e) { if ((e.status ?? e.response?.status) === 404) return null; throw e }
  }
  asset = async id => (await this.algod.getAssetByID(id).do()).params
}

/* ---------------- the books, from the network's own blocks ---------------- */

const some = a => a && String(a) !== algosdk.ALGORAND_ZERO_ADDRESS_STRING ? String(a) : undefined
export class Books {
  #rounds = new Map()
  constructor(algod) { this.algod = algod }
  last = async () => Number((await this.algod.status().do()).lastRound)
  /** Everything in a round, as an indexer writes it down. */
  async round(r) {
    if (!this.#rounds.has(r)) {
      const [{ block }, { blocktxids }] = await Promise.all([this.algod.block(r).do(), this.algod.getBlockTxids(r).do()])
      const size = x => 1 + (x.applyData?.evalDelta?.innerTxns ?? []).reduce((n, inner) => n + size(inner), 0)
      const write = (x, extra) => {
        const t = x.signedTxn.txn, a = t.assetTransfer, p = t.payment, made = x.applyData?.configAsset
        return { ...extra, 'confirmed-round': r, 'round-time': Number(block.header.timestamp), 'tx-type': t.type, sender: String(t.sender), fee: Number(t.fee), 'first-valid': Number(t.firstValid), 'last-valid': Number(t.lastValid),
          ...(t.note?.length && { note: b64(t.note) }), ...(t.group && { group: b64(t.group) }), ...(t.lease && { lease: b64(t.lease) }), ...(some(t.rekeyTo) && { 'rekey-to': some(t.rekeyTo) }),
          ...(p && { 'payment-transaction': { amount: Number(p.amount), receiver: String(p.receiver), 'close-amount': 0, ...(some(p.closeRemainderTo) && { 'close-remainder-to': some(p.closeRemainderTo) }) } }),
          ...(a && { 'asset-transfer-transaction': { amount: Number(a.amount), 'asset-id': Number(a.assetIndex), receiver: String(a.receiver), 'close-amount': Number(x.applyData?.assetClosingAmount ?? 0), ...(some(a.closeRemainderTo) && { 'close-to': some(a.closeRemainderTo) }), ...(some(a.assetSender) && { sender: some(a.assetSender) }) } }),
          ...(made && { 'created-asset-index': Number(made) }), ...(x.applyData?.evalDelta?.innerTxns?.length && { 'inner-txns': x.applyData.evalDelta.innerTxns.map(i => write(i, {})) }) }
      }
      let at = 0
      this.#rounds.set(r, (block.payset ?? []).map((s, i) => { const t = write(s.signedTxn, { id: blocktxids[i], 'intra-round-offset': at }); at += size(s.signedTxn); return t }))
    }
    return this.#rounds.get(r)
  }
  /** Every transaction since the network began. */
  async all() { const all = []; for (let r = 1, last = await this.last(); r <= last; r++) all.push(...await this.round(r)); return all }
  /** Answers one request, as the real indexer's address would: [status, body]. */
  async answer(url) {
    const last = await this.last(), q = url.searchParams, block = /^\/v2\/blocks\/(\d+)$/.exec(url.pathname), one = /^\/v2\/transactions\/([A-Z2-7]{52})$/.exec(url.pathname)
    if (block) {
      const r = Number(block[1]), none = b64(new Uint8Array(32))
      if (r > last) return [404, { message: 'no blocks found' }]
      const { header } = (await this.algod.block(r).do()).block
      return [200, { round: r, timestamp: Number(header.timestamp), 'genesis-hash': b64(header.genesisHash), 'genesis-id': header.genesisID, 'previous-block-hash': none, seed: none, 'transactions-root': none, 'transactions-root-sha256': none }]
    }
    if (one || url.pathname === '/v2/transactions') {
      const id = one?.[1] ?? q.get('txid'), at = q.get('round'), prefix = q.get('note-prefix') && Buffer.from(q.get('note-prefix'), 'base64'), who = q.get('address'), role = q.get('address-role'), found = []
      for (let r = at ? Number(at) : 1; r <= (at ? Math.min(Number(at), last) : last); r++) for (const t of await this.round(r)) {
        if ((id && t.id !== id) || (q.get('tx-type') && t['tx-type'] !== q.get('tx-type'))) continue
        if (prefix && !Buffer.from(t.note ?? '', 'base64').subarray(0, prefix.length).equals(prefix)) continue
        if (who && t.sender !== who && (role === 'sender' || ![t['payment-transaction'], t['asset-transfer-transaction']].some(x => x?.receiver === who))) continue
        found.push(t)
      }
      if (one) return found[0] ? [200, { 'current-round': last, transaction: found[0] }] : [404, { message: 'no transaction found for transaction id' }]
      const from = Number(q.get('next') ?? 0), to = from + Number(q.get('limit') ?? 1000)
      return [200, { 'current-round': last, transactions: found.slice(from, to), ...(to < found.length && { 'next-token': String(to) }) }]
    }
    return [404, { message: 'not part of the demonstration' }]
  }
}

/* ---------------- the door to both ---------------- */

/** What the steps can do at the door: before(group, who) and after(group, who, answer) are told of everything that is sent on to the node, who being 'page' or 'server'. */
export async function gateway(network, books) {
  const hooks = { before: null, after: null }
  /** One request for a node or an indexer, answered: { status, type, body }. */
  async function answer(kind, method, path, body, who) {
    if (kind === 'indexer') { const [status, json] = await books.answer(new URL(path, 'http://x')); return { status, type: 'application/json', body: Buffer.from(JSON.stringify(json)) } }
    const sent = method === 'POST' && path === '/v2/transactions' ? apart(body).map(t => algosdk.decodeSignedTransaction(t).txn).map(t => ({ id: t.txID(), sender: String(t.sender), type: t.type, note: Buffer.from(t.note ?? []).toString() })) : null
    if (sent) await hooks.before?.(sent, who)
    const r = await fetch(network.url + path, { method, headers: { 'X-Algo-API-Token': TOKEN, ...(body?.length && { 'content-type': 'application/x-binary' }) }, ...(body?.length && { body }) })
    const reply = { status: r.status, type: r.headers.get('content-type') ?? 'application/json', body: Buffer.from(await r.arrayBuffer()) }
    if (sent) await hooks.after?.(sent, who, reply)
    return reply
  }
  // the server's way in: it is another process
  const door = http.createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const [, kind, path] = /^\/(node|indexer)(\/.*)$/.exec(req.url) ?? []
    try { const a = await answer(kind, req.method, path, Buffer.concat(chunks), 'server'); res.writeHead(a.status, { 'content-type': a.type }).end(a.body) } catch (e) { res.writeHead(502).end(String(e?.message)) }
  })
  await new Promise(done => door.listen(0, '127.0.0.1', done))
  return { answer, hooks, url: `http://127.0.0.1:${door.address().port}`, stop: () => { door.closeAllConnections(); door.close() } }
}
