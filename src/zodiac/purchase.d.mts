import type algosdk from 'algosdk'
/** The terms of the sale: netlify/cozmling/zodiac-sale.json. */
export interface Terms { supply: number; algo: number; payTo: string; issuer: string | null; credit: string; approved: boolean }
export interface Group {
  ref: string; buyer: string; issuer: string; payTo: string; assetId: number; algoMicro: number
  fee: number; minFee: number; firstValid: number; lastValid: number; genesisID: string; genesisHash: Uint8Array
}
export const NOTE: string
export const UNIT: string
export const SIGNS: readonly string[]
export function signName(sign: string): string
export function copyName(sign: string, copy: number): string
export const AT: Readonly<{ accept: 0; pay: 1; send: 2 }>
export const BUYERS: 2
export const ASSET_DEPOSIT: number
export function termsFault(terms: unknown): string | null
export function priceMicro(terms: Terms): number
export function purchaseGroup(sdk: typeof algosdk, group: Group): algosdk.Transaction[]
