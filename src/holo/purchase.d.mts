export type HoloTerms = { algo: number; payTo: string; issuer: string | null; manager: string; credit: string; approved: boolean }
export const NOTE: string
export const UNIT: string
export function cardName(sign: string, copy: number): string
export const AT: Readonly<{ accept: 0; pay: 1; hold: 2; send: 3 }>
export const BUYERS: 3
export const ASSET_DEPOSIT: number
export function termsFault(terms: unknown): string | null
export function priceMicro(terms: { algo: number }): number
export function purchaseGroup(algosdk: typeof import('algosdk') | typeof import('algosdk').default, purchase: { ref: string; buyer: string; issuer: string; payTo: string; assetId: number; copyId: number; algoMicro: number
  fee: number; minFee: number; firstValid: number; lastValid: number; genesisID?: string; genesisHash?: Uint8Array }): import('algosdk').Transaction[]
