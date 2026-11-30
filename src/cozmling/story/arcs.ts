/* Every Story Mode arc the director may choose from, in the order it considers new ones: the opening story
   for Sprouts first (The First Familiar Thing), then The Fading Starflower for Cadets and older. */
import type { Arc } from './arc'
import { FIRST_FAMILIAR } from './firstFamiliar'
import { STARFLOWER } from './starflower'

export const STORY_ARCS: Arc[] = [FIRST_FAMILIAR, STARFLOWER]
