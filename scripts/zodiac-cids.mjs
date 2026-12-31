/* The addresses that the twelve pictures of the Zodiac editions have on IPFS (docs/zodiac-go-live.md). An address is made from the bytes of the file, so it can be worked out here, without
   the network: nobody can give us one that belongs to another picture without its being noticed.
     node scripts/zodiac-cids.mjs                 the addresses that each picture can have
     node scripts/zodiac-cids.mjs check           does zodiac-ipfs.json name the right one for each? (tests/zodiac-cids.test.ts asks the same)
   Pinning services cut a file into pieces before they store it, not all in the same way, so one picture can have several addresses. These are the usual ones: pieces of 256 KiB or 1 MiB,
   and the older form (Qm…) or the newer (bafy…, bafk…). */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const KIB = 1024, RAW = 0x55, DAG_PB = 0x70
const sha256 = bytes => Buffer.concat([Buffer.from([0x12, 0x20]), createHash('sha256').update(bytes).digest()])   // as a multihash
const varint = n => { const out = []; let v = BigInt(n); do { const b = Number(v & 0x7fn); v >>= 7n; out.push(v ? b | 0x80 : b) } while (v); return Buffer.from(out) }
/** A field of a protocol buffer: a number, or bytes with their length. */
const number = (field, n) => Buffer.concat([varint(field << 3), varint(n)]), bytes = (field, b) => Buffer.concat([varint(field << 3 | 2), varint(b.length), b])
/** A file or a piece of one, as IPFS describes it (UnixFS): what it holds itself, how long it is, and how long each of its pieces is. */
const unixfs = ({ data, size, pieces = [] }) => Buffer.concat([number(1, 2), ...(data ? [bytes(2, data)] : []), number(3, size), ...pieces.map(n => number(4, n))])
/** A node: its links first, then what it says itself (dag-pb). */
const node = (links, data) => Buffer.concat([...links.map(l => bytes(2, Buffer.concat([bytes(1, l.cid), bytes(2, Buffer.alloc(0)), number(3, l.size)]))), bytes(1, data)])
const base32 = b => { let bits = 0, v = 0, out = ''; for (const x of b) { v = v << 8 | x; bits += 8; while (bits >= 5) { out += 'abcdefghijklmnopqrstuvwxyz234567'[v >> bits - 5 & 31]; bits -= 5; v &= (1 << bits) - 1 } } return bits ? out + 'abcdefghijklmnopqrstuvwxyz234567'[v << 5 - bits & 31] : out }
const base58 = b => { let n = BigInt(`0x${b.toString('hex')}`), out = ''; while (n) { out = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n % 58n)] + out; n /= 58n } return out }
const v1 = (codec, hash) => Buffer.concat([Buffer.from([1, codec]), hash])

/** The address of a file cut into pieces of so many bytes. raw: the pieces are stored as they are; old: the address in its older form, whose pieces are described each. */
export function cidOf(file, { piece, raw, old }) {
  const cuts = Array.from({ length: Math.ceil(file.length / piece) }, (_, i) => file.subarray(i * piece, (i + 1) * piece))
  if (cuts.length > 174) throw new Error('a picture this large would need more than one layer')
  const leaves = cuts.map(data => { const stored = raw ? data : node([], unixfs({ data, size: data.length })), hash = sha256(stored); return { cid: raw ? v1(RAW, hash) : old ? hash : v1(DAG_PB, hash), size: stored.length, length: data.length } })
  if (leaves.length === 1) return old && !raw ? base58(leaves[0].cid) : `b${base32(leaves[0].cid)}`
  const hash = sha256(node(leaves, unixfs({ size: file.length, pieces: leaves.map(l => l.length) })))
  return old ? base58(hash) : `b${base32(v1(DAG_PB, hash))}`
}
const WAYS = [256 * KIB, 1024 * KIB].flatMap(piece => [{ piece, raw: true, old: false }, { piece, raw: false, old: false }, { piece, raw: false, old: true }, { piece, raw: true, old: true }])
/** Every usual address of a file, each once. */
export const cidsOf = file => [...new Set(WAYS.map(way => cidOf(file, way)))]

const at = path => new URL(`../${path}`, import.meta.url)
export const picture = sign => readFileSync(at(`public/nft/zodiac/${sign}.webp`))
/** What is wrong with the addresses given: { sign: words }. An empty one isn't wrong, only missing. */
export const wrongPins = pins => Object.fromEntries(Object.entries(pins).flatMap(([sign, cid]) => cid === null || cidsOf(picture(sign)).includes(cid) ? [] : [[sign, `${cid} isn't an address of ${sign}.webp`]]))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pins = JSON.parse(readFileSync(at('netlify/cozmling/zodiac-ipfs.json'), 'utf8'))
  if (process.argv[2] === 'check') {
    const wrong = wrongPins(pins), missing = Object.keys(pins).filter(sign => pins[sign] === null)
    for (const why of Object.values(wrong)) console.error(`WRONG: ${why}`)
    console.log(missing.length ? `Still missing: ${missing.join(', ')}` : Object.keys(wrong).length ? '' : 'All twelve are there, and each belongs to its picture.')
    if (Object.keys(wrong).length || missing.length) process.exitCode = 1
  } else for (const sign of Object.keys(pins)) console.log(`${sign.padEnd(12)} ${cidsOf(picture(sign)).join('\n             ')}`)
}
