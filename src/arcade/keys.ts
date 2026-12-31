/* Whether a key press belongs to someone typing or using the page, not to the game. The games listen to the
   whole window (so a run keeps its controls wherever focus drifts), which means they must step aside when a
   visitor types into the site search or any other field, uses a menu or dialog, or presses a shortcut such
   as Ctrl+S. */
type KeyTarget = { tagName?: string; isContentEditable?: boolean; closest?: (selector: string) => unknown }

const AWAY = '[role="dialog"], .modal, .site-menu__panel'

export function notForTheGame(e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true
  const target = e.target as KeyTarget | null
  if (!target) return false
  const tag = target.tagName?.toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return true
  return Boolean(target.closest?.(AWAY))
}

/** What the round touch pad sends as the thumb moves: { x, y }, each -1 to 1 from its middle (y is down, as on the screen). */
export const STICK_EVENT = 'cozmc-stick'
/** Touch input was interrupted. Unlike a deliberate release, this must not fire the laser. */
export const FIRE_CANCEL_EVENT = 'cozmc-fire-cancel'
/** How hard one direction of a stick steers: nothing near the middle, gentle for a small tilt, all of it from about 70%
 * out, so a stick pushed into a corner goes as fast both ways as two held keys. */
export function tilt(v: number): number {
  const k = Math.min(1, Math.max(0, (Math.abs(v) - 0.12) / 0.56))
  return Math.sign(v) * Math.pow(k, 1.35) || 0
}
