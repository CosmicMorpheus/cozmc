import { type CreatePart, cellY, WELL } from './contract'

/* SKELETON (builder 2 replaces it): light and dust. For now only the shared lamp: red in danger, white on finished lines. */
export const createFx: CreatePart = () => ({
  update(f, w) {
    if (f.s.clearing.length) w.light(2, WELL.x + WELL.w / 2, cellY(f.s.clearing[0]), 14, f.s.clearing.length === 4 ? '#ffe27a' : '#d4ffc4', 900 * (1 - f.wipe))
    else if (f.danger) w.light(1, WELL.x + WELL.w / 2, cellY(4), 18, '#ff2d2d', f.calm ? 500 : 400 + 200 * Math.sin(f.now / 240))
  },
  showAll() {},
  dispose() {},
})
