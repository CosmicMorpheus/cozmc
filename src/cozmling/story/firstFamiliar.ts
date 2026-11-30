/* ============================================================
   THE FIRST FAMILIAR THING: a three-visit opening story for a Sprout or older Cozmling.

   Original COZMC story (story return of November 30, 2026, reviewed by Bex; approved by Mark, November 30, 2026).
   Pip is the friend and Alder the lamplighter of the earlier stories, given names here.

   Visit 1, Room Beside the Log: Pip is gathering moss by the mossy log and wants something on its bare
     ledge that says hello. A pebble face, a greeting tune, or a picture (PEBBLES, TUNE, DRAWING).
   Visit 2, What the Light Finds: whichever was made comes back; Alder lights the lanterns and a leaf's
     shadow stretches over the log. Look from the other side, name it, or listen (VIEW, NAME, LISTEN).
   Visit 3, A Place to Know: both earlier choices come back; three endings, then a shared scene at the nest.
   3 x 3 x 3 = 27 routes, every one complete.

   The world's rule: the evening lantern route happens whatever anyone does; the Grove settles toward
   night and the stream keeps flowing. The pebble face rests on the log's sheltered ledge; the drawing is
   tucked in the dry hollow under it; the tune is remembered by Pip and the Cozmling. No choice changes
   needs, growth, rewards, scores or tokens, and nothing here is an item or a decoration.
   A later visit comes on the next day the player reads it, after any time away, with no catch-up
   message, countdown or "Pip has been waiting".
   ============================================================ */
import type { Arc, Line, SceneCtx } from './arc'

type First = 'pebbles' | 'tune' | 'drawing'
type Second = 'view' | 'name' | 'listen'
const first = (c: SceneCtx) => (c.arc?.branch ?? null) as First | null
const second = (c: SceneCtx) => (c.arc?.visits[1]?.choice ?? null) as Second | null
const atVisit = (n: number) => (a: { visits: unknown[]; finished: string | null } | null) => !!a && !a.finished && a.visits.length === n

/* ---------------- what comes back from the first and second choices ---------------- */

const FIRST_AGAIN: Record<First, string[]> = {
  pebbles: [
    'The pebble face is still on its sheltered ledge. It looks no less serious.',
    '“More pebbles to think about?” Pip asks.',
    '{name} looks at it. “Probably.”',
  ],
  tune: [
    '{name} offers the two-note greeting.',
    'Pip answers. Two notes, then the extra one.',
    '“Still coming along,” Pip says.',
    '{name} had remembered it that way.',
  ],
  drawing: [
    'Pip takes the paper from the dry hollow and opens it carefully beside {name}.',
    'The crooked mushroom is smiling at the empty space.',
    '“Still keeping its secret,” Pip says.',
    '{name} smooths the paper before they tuck it away again.',
  ],
}
const FIRST_LAST: Record<First, string[]> = {
  pebbles: [
    'The pebble face looks up from its sheltered ledge.',
    '{name} studies its long, flat brow.',
    '“Still thinking.”',
    '“Big subject,” Pip says. “Pebbles.”',
  ],
  tune: [
    '{name} sings the two-note greeting.',
    'Pip’s answer comes at once, extra note and all.',
    'This time, {name} joins in on the third.',
  ],
  drawing: [
    '{name} brings the picture out of the dry hollow. The mushroom still has its crooked cap and tiny smile.',
    '“May I add something?” Pip asks.',
    '{name} moves the charcoal closer.',
    'In the empty space, Pip draws another mushroom. Its cap leans the other way.',
    'They set the picture between them. The two crooked caps lean toward each other.',
    'After a quiet look, {name} folds the paper carefully and tucks it back into the dry hollow.',
  ],
}
const SECOND_LAST: Record<Second, string[]> = {
  view: [
    'Pip glances around the log.',
    '“The boat was on that side, wasn’t it?”',
    '{name} follows the glance. It remembers the small shape on the bark, and how different the same leaf had looked.',
  ],
  name: [
    'Pip spots the leaf above the lantern hook.',
    '“The Very Small Giant,” Pip says.',
    '{name} remembers the long shadow folding into a shape like an old sock.',
    '“Still thinking about that giant,” it says.',
  ],
  listen: [
    'For a moment they listen toward the stream.',
    '{name} remembers the water curling over the smooth stone.',
    'Pip gives a little popping sound. It is a poor copy of the stream’s, which makes it funnier.',
  ],
}
const again = (c: SceneCtx): Line[] => { const f = first(c); return f ? FIRST_AGAIN[f] : [] }
const last = (c: SceneCtx): Line[] => { const f = first(c), s = second(c); return [...(f ? FIRST_LAST[f] : []), ...(s ? SECOND_LAST[s] : [])] }

export const FIRST_FAMILIAR: Arc = {
  id: 'first-familiar-thing',
  version: '1',
  status: 'approved',
  title: 'The First Familiar Thing',
  minStage: 'sprout',
  visits: 3,
  stop: 'The lanterns are lit. {name} and Pip take the path home.',
  closing: 'Beyond the trees, the stream goes on talking. This time, {name} knows where the sound belongs.',
  finale: [
    'At its nest, {name} settles into the soft hollow. Pip sits nearby for a little while, turning a stray piece of moss into a small, untidy ball.',
    { voice: 'resting' },
  ],
  picture: c => ({ scene: 'log', creation: first(c) ?? 'none' }),
  scenes: [
    /* ---------------- visit 1 ---------------- */
    {
      id: 'room-beside-the-log',
      title: 'Room Beside the Log',
      when: a => a === null,
      lines: () => [
        'The nest is soft. The clearing beyond it is enormous.',
        'At its edge, {name} pauses. It thinks of the companion who welcomed it from its egg. Then it looks out toward the trees.',
        'The Grove clicks and rustles. Water talks somewhere out of sight. Under the pines, the mushrooms have begun to glow.',
        'There is rather a lot of world.',
        'A piece of moss lands on the path.',
        'Then another.',
        'Beside the mossy log, Pip is gathering the fallen pieces into a bundle. Each time Pip adds one, another slips out.',
        '“Nearly finished,” Pip says.',
        'Another piece falls.',
        '{name} makes a small sound. Pip looks up.',
        '“Hello,” Pip says.',
        'Pip moves the bundle aside.',
        '“There’s room here.”',
        '{name} settles beside the log. A smooth ledge runs along its front. Beneath it is a dry little hollow, just big enough for Pip’s paper and stub of charcoal.',
        'Down the path, Alder lights a lantern. Its glow reaches the edge of the clearing.',
        'Pip looks at the bare ledge.',
        '“I’ve been trying to think of something to put there. Something that says hello.”',
        'The moss bundle sags between them.',
        '“Moss is very comfortable,” Pip adds. “But it isn’t much of a conversation.”',
      ],
      prompt: 'What might {name} try?',
      choices: () => [
        {
          id: 'pebbles', label: 'Make a funny face from pebbles.',
          effects: () => [
            { do: 'start', arc: 'first-familiar-thing' }, { do: 'branch', arc: 'first-familiar-thing', branch: 'pebbles' },
            { do: 'place', object: 'pebble-face', at: 'log-ledge' },
            { do: 'observe', fact: 'pebble-face', who: 'cozmling' }, { do: 'observe', fact: 'pebble-face', who: 'friend' },
          ],
          outcome: () => [
            '{name} finds two round pebbles beside the log. A long, flat one fits above them.',
            'The face on the ledge looks very serious.',
            'Pip studies it.',
            '“What is it thinking about?”',
            '{name} considers the face.',
            '“Pebbles.”',
            'Pip laughs so suddenly that the moss bundle comes apart.',
            'They leave the face on its sheltered ledge. Pip gathers the moss again. The face watches, deeply concerned about pebbles.',
            { voice: 'small-win' },
          ],
        },
        {
          id: 'tune', label: 'Invent a little greeting tune.',
          effects: () => [
            { do: 'start', arc: 'first-familiar-thing' }, { do: 'branch', arc: 'first-familiar-thing', branch: 'tune' },
            { do: 'observe', fact: 'greeting-tune', who: 'cozmling' }, { do: 'observe', fact: 'greeting-tune', who: 'friend' },
          ],
          outcome: () => [
            '{name} tries two notes. The first rises. The second falls.',
            'It sounds like a small question.',
            'Pip answers with the same two notes. Then a third slips out.',
            'They both stop.',
            'Pip tries again.',
            'Three notes.',
            '“That last one keeps coming along,” Pip says.',
            '{name} tries its two notes once more. Pip answers with three.',
            'This time, neither of them stops to fix it.',
            { voice: 'small-win' },
          ],
        },
        {
          id: 'drawing', label: 'Begin a picture for the little corner.',
          effects: () => [
            { do: 'start', arc: 'first-familiar-thing' }, { do: 'branch', arc: 'first-familiar-thing', branch: 'drawing' },
            { do: 'place', object: 'mushroom-drawing', at: 'log-hollow' },
            { do: 'observe', fact: 'mushroom-drawing', who: 'cozmling' }, { do: 'observe', fact: 'mushroom-drawing', who: 'friend' },
          ],
          outcome: () => [
            'Pip brings the paper and charcoal out of the dry hollow.',
            '{name} draws the log, the path, and a mushroom with a crooked cap.',
            'Pip leans closer.',
            '“That one looks as if it knows a secret.”',
            '{name} adds a tiny smile to the mushroom.',
            '“Definitely,” Pip says.',
            'There is still a little space beside it.',
            '“Room for another idea,” says {name}.',
            'They look at the picture together before tucking it safely into the dry hollow.',
            { voice: 'small-win' },
          ],
        },
      ],
    },

    /* ---------------- visit 2 ---------------- */
    {
      id: 'what-the-light-finds',
      title: 'What the Light Finds',
      when: atVisit(1),
      lines: c => [
        'The path is cool beneath the pines. Near the log, a mushroom glows through a fold of moss.',
        'Pip is there, turning a loose bundle of moss until it balances.',
        '“Much better,” Pip says.',
        'A piece drops onto the path.',
        '{name} settles nearby.',
        ...again(c),
        'Alder comes along the path with the evening lanterns.',
        'Alder lights one lantern. Then the next.',
        'Across the log, a shadow stretches out. It has a long neck, a round middle, and far too many elbows.',
        'Pip stops fussing with the moss.',
        'The shadow nods.',
        '{name} looks up.',
        'A leaf hangs above the lantern. The breeze turns it. The long neck becomes a crooked hat.',
        { voice: 'noticing' },
        '“That leaf does a lot of work,” Pip says.',
        'Alder follows their gaze.',
        '“And it never carries a lantern.”',
        'Alder moves on to the next light. The leaf turns again.',
      ],
      prompt: 'How might {name} enjoy the evening?',
      choices: () => [
        {
          id: 'view', label: 'Look from the other side of the log.',
          effects: () => [{ do: 'observe', fact: 'boat-shadow', who: 'cozmling' }, { do: 'observe', fact: 'boat-shadow', who: 'friend' }],
          outcome: () => [
            '{name} and Pip follow the dry path around the log.',
            'From this side, the lantern shines through a gap in the leaves. A small, boat-shaped shadow rests on the bark.',
            'Pip looks back toward their old spot, then at the boat.',
            '“Same leaf?”',
            '{name} nods.',
            'They try a few places along the path. The boat becomes a spoon, then something neither of them can name.',
            'Pip settles on the moss. “I liked the boat,” Pip says.',
            '{name} looks back toward the other side of the log.',
          ],
        },
        {
          id: 'name', label: 'Give the shadow an unlikely name.',
          effects: () => [{ do: 'observe', fact: 'very-small-giant', who: 'cozmling' }, { do: 'observe', fact: 'very-small-giant', who: 'friend' }],
          outcome: () => [
            '{name} watches the long shape spread across the bark.',
            '“The Very Small Giant,” it says.',
            'Pip looks at the log. Then at the leaf.',
            '“A giant?”',
            '“A very small one.”',
            'The breeze turns the leaf. The giant folds itself into a shape like an old sock.',
            'Pip lowers its voice.',
            '“A very tired giant.”',
            'They watch until the leaf uncurls and the shadow stretches out again.',
          ],
        },
        {
          id: 'listen', label: 'Sit together and listen to the Grove.',
          effects: () => [{ do: 'observe', fact: 'stream-laugh', who: 'cozmling' }, { do: 'observe', fact: 'stream-laugh', who: 'friend' }],
          outcome: () => [
            '{name} settles into the moss beside Pip.',
            'A twig ticks against the log. The lantern gives a low hum.',
            'From beyond the trees comes a little wet popping sound.',
            'Pip listens.',
            'It comes again.',
            'They follow the sound with their eyes, through a gap in the pines. Water curls over a smooth stone in the stream.',
            '“It sounds like a laugh,” says {name}.',
            'Pip goes quiet long enough to hear the next one.',
            'Then the two of them laugh too.',
          ],
        },
      ],
    },

    /* ---------------- visit 3 ---------------- */
    {
      id: 'a-place-to-know',
      title: 'A Place to Know',
      when: atVisit(2),
      last: true,
      lines: c => [
        'The path bends beneath the pines.',
        '{name} spots the mossy log and slows. The little hollow. The smooth ledge. The bright patch beneath the mushrooms.',
        'Pip is beside the log, picking bits of bark out of some moss.',
        '“Those are less comfortable,” Pip explains.',
        '{name} settles into the space nearby.',
        ...last(c),
        'Alder reaches their part of the evening route. A lantern glows beside the path.',
        '“Evening.”',
        '“Evening,” Pip answers.',
        '{name} looks around the little corner. There is a place to sit. There are things to notice. Pip knows which ones belong to their story.',
        'A thin breeze runs through the pines. Higher up, the branches open around a narrow patch of sky.',
        '{name} has looked at the ground here many times. It takes a little longer over the sky.',
      ],
      prompt: 'What would {name} enjoy here this evening?',
      choices: () => [
        {
          id: 'window', label: 'Show Alder the view through the trees.', ending: 'The Same Small Window',
          effects: () => [{ do: 'observe', fact: 'sky-window', who: 'cozmling' }, { do: 'observe', fact: 'sky-window', who: 'friend' }, { do: 'observe', fact: 'sky-window', who: 'lamplighter' }],
          outcome: () => [
            '{name} points toward the gap in the branches.',
            'Alder looks up from the newly lit lantern.',
            'For a moment, the three of them look through the same small window of sky.',
            '“I usually look at the path along here,” Alder says.',
            'Pip moves the moss bundle so there is room to stand beside the log.',
            'Alder takes a quiet look before continuing the route. {name} and Pip stay a little longer.',
          ],
        },
        {
          id: 'mossy-corner', label: 'Give the little corner a name.', ending: 'Mossy Corner',
          effects: () => [{ do: 'thread', id: 'corner-name', note: 'Mossy Corner' }, { do: 'observe', fact: 'mossy-corner', who: 'cozmling' }, { do: 'observe', fact: 'mossy-corner', who: 'friend' }],
          outcome: () => [
            '“The Towering Mountains of Moss,” Pip suggests.',
            '{name} looks at the log.',
            'Then at the very flat ground around it.',
            '“Mossy Corner?”',
            'Pip considers this.',
            '“That would fit on a smaller sign.”',
            'They say it once, to hear how it sounds. Mossy Corner.',
            'It suits the place rather well.',
          ],
        },
        {
          id: 'company', label: 'Stay close and watch the evening settle.', ending: 'Comfortable Company',
          effects: () => [{ do: 'observe', fact: 'quiet-evening', who: 'cozmling' }, { do: 'observe', fact: 'quiet-evening', who: 'friend' }],
          outcome: () => [
            '{name} sits beside Pip.',
            'For a while, neither says anything.',
            'The mushrooms make a soft glow beneath the log. Beyond them, lantern light reaches across the path.',
            'Pip works a loose piece of moss back into the bundle. This time it stays.',
            '{name} notices. Pip notices it noticing.',
            'They share a small, pleased look, and settle back into the quiet.',
          ],
        },
      ],
    },
  ],
}
