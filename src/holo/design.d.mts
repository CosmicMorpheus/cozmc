export interface Glow { x: number; y: number; radius: number; color: string }
import type { SkyLevels, SkyName } from './sky.mjs'
export interface Design extends SkyLevels { foil: number; sparkle: number; pulse: number; tilt: number; speed: number; glows: Glow[]; eyes: EyeGlow }
export interface EyeGlow { color: string; power: number; size: number }
/** An eye on an artwork: its middle x and y, its two half axes, in parts of the picture's side, and how it is turned (radians). */
export type Eye = [x: number, y: number, a: number, b: number, turn: number]
export type ControlName = 'foil' | 'sparkle' | 'pulse' | 'tilt' | 'speed' | SkyName
export const CONTROLS: Readonly<Record<ControlName, Readonly<{ min: number; max: number; start: number }>>>
export const EYES: Readonly<{ power: Readonly<{ min: number; max: number; start: number }>; size: Readonly<{ min: number; max: number; start: number }>; startColor: string }>
export const MAX_GLOWS: number
export const GLOW: Readonly<{ minRadius: number; maxRadius: number; startRadius: number; startColor: string }>
export function startingDesign(): Design
export function readDesign(value: unknown): Design | null
export function designText(design: Design): string
export function sameDesign(a: Design, b: Design): boolean
export function cardSettings(design: Design, eyes?: readonly Eye[]): Record<string, unknown>
export function firstLayer(design: Design): number
export function secondLayer(design: Design): number
export function skyLevels(design: Design): SkyLevels
/** What the renderer gives its galaxy to draw with. */
export interface GalaxyDraw { x?: number; y?: number; time: number; foil: number; stars: number; art: { x: number; y: number; size: number } }
export interface Layer { seed: number; amount(): number; stars?(): number; under?(c: CanvasRenderingContext2D, o: GalaxyDraw): void; over?(c: CanvasRenderingContext2D, o: GalaxyDraw): void; destroy?(): void }
export function addSecondLayer(win: any, layer: (seed: number) => Layer | null): void
export function stillAt(design: Design): number
export function comesAndGoes(design: Design): boolean
