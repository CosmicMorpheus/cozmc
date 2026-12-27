# The 3D arcade: Moonshot, Moon Bounce, Brick by Brick

Three arcade games can draw their picture in 3D: Moonshot, Moon Bounce and Brick by Brick. The game underneath is the
same game: the rules, the scores, the Daily seed and the keys are untouched, and only the picture changes. The classic
pixel picture is always one press away, and it is what the game falls back to whenever 3D cannot run.

Status: on the branch `feature/arcade-3d` for the founder's review. Not on cozmc.live.

## The switch

Each of the three cabinets has a button in its top bar, beside "Sound on" (`src/tabs/Arcade.tsx`, shown for a game with
`graphics3d: true`):

| The button says | Meaning | A press |
|---|---|---|
| Graphics: 3D | 3D is drawing | goes to the classic picture, at once, also in the middle of a run |
| Graphics: Classic | the classic pixel picture is drawing | asks for 3D |
| 3D loading… | 3D is being prepared; the classic picture shows meanwhile and the game can be played | goes back to classic |
| 3D from the next run | 3D was asked for during a run that began in classic and is not ready yet | goes back to classic |
| 3D not available here | this browser or computer cannot draw it, or it was too slow last time | tries again, at Low quality |

- 3D is on unless the player has switched it off. The choice is kept in the browser (`localStorage`,
  `cozmc-arcade-3d` = `off` or `on`) and holds for all three games.
- The classic picture is the pixel picture with the 2026 pixel upgrade (`moonshotArt.ts`, `moonBounceArt.ts`,
  `brickByBrickArt.ts`). The picture from before that upgrade is still in each game's file and shows when
  `cozmc-arcade-fx` is `off` (3D stays off then too); there is no button for that.
- Nothing is saved on a server and nothing about the choice is sent anywhere.

## When 3D gives way to the classic picture

All of this is in `src/arcade/gfx/stage.ts`, which the three games share. The 3D picture sits on a canvas of its own
under the game's canvas; the game's canvas keeps the keys, the touches and the score line.

- The browser has no WebGL 2, or says drawing would be slow, or draws with the processor in place of a graphics
  card, or cannot draw into the kind of picture the lighting needs: "3D not available here".
- The 3D code or the graphics card is not ready after 8 seconds of waiting (time during a run does not count):
  classic for this visit.
- The 3D code cannot be fetched (offline before it was ever fetched): classic. Files fetched once are kept by the
  service worker like every other file of the site, so 3D works offline after that.
- The graphics card is taken away (another tab, a sleeping laptop): classic at once, 3D built again when no run is on;
  a second time ends it for the visit.
- Any error while drawing: classic within the same picture, and the run goes on.
- Too slow, see the next section.

## Quality: three tiers, chosen automatically

There is no quality menu on the site. The numbers are `TIERS` in `src/arcade/gfx/contract.ts`.

| | Low | Medium | High |
|---|---|---|---|
| Largest picture drawn | 640 × 480 | 960 × 720 | 1280 × 960 |
| Shadows | contact shadows only | yes (512 map) | yes (1024 map) |
| Glow round bright things | no | 2 levels | 4 levels |
| Smoothing over time, motion blur | no | no | yes |
| Map size | 256 | 512 | 512 |
| Triangle ceiling a picture | 14,000 | 24,000 | 60,000 |

- A first visit begins at Medium.
- During a run the stage watches the time between pictures. When they come late it does less, in three steps
  (a smaller picture, a still smaller one without motion blur, then no glow and no shadows), none of which stops the
  game.
- A run that was still not smooth with every relief is followed by one tier lower, built between runs. A run so slow
  that the game itself would slow down finishes in the classic picture.
- Too slow even on Low: classic, remembered for the next visit (`cozmc-arcade-3d-tier` = `classic`). The button then
  says "3D not available here" and a press tries Low again.
- After two whole runs with time to spare, on a device with a mouse, the next visit tries one tier higher, and keeps
  it only if a whole run goes well with it. Phones never move up by themselves.
- The tier is only ever changed between runs.

## What is loaded, and when

Nothing of this loads with the page, a tab or the arcade floor. `tests/cosmic-vortex.test.ts` fails if a file that
loads with the page imports `three`.

| When | What | Size |
|---|---|---|
| The cabinet opens, 3D on and possible | `three` (shared with Nightshift Salvage, which precaches it) | 589 KB (149 KB compressed) |
| | the shared 3D code and the game's own | 0.4 to 0.9 MB (0.2 to 0.6 MB compressed) |
| | the pictures of the tier in use | Moonshot 2.2 to 4.8 MB, Moon Bounce 1.1 to 1.8 MB, Brick by Brick 1.3 to 2.6 MB |
| | the COZMC marks (the icon; in Moonshot also the wordmark) | 22 KB and 35 KB (19 KB on Low) |
| Another suit is chosen (Moonshot, Moon Bounce) | that suit's pictures | 0.1 to 0.9 MB |

The pictures are only ever fetched from the site itself, so the content policy in `netlify.toml` needed no change.

## The pictures made beforehand

Every map the games would otherwise draw on the graphics card at start-up (suits, hills, sky, ground, surfaces, the
light all round) is the same on every visit. So each is drawn once, by a tool, and kept as a WebP picture in
`src/arcade/games/<moonshot3d|moonbounce3d|brick3d>/premade/`, listed in `maps.json` there. At start-up
`src/arcade/gfx/premade.ts` copies each picture into the place the drawing would have filled. A picture that is
missing, has another size or does not decode is simply drawn as before.

- 346 files, 22.1 MB in the repository. Some are the same picture in two or three games' folders (the light, the
  surfaces, the soil and fabric, many of the suits): 4.8 MB. They are left in each game's folder, because
  each tool run writes a whole folder, git stores a repeated file once, and the build stores it once too (183 picture
  files, 17.2 MB, in `dist`; 39 tiny ones go inside the code).
- Brick by Brick's builder wears suits painted the same way, kept as six sheets inside
  `brick3d/crewMapsData.ts` (0.5 MB).

**Make them again** whenever a shader that draws a map changes, or a map's size. A stale picture of the right size is
used as it is, and nothing notices.

```bash
node scripts/arcade-3d/prebake.mjs moonshot          # all three tiers, all six suits: minutes
node scripts/arcade-3d/prebake.mjs moon-bounce
node scripts/arcade-3d/prebake.mjs brick-by-brick
node scripts/arcade-3d/crew-suits.mjs                # Brick by Brick's builder, after a change to crewSuit.ts or moonshot3d/heroMaps.ts
node scripts/arcade-3d/brand-art.mjs                 # the COZMC marks, copied from public/ (see "The COZMC theme")
```

`prebake.mjs` bundles the game, opens it in Playwright's Chromium with the processor drawing (no graphics card
needed), has each tier draw every map, reads the numbers back, and hands them to `prebake-encode.py`, which writes the
WebP files and `maps.json`. The second step needs Python 3 with numpy and Pillow (`pip install numpy pillow`), which
the site itself does not use. `--out <folder>` writes somewhere else, to compare first; `--encode` repeats only the
second step. A new map needs a name and three calls in the code that draws it: see "MAPS MADE BEFOREHAND" at the top
of `premade.ts`.

The tools reach the game through `window.__gfx`, a hook that exists only in `npm run dev` and in a build made with
`VITE_GFX_TEST=1`. The live site's build has no such hook. With `window.__gfx = { software: true }` set before the
page loads, such a build also draws 3D on a computer without a graphics card, which is how the checks below were run.

The other tools used while the three games were made (picture sheets, replays against the original game, forced
failures, the founder's preview pages) are not in the repository.

## The COZMC theme

The three games keep their realistic Moon, suit and machines; COZMC is added on top as real things in the world, so that a
game reads as COZMC at a glance: lamps in the brand's colours that light what is near them, the brand's marks painted,
printed or stitched on black, holographic foil as a real thin film, faint galaxies, veils of gas and zodiac constellations in
the sky, the Bonfire, bricks and foil coins. Nothing of it changes how a game plays: no hit shape, no physics, no score, no
timing. Nothing that is tested for a hit changed its outline, and nothing new looks like a hazard or a pick-up.

### The shared pieces (`src/arcade/gfx/`)

| File | What it gives |
|---|---|
| `brand.ts` | `BRAND` (the brand guide's colours, exactly), `FOIL_STOPS`, `FLAME_STOPS`, `FOIL_GLSL` (the foil for a shader); the marks: `loadBrandArt()`, `brandPlates()` (an upright black plate with a mark in its middle: one mesh and one draw call for all plates of one mark), `wordmarkFits()` |
| `brand/` | the icon and the wordmark, **byte-for-byte copies** of the files in `public/` |
| `cosmos.ts` | `COSMOS_GLSL` (a faint galaxy, a veil of gas: for a game's own sky map), `ZODIAC` (the twelve figures), `constellationMesh()` (star points and hair lines, one draw call) |
| `bonfire.ts` | `createBonfire()`: burnt logs with embers, a ring of moon stones or grey regolith bricks, the brand's flame, a soft light on the ground. Scenery for Moon Bounce and Brick by Brick; Moonshot keeps its own, which is a pick-up |

The suit all three games wear (`moonshot3d/heroMaps.ts`) has a black cloth patch on the shoulder with the pixel infinity
stitched on it, taken from the icon's own picture.

### The marks, and the brand guide's rules

The brand guide (`brand/brand-kit.html`) allows the marks on black or very dark only, and the wordmark never recoloured,
flattened, outlined, turned or stretched, at least 120 px wide on screen, with clear space of the height of its "O" on every
side; the icon at least 32 px. So:

- A mark is the site's own picture, never a redrawn one. `node scripts/arcade-3d/brand-art.mjs` copies the pictures from
  `public/` (run it again when one changes there); `tests/arcade-brand-art.test.ts` fails when a copy differs.
- A plate is a black field with the picture upright in its middle. It is an ordinary surface that the sun lights; it can
  have light of its own, as a lit sign has. A wordmark plate never gets bright enough to reach the glow pass, which would
  smear its edge.
- The wordmark stands in one place only, Moonshot's launch-site sign, where it has its clear space. On a canvas too narrow
  for 120 px (under 591 px wide) the same board shows the icon instead. Moon Bounce and Brick by Brick have no dark space
  large enough for it.
- The small marks (the suit's patch, the gun's plates, the flags) are smaller than 32 px on most screens. They are details
  for a close look, kept because the founder asked for the mark in those places. On the suit's far arm the patch is the
  near arm's mirror image, as the two sleeves share one picture; the pixel infinity is the same either way round.

### Moonshot

| What | Now |
|---|---|
| Launch-site sign (new, `sign.ts`) | a matt black hoarding on two short posts behind the gun, 34 units behind the play plane, with the wordmark and two plain white work lamps; shown only near the start. Nothing tests it, and it has no halo |
| The gun | lamps in phosphor green; the coils glow phosphor between their windings as the power is set (it follows the game's own number); the icon on a black enamel disc on the trunnion cap and on the power box |
| Distance flags | black nylon with the icon printed on it, a luminous print so that the flag is found against dark hills; the flag of every 1000 m has a gold hem. Pole, size and place as before |
| Coins (a pick-up) | holographic foil on the brand's gold: the colour runs through the foil as the coin turns, strongest on the rim and on the mark, which is struck from the icon's own pixels. The disc is the same corner for corner; size, spin, halo and glint as before |
| The Bonfire (a pick-up) | the same model; its flame runs through the brand's flame colours, its embers are ember and fire; when it is taken, a short column of sparks in the foil's colours goes up |
| Pad, fuel can | the pad's light is the brand's cyan, the can's lamp its ember |
| Sky | two faint galaxies and five thin veils (violet to cyan) in the sky's picture; the twelve zodiac figures among the far stars, one every 43 sky pixels round the sky's loop (every second one on Low). All of it is fainter than the stars and moves only as the sky moves |
| Rock, satellite, black hole, octopus, crater, trail, the words on screen | unchanged |

With reduced motion the foil sparks are off, as every spark is.

The zodiac's stars are entered from published J2000 positions and magnitudes (the Extended Hipparcos Compilation, as listed in
d3-celestial 0.7.35's star list), to a hundredth of a degree; the lines are the customary stick figures.
The list is `src/arcade/gfx/zodiac.ts`; `tests/arcade-sky.test.ts` keeps it whole.

### Moon Bounce

Everything of the theme is below the net or in the sky; the play space is untouched. Only rows 130 to 144 lie below the
net, and the soil that shows there is 7 to 26 units in front of the play plane. (The "Advertise your token here" board came
later, is not part of the theme, and does stand behind the play space: see "Billboards".)

| What | Now |
|---|---|
| The deck (`trampoline.ts`) | the marker lamp on each front post is phosphor green; a thin phosphor light strip runs under the front rail. The fibres and the landing light stay cyan, because the hoppers are green and stand on the net |
| The camp (new, `camp.ts`) | the Bonfire (the shared one, moon stones) on the soil at the bottom left, made lower so that its flame ends under the front rail; a site marker at the bottom right, a black board on a short stake with the icon (32 px on a canvas 700 px wide or more); two small enamel badges with the icon on front legs. One draw call for the three marks. No wordmark |
| The fire's light | worked out in the soil's and the stones' own shaders (`FIRELIGHT` in `terrain.ts`), so it is steady and there on every tier. The one shared lamp is not used: the astronaut's jets take it |
| Sky (`backdrop.ts`) | two faint galaxies and three thin veils in the sky's picture; Leo, Scorpius and Gemini as star points and hair lines. The chain counter's corner stays plain |
| Stomp ring (`fx.ts`) | phosphor green; gold from a chain of 5; from 7 holographic foil, its colours running round the ring. Same size, place and time; off with reduced motion |
| The aliens (`foes-bake.ts`) | a cool rim light along their upper edges, so that the dark hopper and octopus stand off the black sky. A sheen on the surface, under the glow pass: no halo; shapes, colours and lamps as before |
| The net, fibres, landing light, planet, hills, the words on screen | unchanged |

The soil in front of the deck is below the world's Y = 0, where the shared materials show nothing: what stands there is
drawn in the world layer with a material of this game's own, and the marks' plate has its clipping taken off.

### Brick by Brick

The theme is one part, `brick3d/site.ts`, and it is scenery in the builder's corner and the two top corners of the rig; the
well, the racks and the monitor are untouched. (The monitor has since been given the "Advertise your token here" sign at times: see
"Billboards".)

| What | Now |
|---|---|
| The site (new, `site.ts`) | the shared Bonfire in a ring of grey regolith bricks at the builder's left; a square black site flag with the icon on a pole behind the builder; a black enamel badge with the icon in a truss bay at each top corner. Flag and badges are one mesh. No wordmark: no dark space here is big enough for it |
| The fire's light | the game's one shared lamp at the lowest priority, with a short reach (`World.light`'s last argument), so that none arrives at the rig: with the part in or out, the well, the racks and the monitor are the same pixel for pixel. Check that after any change to it |
| Lamps (`rig.ts`) | the rack's corner lamps and the monitor's power lamp are phosphor green, the calm guide strip phosphor deep. Danger red, the arrows and the blinking are as they were |
| A four-line wipe (`fx.ts`) | each of the four bars takes one colour of the foil (pink, gold, mint, sky), sparks in gold. One to three lines as before. Same bars, places and time |
| Sky | Moonshot's sky picture, galaxies and veils included, without the zodiac figures. The rig hides nearly all of it |
| Bricks, walls, racks, monitor, arrows, the words on screen | unchanged |

### One family

The three games use the same pieces the same way: the icon is always the site's own picture on a black plate with light
of its own of 0.6 (the flags are printed cloth: 0.55 in Moonshot, 0.35 in Brick by Brick, where the sun is on it); the
lamps that are not warnings are the brand's phosphor green; the Bonfire has the brand's flame in all three; the sky has
the same galaxies and veils, held under the same limits (a hair line 30 of 255 at most, a veil 26, a galaxy 40).
Measured in the start pictures on Medium, the icon's brightest quarter is 209 to 236 of 255 in Moon Bounce and 213 to
227 in Brick by Brick.

### What to make again

- `moonshot3d/heroMaps.ts` or the icon changed: all three games' suit pictures (`prebake.mjs moonshot`, `prebake.mjs
  moon-bounce`, `crew-suits.mjs`). Whatever paints a suit needs the icon first: `createMaps()` takes the game's `BrandArt`.
- `gfx/cosmos.ts` or a game's sky map changed: that game's `backdrop/sky` picture. Brick by Brick draws its sky with
  Moonshot's shader, so it is made again when Moonshot's changes.
- Nothing else of the theme is in a picture: plates, the bonfire, the foil and the constellations are drawn as they are.

### Checked for Moonshot's theme, and not

In a browser without a graphics card (the processor drawing), on the build of the commit:

- Gameplay unchanged: the bot's runs replayed with 3D on give the same state, score line, events and count of random
  numbers in every frame: Medium seeds 1 and 2 (both ways of starting), Low seed 1, High seed 1, reduced motion seeds 1 and 2.
- What is tested for a hit: the shapes of the fuel can, the pad, the bonfire, the coins and every hazard are the same
  corner for corner as before; the hazards' pictures are the same pixel for pixel. The classic pictures are unchanged.
- The busiest moving picture (the bot's runs of seeds 17 and 22): High 59,209 triangles of 60,000 and 43 draw calls;
  Medium 23,769 of 24,000 and 36; Low 13,811 of 14,000 and 27 (before the theme: 58,705, 23,263 and 13,545). Shaders
  alive: 40, 37 and 35, two more than before, and the same number all through a run.
- Texture memory: the two marks add 0.4 MB (0.3 MB on Low). Counted as Brick by Brick's tool counts, with the site's
  own start, Moonshot's maps are 72.2 MB on High, 41.8 MB on Medium and 31.7 MB on Low; they were 71.8, 41.4 and 31.4 MB
  before the theme, so High and Medium were over the 64 and 32 MB aimed at before it, and still are.
- The sky's additions, measured in the start picture (numbers of 255): a hair line 30 at most (27 in the middle of
  the range), a galaxy's middle 34, a veil 23, a figure's brightest star 169 where the sky's own brightest was 201. With
  the glow pass on and off the sky is the same pixel for pixel, and so is the wordmark.
- The landing line stands out as before. The old check of "nothing behind play brighter than 58" counts the sign as hills
  and fails at the start (the wordmark and the lamps reach 220); with the sign left out of the hills, as the gun always
  was, it passes. The sign is bright on purpose, and stands only where a run begins.
- With the marks' pictures refused, 3D starts, the plates are plain black and a run plays. Every forced failure of 3D
  still ends in the classic picture.
- On the built site the 3D cabinet asks other addresses for nothing it did not ask for before; the two marks come from
  the site itself. 2 more shaders are made before the first picture.

Not checked: everything in the list below, and how the theme looks on a real screen and to a person playing: the foil
on a turning coin, the coils' glow, the sign and the sky were judged in still pictures only.

### Checked on the three together, and not

On the branch that holds all three games' themes, in a browser without a graphics card (the processor drawing; no
timing here says anything about a real computer):

- Gameplay unchanged in each game: the bot's runs replayed with 3D on are the same in every frame (different: 0) on
  Medium seeds 1 and 2, with both ways of starting, and on Low seed 1. Moonshot 8,460 and 4,406 frames, Moon Bounce
  9,854 and 5,235, Brick by Brick 7,200 and 3,600.
- The pictures made beforehand are fresh: every map made again with `prebake.mjs` is the same file byte for byte as
  the one kept (Moonshot 162, Moon Bounce 118, Brick by Brick 69), `crew-suits.mjs` writes the same six sheets, and
  `brand-art.mjs --check` says the marks are the originals.
- The busiest moving picture, triangles of the limit: Moonshot High 59,209 of 60,000, Medium 23,769 of 24,000, Low
  13,811 of 14,000; Moon Bounce 59,829, 23,835 and 13,756; Brick by Brick in play 34,708, 17,416 and 11,650 (High
  after a run: 55,066, measured before the three were joined).
- Texture memory, of the 64 MB (High) and 32 MB (others) aimed at: Moon Bounce 72.9, 28.4 and 20.3 MB; Brick by Brick
  60.6, 27.6 and 16.8 MB; Moonshot 72.2, 41.8 and 31.7 MB (measured before the three were joined). The theme adds 0.2 to
  0.4 MB. Moonshot's High and Medium and Moon Bounce's High were over before the theme and still are.
- `npm test` (the test that keeps `three` out of the page's first load among them), the wallet sign-in test, and the
  browser tests `headers`, `site.browser` and `offline-arcade` pass.

Not checked: a real graphics card, phones, Safari, Firefox, a person playing; the foil, the flames, the stomp rings and
the rim light in motion (they were judged in still pictures); Moon Bounce's and Brick by Brick's 3D cabinets on the
built site with every request listed (Moonshot's was); the replays on High and with reduced motion after the three
were joined (each game's own were run before).

## Billboards

Each game's 3D picture has one sign that says "Advertise your token here". It is COZMC's own placeholder, words on a board and
nothing else: no ad network, no advertiser, no link, no price, no payment, no wallet, nothing counted and nothing sent, and nothing on
it can be pressed. The classic pixel picture has no sign. The signs are scenery: the games' rules do not know them
(`tests/arcade-billboards.test.ts` fails if a rules file mentions them), nothing tests them for a hit, and where they stand uses none of
a game's random numbers.

| File | What it gives |
|---|---|
| `src/arcade/billboards.ts` | the words, the switch `BILLBOARDS.enabled`, the drawing (`paintAdvert`, on a 2D canvas, once), and the plain rules: which board Moonshot's camera is nearest (`roadsideIndex`), when Brick by Brick's monitor shows the sign (`brickAdvertVisible`), when a sign is too small to read (`advertFits`). No three in it |
| `src/arcade/gfx/billboard.ts` | `createAdvertFace()`: the sign as one upright plate. It is the marks' own kind of plate (`picturePlates` in `brand.ts`) with the same shader, so a sign costs a game no new shader: lit by the sun, with light of its own of 0.6 as the marks have, and never drawn brighter than 0.68, which is under the glow pass and under the words the game writes. `setPower()` dims it; `dispose()` gives back the geometry, the material, the picture and the canvas |
| `moonshot3d/billboards.ts`, `moonbounce3d/billboard.ts`, `brick3d/rig.ts` | where each game's sign stands |

| Game | Where | Size on screen (of 192 across) | Not shown |
|---|---|---|---|
| Moonshot | a matt board on two short posts, 38 units behind the play plane, as the launch site's sign stands. Every 300 m from 250 m on (`firstRoadsideX` 520, `roadsideSpacing` 600), which is midway between two distance flags each time, so no flag or its number is ever in front of one. The boards stand further apart than the picture is wide, so one board is built and stood wherever the camera is nearest | 64 by 32 | under 100 px wide (a canvas under 300 px) |
| Moon Bounce | a plain board on one mast, 43 units behind the court at its right, in front of the ridge (rows 97 to 123). It dims as the astronaut or a live alien comes within 18 pixels of it, down to a twentieth, and comes back when they have gone; with reduced motion it stays at one low light (0.2) and never changes | 52 by 26 | under 95 px wide (a canvas under 351 px, so most phones held upright) |
| Brick by Brick | on the monitor at the rig's right foot, in place of the dim meter, while the lines cleared are 3 to 5, 12 to 14, 21 to 23 and so on: it changes with the player's progress, not with a clock. A message (shown or waiting), danger, the top-out, the picture before a run and reduced motion come first: then the monitor is what it always was | 47 by 23.5 | under 95 px wide (a canvas under 389 px) |

In Brick by Brick the meter is drawn by the 2D canvas, over the 3D picture. The rig says after each picture whether the sign is showing
(`monitor.advert` in `brick3d/monitor.ts`), and `brickByBrickArt.ts` leaves the meter out then, and keeps it out through the message that ends the sign, so the two are
never on the monitor together and the meter does not flash up between them.

**To switch every sign off:** set `enabled: false` in `BILLBOARDS` (`src/arcade/billboards.ts`) and build. No canvas is drawn, no texture is
made, no part is built, and the pictures are what they were before the signs: on High, Medium and Low, 26 pictures a tier (8 of Moonshot, 9 of Moon Bounce, 9 of
Brick by Brick) from a build with the switch off were compared with the same pictures of the commit before the signs, and every one is the
same number for number.

The drawing's layout comes from an outside review of 27 Dec 2026 (as do the signs themselves and the sound work below): 1024 by 512,
scaled to a canvas of 384 by 192 (256 by 128 on Low) and drawn once when the game is built. The signs' code is fetched with the 3D code,
not with the page. **Its type is the visitor's own system face
(`system-ui`), not the brand guide's pixel type or Saira.** No font is fetched for it. To set it in the brand's type, the font must already
be on the page before the sign is drawn.

What it costs, measured (software drawing; the figures are counts, not speed):

| | Moonshot | Moon Bounce | Brick by Brick |
|---|---|---|---|
| Triangles while the sign is in the picture | 38 (board, two posts, face) | 26 (board, mast, face) | 2 |
| Draw calls | 2 | 2 | 1 |
| Shaders | none | none | none |
| Picture memory | 0.38 MB (Low 0.17 MB) | 0.38 MB (Low 0.17 MB) | 0.38 MB (Low 0.17 MB) |
| Busiest picture, High / Medium / Low | 59,209 / 23,769 / 13,811, as before: the bot's runs of seeds 17 and 22 pass every board up to 1750 m and are busiest elsewhere. A board on top of the busiest picture would be 59,247 / 23,807 / 13,849 | 59,855 / 23,861 / 13,782 (before: 59,829 / 23,835 / 13,756) | 34,708 / 17,416 / 11,650, as before: the busiest boards are in danger or topped out, when no sign shows |
| Texture memory, High / Medium / Low | 72.58 / 42.22 / 31.89 MB (before: 72.21 / 41.84 / 31.72) | 73.4 / 28.9 / 20.5 MB as its own tool counts, which counts the smaller copies twice (before: 72.9 / 28.4 / 20.3) | 61.0 / 28.0 / 17.0 MB (before: 60.6 / 27.6 / 16.8) |

All of it is inside the triangle limits (60,000 / 24,000 / 14,000; Moon Bounce has 145 left on High). **The memory is not paid for.** Moonshot's High
and Medium and Moon Bounce's High were over the 64 and 32 MB aimed at before the signs, and are now 0.4 MB further over. Nothing could be taken
away for it without changing a picture that is not the signs' own, and then a build with the signs off would no longer be the picture it was.
What would pay for it many times over, if the founder wants it: Moonshot's Earth is kept 1024 by 512 on High and Medium and drawn at most about
125 px across, so half that size (2.0 MB less) would hardly show; it is another picture's quality, so it was left alone.

Repeated runs leave nothing behind: three's own count of geometries, textures and shaders is the same after every run, and the same each time a
tier comes round again (Medium: Moonshot 46 / 55 / 37, Moon Bounce 34 / 33 / 31, Brick by Brick 29 / 37 / 26). Counted in WebGL itself, every
rebuild of 3D (a change of tier, a lost graphics context) leaves 4 textures, 3 or 4 shader programs and 3 framebuffers behind (Brick by Brick
also 5 buffers). The commit before the signs does exactly the same; the signs add one texture that is given back each time. That leftover is
the engine's, was there before, and should be looked at on its own.

Checked in pictures (Medium, High and Low; a phone's width; reduced motion): each sign can be read at the sizes it is shown at, stands behind
everything the game draws, and is hidden where it would be too small. Not checked: a person playing with the signs in view (whether Moon
Bounce's board distracts where the aliens land, whether its dimming is pleasant in motion, whether Moonshot's board is ever taken for
something on the course), a real graphics card, phones, Safari and Firefox.

## Sound

The games' sounds are made on the spot by `src/arcade/sfx.ts` (short square, triangle and saw notes and a burst of noise); there are no
sound files. The whole site shares it (the arcade, and the unlock and burn jingles). Since 27 Dec 2026 it also:

- **wakes the audio context** when a sound is wanted. Browsers start it suspended until the visitor has pressed something, Safari
  "interrupts" it after a call or a change of tab, and a browser may close it: it is resumed, or made anew. A browser that refuses or has no
  audio leaves the page silent and working;
- **owns the notes that come later and the sounds still ringing.** A melody is `sfx.sequence(notes, spacing, ...)`, not timers of the
  game's own. Mute, a new run (`sfx.start()`), the game-over notes (`sfx.over()`), and leaving the game (`sfx.leave()`, called from each of
  the three games' `destroy()`) silence at once what is ringing, and a note that was waiting never sounds afterwards;
- **rings at most 24 sounds at a time**; the oldest gives way;
- **gives every note a rise of a few milliseconds**, so a square wave no longer begins with a click, and bounds a note's length (4 s) and
  loudness (0.25);
- **draws its noise from a random stream of its own.** Before, a crash sound drew over ten thousand numbers from `Math.random`,
  which Free Play's course shares, so the same Free Play run went differently with sound on and off. Daily runs were never affected (their
  course has its own seeded stream).

`sfx.setPaused(on)` is there for a game with a pause: nothing sounds while it is on, and what was waiting does not come back. **Moonshot,
Moon Bounce and Brick by Brick have no pause**, so nothing calls it yet; the three games that do pause (Belt Breaker, Reaper Relics,
Nightshift Salvage) were not touched. The notes of each cue are the ones the site always had (`tests/arcade-sfx.test.ts` keeps them).

Checked: `tests/arcade-sfx.test.ts` (17 tests, in `npm test`) runs the real file against a stand-in for Web Audio. In a real Chromium
(headless, so nobody heard it): a context suspended by hand (as a browser does
after a change of tab) was running again as soon as a sound was wanted; a closed one was replaced by a new one that played; pausing in the middle
of a fanfare stopped the ringing note and dropped the three that were waiting, nothing sounded during the pause, and none of them came back
after it; muting and unmuting twice in the middle of a four-note melody left no note to sound; 60 long tones and 30 noises asked for at once
never had more than 24 sources alive (the page's own count, apart from the kit's); a bot's run of Brick by Brick with sound on never had more
than 24, and leaving the game during the game-over notes left none ringing, none waiting and none started afterwards; no error on the page.
With sound on, each game's replay against the pixel game is the same in every frame, the count of random numbers included (Medium, seeds 1 and
2); with the sound code of the commit before, Moonshot's Free Play replay differs from the frame of the shot.
This headless Chromium starts an audio context running without any press, also when told to wait for one, so "silent until the first press, then
sounding" was shown only by the stand-in tests, not in the browser.

Not checked: how any of it sounds. Loudness, the new rise at the start of each note, and whether the cues still feel right need a person
with speakers or headphones; so do Safari and phones, where the "interrupted" state comes from.

## What was checked, and what was not

Checked, in a browser without a graphics card (the processor drawing):

- Gameplay is unchanged: a bot's runs of the original game, replayed with 3D on, give the same state, score line,
  events and count of random numbers in every frame, on Medium and Low, with the site's own way of starting.
- Each game starts from the arcade in 3D and in classic, switches both ways, and asks for nothing from another
  address.
- The home page and the Starprints page do not fetch `three`.

Not checked, and to be looked at before this goes live:

- **A real graphics card.** Every timing so far comes from a processor standing in for one, and says nothing about a
  real computer: not how long 3D takes to appear, not whether Medium is the right first tier, not whether High is
  smooth.
- **Phones and tablets**, Android or iPhone: speed, memory, heat, battery, touch.
- **Safari**, on a Mac or an iPhone, and **Firefox**. Only Chromium has drawn these pictures.
- **A person playing.** Every run so far was played by a bot; nobody has judged how the 3D picture feels to aim,
  bounce or stack in.
- A slow or broken connection while the pictures are being fetched (the code waits two seconds for them and draws
  what has not come).
