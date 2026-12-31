export interface Glow { x: number; y: number; radius: number; color: string }
export type Finish = 'galaxy' | 'gold' | 'prism' | 'ice'
export type Coverage = 'auto' | 'frame' | 'full' | 'brush'
export type SkyMode = 'behind' | 'over'
/** A foil brush stroke: erase or paint, its size in % of the artwork's width, and its path x, y, x, y… from 0 to 1. */
export interface Stroke { erase: boolean; size: number; path: number[] }
export interface Design { foil: number; sparkle: number; pulse: number; tilt: number; speed: number; glows: Glow[]; eyes: EyeGlow
  angle: number; sweep: number; nebula: number; twinkle: number; energy: number; flow: number; aurora: number; stardust: number; comets: number
  finish: Finish; coverage: Coverage; skyMode: SkyMode; strokes: Stroke[] }
export interface EyeGlow { color: string; power: number; size: number }
/** An eye on an artwork: its middle x and y, its two half axes, in parts of the picture's side, and how it is turned (radians). */
export type Eye = [x: number, y: number, a: number, b: number, turn: number]
export type ControlName = 'foil' | 'sparkle' | 'pulse' | 'tilt' | 'speed' | 'angle' | 'sweep' | 'nebula' | 'twinkle' | 'energy' | 'flow' | 'aurora' | 'stardust' | 'comets'
export const CONTROLS: Readonly<Record<ControlName, Readonly<{ min: number; max: number; start: number }>>>
export const EYES: Readonly<{ power: Readonly<{ min: number; max: number; start: number }>; size: Readonly<{ min: number; max: number; start: number }>; startColor: string }>
export const MODES: Readonly<{ finish: Readonly<{ options: readonly Finish[]; start: Finish }>; coverage: Readonly<{ options: readonly Coverage[]; start: Coverage }>; skyMode: Readonly<{ options: readonly SkyMode[]; start: SkyMode }> }>
export const STROKES: Readonly<{ most: number; numbers: number; minSize: number; maxSize: number }>
export const MAX_GLOWS: number
export const GLOW: Readonly<{ minRadius: number; maxRadius: number; startRadius: number; startColor: string }>
export function startingDesign(): Design
export function readDesign(value: unknown): Design | null
export function designText(design: Design): string
export function sameDesign(a: Design, b: Design): boolean
export function cardSettings(design: Design, eyes?: readonly Eye[]): Record<string, unknown>
export function secondLayer(design: Design): number
export function addSecondLayer(win: any, layer: (seed: number) => { seed: number; amount(): number } | null): void
export function stillAt(design: Design): number
