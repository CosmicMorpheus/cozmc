/* SHA3-256 (FIPS 202), written out here so the site needs no extra library for it.
   Slingshot hashes one short message per launch, so clarity matters more than speed.
   tests/slingshot.test.ts checks it against Node's own sha3-256 on hundreds of inputs. */
const MASK = (1n << 64n) - 1n
const ROUND = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
]
/** How far each of the 25 lanes turns, by x + 5y. */
const TURN = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14]
const RATE = 136          // bytes absorbed per block: (1600 - 2 × 256) / 8

const rot = (v: bigint, n: number) => (n ? ((v << BigInt(n)) | (v >> BigInt(64 - n))) & MASK : v)

function permute(a: bigint[]) {
  const c = new Array<bigint>(5), b = new Array<bigint>(25)
  for (const rc of ROUND) {
    for (let x = 0; x < 5; x++) c[x] = a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20]
    for (let x = 0; x < 5; x++) {
      const d = c[(x + 4) % 5] ^ rot(c[(x + 1) % 5], 1)
      for (let y = 0; y < 25; y += 5) a[x + y] ^= d
    }
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) b[y + 5 * ((2 * x + 3 * y) % 5)] = rot(a[x + 5 * y], TURN[x + 5 * y])
    for (let y = 0; y < 25; y += 5) for (let x = 0; x < 5; x++) a[x + y] = b[x + y] ^ (~b[((x + 1) % 5) + y] & MASK & b[((x + 2) % 5) + y])
    a[0] ^= rc
  }
}

export function sha3_256(message: Uint8Array): Uint8Array {
  const padded = new Uint8Array((Math.floor(message.length / RATE) + 1) * RATE)
  padded.set(message)
  padded[message.length] ^= 0x06
  padded[padded.length - 1] ^= 0x80
  const state = new Array<bigint>(25).fill(0n), view = new DataView(padded.buffer)
  for (let at = 0; at < padded.length; at += RATE) {
    for (let i = 0; i < RATE / 8; i++) state[i] ^= view.getBigUint64(at + i * 8, true)
    permute(state)
  }
  const out = new Uint8Array(32), o = new DataView(out.buffer)
  for (let i = 0; i < 4; i++) o.setBigUint64(i * 8, state[i], true)
  return out
}
