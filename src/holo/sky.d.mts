import type { GalaxyDraw } from './design.mjs'
export type SkyName = 'nebula' | 'currents' | 'starlight' | 'aurora' | 'stardust' | 'comets'
export type SkyLevels = Record<SkyName, number>
export const SKY: readonly SkyName[]
export function hasSky(levels: SkyLevels): boolean
export function createSky(win: Window, seed: number): {
  see(c: CanvasRenderingContext2D, o: GalaxyDraw, levels: SkyLevels): void
  draw(c: CanvasRenderingContext2D, o: GalaxyDraw, levels: SkyLevels, still?: number, moving?: boolean): void
  destroy(): void
}
