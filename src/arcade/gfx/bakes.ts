import { DataTexture, LinearFilter, RepeatWrapping } from 'three'
import type { BakeDetails, Baked, Detail } from './contract'

/* STUB (Part C replaces this file): one flat pixel for every map, so materials already compile with their maps on. */
const pixel = (r: number, g: number, b: number) => {
  const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = t.minFilter = LinearFilter; t.needsUpdate = true
  return t
}
export const bakeDetails: BakeDetails = () => {
  const one = (): Baked => ({ normal: pixel(128, 128, 255), orm: pixel(255, 255, 255) })
  const all = {} as Record<Detail, Baked>
  for (const d of ['soil', 'rock', 'fabric', 'metal', 'foil', 'skin', 'bark'] as const) all[d] = one()
  return all
}
