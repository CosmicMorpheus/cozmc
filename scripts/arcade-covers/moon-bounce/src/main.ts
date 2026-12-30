import { createStudio, type Studio } from './studio'
import type { Scene } from './studio'
const scenes = import.meta.glob<{ default: Scene }>('./scenes/*.ts', { eager: true })
let studio: Studio
/** render.mjs calls these three. */
export async function open(name: string, o: Record<string, unknown>) { const s = scenes[`./scenes/${name}.ts`]; if (!s) throw new Error(`no scene ${name}: ${Object.keys(scenes)}`); studio = await createStudio(s.default, o as never) }
export const frame = (i: number) => studio.frame(i)
export const finish = () => studio.finish()
