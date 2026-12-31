# The 3D arcade: Moonshot, Moon Bounce, Brick by Brick

Three arcade games can draw their picture in 3D: Moonshot, Moon Bounce and Brick by Brick. The game underneath is the
same game: the rules, the scores, the Daily seed and the keys are untouched, and only the picture changes. The classic
pixel picture is always one press away, and it is what the game falls back to whenever 3D cannot run.

Status: on cozmc.live since 28 Dec 2026 with the first theme. The after-dark look (below) is on the branch
`feature/arcade-3d-after-dark`; the founder approved it on 29 Dec 2026. It went live on 30 Dec 2026.

## The switch

Each of the three cabinets has a button in its top bar, beside "Sound on" (`src/tabs/Arcade.tsx`, shown for a game with
`graphics3d: true`):

| The button says | Meaning | A press |
|---|---|---|
| Use original | 3D is drawing | goes to the classic picture, at once, also in the middle of a run |
| Use 3D | the classic pixel picture is drawing | asks for 3D |
| 3D loading… | 3D is being prepared; the classic picture shows meanwhile | goes back to classic |
| 3D from the next run | 3D was asked for during a run that began in classic and is not ready yet | goes back to classic |
| 3D not available here | this browser or computer cannot draw it, or it was too slow or ended badly last time | tries again, at Low quality |

- The games start in 3D (the founder's call, 30 Dec 2026). Start pressed while 3D is loading holds the run ("Loading 3D") and begins it
  by itself when 3D is ready, or in classic if it can't be; "Play in original graphics" begins that run in classic at once.
- 3D is on unless the player has switched it off. On 30 Dec 2026 an "off" or a "too slow" from before was forgotten once in each
  browser (`startIn3D` in `src/arcade/gfx/choice.ts`); choices made since are kept. The choice is kept in the browser (`localStorage`,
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
- The 3D code or the graphics card is not ready after 30 seconds of waiting (time during a run does not count):
  classic for this visit.
- The 3D code cannot be fetched (offline before it was ever fetched): classic. Files fetched once are kept by the
  service worker like every other file of the site, so 3D works offline after that.
- The graphics card is taken away (another tab, a sleeping laptop): classic at once, 3D built again when no run is on;
  a second time ends it for the visit.
- 3D ended more than itself last time (all of the browser's graphics, or the whole tab): one tier lower at the next start, and
  after Low the classic picture for the rest of that day (UTC). A page that ends so is not asked first, so the stage leaves a note before
  it asks for the graphics (`cozmc-arcade-3d-note` = the tier) and takes it away once that tier has shown a whole run, when the game is
  left, and when the page is closed or put in the background; a start that still finds it knows (`heed` in `choice.ts`). Graphics
  taken away before that first run are noted for good. Where the browser's storage is blocked or full there is no note.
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
- Too slow even on Low: classic for a week (`cozmc-arcade-3d-tier` = `classic@` and the day), then Low is tried again. The
  button meanwhile says "3D not available here" and a press tries Low at once.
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
| | the pictures of the tier in use | Moonshot 1.8 to 4.0 MB, Moon Bounce 1.1 to 1.8 MB, Brick by Brick 1.3 to 2.5 MB |
| | the COZMC marks (the icon; in Moonshot also the wordmark) | 22 KB and 35 KB (19 KB on Low) |
| Another suit is chosen (Moonshot, Moon Bounce) | that suit's pictures | 0.2 to 0.8 MB |

The pictures are only ever fetched from the site itself, so the content policy in `netlify.toml` needed no change.

## The pictures made beforehand

Every map the games would otherwise draw on the graphics card at start-up (suits, hills, sky, ground, surfaces, the
light all round) is the same on every visit. So each is drawn once, by a tool, and kept as a WebP picture in
`src/arcade/games/<moonshot3d|moonbounce3d|brick3d>/premade/`, listed in `maps.json` there. At start-up
`src/arcade/gfx/premade.ts` copies each picture into the place the drawing would have filled. A picture that is
missing, has another size or does not decode is simply drawn as before.

- 324 files, 18.7 MB in the repository. Some are the same picture in two or three games' folders (the light, the
  surfaces, the soil and fabric, many of the suits): 4.6 MB. They are left in each game's folder, because
  each tool run writes a whole folder, git stores a repeated file once, and the build stores it once too (168 picture
  files, 14.0 MB, in `dist`; 37 tiny ones go inside the code).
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

## Arcade after dark (the look since 29 Dec 2026)

The founder found the first theme ("clear but still realistic", the next section) too subtle and chose "full arcade-after-dark". So the
three games are now one neon night: **the sky and the ground are the black canvas, and light does the work.** Nothing of it changes how a
game plays. The next section still describes the marks, their rules and the shared pieces of the first theme; where the two differ, this one
is right.

### What each colour is for

| Colour | Job |
|---|---|
| Phosphor `#8dff6a` | machine edges, the grid on the ground, calm lamps, "good" |
| Fire: a tube is `#ff7a1f` with `#ffc040` in its middle | the COZMC sign's frame, the gun's mouth, the bonfire, the horizon. Plain `#ff5a1f` reads as danger red once it glows: keep a fire tube's hue between 18 and 35 degrees |
| Violet `#b06bff` | ridge lines, back light, quiet frames |
| Cyan `#59e6ff` | the pad, the bounce deck, the monitor |
| Gold `#f2c45c` and foil | coins, chains, rewards |
| **Blood `#ff2d2d`** | **only what ends a run. Never decoration** |

Colour is never the only danger signal: every arrow, "!", tooth, stake and shape is as it was. `tests/arcade-after-dark.test.ts` keeps the rules
that can be read off the code.

### The shared pieces (`src/arcade/gfx/`)

| File | What it gives |
|---|---|
| `night.ts` | `NIGHT` (the cool moonlight and the violet light from behind on the right, for each game's `index.ts`), `TUBE` (what tubes wear), `KEPT_SUN` and `litBy()` (**whatever the game tests for a hit keeps the sunlight it had**: the world goes dark, hazards and pick-ups do not), `RIDGE_GLSL` (a neon line along a mountain's crest, found from the hills' own picture), `GRID_GLSL`, `NEBULA_GLSL` (the site's cloud: emerald, gold heart, violet) |
| `neon.ts` | `createNeon()`, `neonFrame()`: straight tubes of light, two triangles each, one draw call a set, one shader, no map. The halo is worked out in the shader, so a tube glows on Low too, which has no glow pass. `power()` and `tint()` change numbers only |
| `brand.ts` | `PlateSpec.band`: only the middle of the icon's picture, so that the infinity can be large on a low board |
| `cosmos.ts` | the zodiac figures, galaxies and veils are brighter |

The suit all three wear: the rings at the wrists, the neck, the belt and the boots glow steadily in the suit's own lamp colour; the shoulder patch is
plain cloth and the pack has a plain stripe, because a mark there could never reach the brand guide's 32 px. A suit's shader must not
blink the seams with the lamps: they glow under `LAMP` (`heroBody.ts`).

**Behind play, at most** (of 255, in the finished picture): the nebula's 99th percentile 64, the sky below row 50 a mean of 26, the hills a mean of 18, a
ridge line 170, a hair line 75. Where a word is hard to read, darken the sky there; the words are not touched.
Moonshot does so behind "TAP TO SET ANGLE" and "TAP TO FIRE!" (`WORDS` and `HUSH` in `moonshot3d/backdrop.ts`): the cloud keeps a fifth of its light
there and has all of it back once the camera has gone 70 units, so no picture in flight is changed.

### Moonshot

| What | Now |
|---|---|
| Sky | the site's nebula; its gold heart is over the launch site. A black hole swallows the cloud round it, so it stands on black as before. A low fire glow behind the hills |
| Hills, ground | nearly black violet; both ridges' crests are violet lines (a green one looks like the flight's trail); a phosphor grid, 16 by 8 units, that begins 9 units in front of the landing line |
| Pit (ends the run) | a blood-red lip round the opening, drawn in the pit's own shader |
| Octopus (ends the run) | its wet edge is a light blood pink |
| Rock, satellite (knock you about) | a cool white edge all the way round |
| Coins, can, bonfire, pad | their halos are stronger; pick-ups are the only things on the course with one |
| Gun | near-black paint; two phosphor tubes along the barrel that brighten as the power is set, two of fire at the mouth, one along the carriage. Its small lamps and icons are gone |
| Launch sign | a fire tube round it, outside the mark's clear space, its lower side dimmer than the landing line. No work lamps. On a narrow canvas the infinity is 18.7 units wide (33 px on a canvas of 343) |
| Flags | black cloth with a lit hem, phosphor every 100 m and gold every 1000 m; no icon |
| Trail, moments | the trail has a white-hot middle; a ring of fire opens once at the launch, two cyan rings at a bounce, more foil at a coin and a bonfire. All off with reduced motion, but the trail |
| Roadside boards | one quiet phosphor tube round each, always at half the face's light. A board now also gives way to the words the game writes (it could be hard to read "BONFIRE HEAT!" over one); with reduced motion its one light is 0.2 (it was 0.3) |

**Checked for Moonshot** (29 Dec 2026, a browser without a graphics card, so no timing here says anything about a real computer):

- Gameplay unchanged: the bot's runs replayed with 3D on are the same in every frame (different: 0): Medium seeds 1 and 2 with both ways of
  starting, Low, High and reduced motion seed 1, and Medium seed 1 on a canvas 400 px wide, where the boards show. The shapes of every hazard and
  pick-up are the same corner for corner (only the flag's cloth was cut anew, and nothing tests it). Classic pictures: 57 compared, none different.
- Every hazard and pick-up alone, in three places of the course, against the 6 units round it, un-themed and now: the difference in mean brightness
  is at least what it was, on Medium and Low, but for the black hole (1 to 2 of 255 less, of 88). The brightest twentieth is too, but for the black hole
  (1 to 2 less, of 200) and, on Low, the bonfire (1 to 3 less, of 109 to 124; its mean is 12 to 15 more).
- The landing line: about 129, at least 80 brighter than the rows above it and 38 than those below, everywhere on the course; 57 under the launch sign
  (its two upright tubes are not counted: a line across is not lost behind them). The hills' old limit of 58 no longer holds: the ridge lines, thin
  and far behind play, reach 94.
- The busiest moving picture (seeds 17, 22 and 31): High 58,095 triangles of 60,000 and 46 draw calls, Medium 23,521 of 24,000 and 39, Low 13,619 of
  14,000 and 30; a roadside board in it adds 46. Seed 31 was not measured before: with two octopuses it gave 61,191 on High, over the limit. High's
  boulders are coarser now, which is what paid. Shaders alive: 41, 38 and 36, one more than before, the same number all through a run.
- "TAP TO SET ANGLE" against the cloud behind it (the brightest hundredth, single stars aside; its dim beat, which is the harder one): 5.1:1 on all three
  tiers. It was 3.1:1 before the cloud was darkened there, and 5.8:1 un-themed. The bright beat has 15:1.
- Texture memory (maps and shadow map): High 63.96 MB (it was 74.58; 64 aimed at), Medium 31.72, Low 22.89, as before. High now uses
  Medium's hills and soil pictures (at 1280 px a mean difference of 0.4 of 255) and Medium's helmet pictures (see "Texture memory of Moonshot and
  Moon Bounce").
- Every forced failure of 3D still ends in the classic picture.

Not checked: a real graphics card, phones, Safari, Firefox, how the glow feels in motion, a person playing.

### Moon Bounce

A neon court under the site's nebula.

| What | Now |
|---|---|
| Sky | the nebula, its gold heart at about x 62, row 72, dark behind the chain counter. The cloud thins round the astronaut and every live alien, so what is in play stands on near-black. The planet's ring is foil |
| Hills, ground | dark violet hills with one violet crest and a low fire glow behind them; a phosphor grid on black soil |
| COZMC sign (new, `sign.ts`) | the infinity, 18.7 units wide (33 px on a canvas of 343) in a tube of fire on two lit legs, 43 units behind the court, at every width. The site marker and the leg badges are gone |
| Deck | a phosphor tube under the front rail: it swells once at a landing, is gold from a chain of 5 and foil from 7; steady green with reduced motion |
| Aliens, astronaut | more sunlight than before the night (the aliens `KEPT_SUN` times 1.25), a white upper rim (0.70, never over 0.75) and a redder belly on the aliens: the white top is safe, the red belly is not |
| Giving way (new, `giveway.ts`) | the sign and the billboard lose their light for the astronaut, a live alien or a word. With reduced motion they may not change, so they hold one low light: 0.02 and 0.05 (both 0.1 at first) |
| Billboard | a quiet phosphor tube, always at half the face's light |

**Checked** (29 Dec 2026, no graphics card): replays Medium seeds 1 and 2 with both ways of starting, Low, High and reduced motion seed 1, and Medium
seed 1 on a canvas 480 px wide with the billboard in view: different: 0. Aliens and astronaut the same corner for corner on Medium and Low; 108
classic pictures, none different. The busiest made-up picture: High 59,851 triangles and 52 draw calls, Medium 23,857 and 45, Low 13,778 and 33; shaders
alive 35, 32 and 29. Texture memory (maps and shadow map, counted as Moonshot's): 39.72 MB on High, 26.56 and 21.48. Contrast of the aliens and the astronaut against
un-themed: no worse, but for the astronaut over the lit sign (2 less in the mean on Medium, 4 on Low), the UFO's brightest part over the sign or the board on
Low (3 to 4 less) and, with reduced motion, where the sign may not dim for what passes: the astronaut over the sign on every tier (mean 64 where it was 67
on Medium, 63 of 68 on Low, 65 of 66 on High) and the UFO's brightest part over the sign on Low and High (5 to 6 less, its mean 7 to 9 more). At the first level of
0.1 that was 6 of 30 cases on Medium (an earlier count here said 5), the worst the astronaut over the sign at 55; it is 1 now, and 2 on Low and High. The strip of hills measured has a mean of 30, over the 18 above: it has the lit crest in it.

### Brick by Brick

The rig is a neon cabinet.

| What | Now |
|---|---|
| Tubes (new, `tubes.ts`; one draw call) | phosphor round HOLD and NEXT, violet round LINES, along the arms and down the rails, cyan round the monitor. All stand outside the well. **None near the well is of fire: it would look like the danger lamps** |
| What they do | they swell once at one to three lines, run once through the foil at four, drop to 14 to 25% in danger so that red wins, and go out panel by panel at the top-out; steady with reduced motion |
| COZMC sign (`site.ts`) | the infinity (33 px on a canvas of 343) in a tube of fire on two posts behind the builder, the Bonfire below it. The flag and the truss badges are gone; no stance of the builder covers the infinity |
| World | the shared nebula, violet ridge and night lights; a phosphor grid that fades with distance |
| Bricks | they keep their sunlight through `litBy()` |
| The hanging plate | a short phosphor tube at each end, at half its light |

**Neon bricks** (30 Dec 2026, the founder's call after playing on a phone: what had landed was nearly black there). Landed bricks and the small
pieces now glow in their own colour, face and edge, where they used to be "unpowered" and dusty; the falling piece is brighter still and the only
one with a white rim. The landing mark has longer, wider dashes and a faint fill. Mean difference from the dark well on Medium, classic suit:
landed 110 (was 66), landing mark 160 (was 122), next pieces 138 (was 102), falling 164 (was 139). Lit lines and the grey top-out are as before.

**Checked** (29 Dec 2026, no graphics card): replays Medium seeds 1 and 2 with both ways of starting, Low, High and reduced motion seed 1, and Medium
seed 2 drawn 576 px wide, where the plate shows: different: 0. 90 classic pictures, none different. No brick, ghost or small piece has less contrast than
un-themed, on any tier, in any suit. The danger lamps have less margin against the HOLD tube, because a tube now stands there; the red strips and
arrows are as clear as before. In play: High 34,752 triangles and 43 draw calls (55,110 and 82 in the still picture after a run), Medium 17,448
and 36, Low 11,694 and 28; shaders alive 30, 27 and 25. Texture memory 37.2 MB (it was 39.7), 22.9 and 13.6.

### One family, after dark

- The COZMC sign's frame is the same tube of fire in all three (`TUBE.fire`, `TUBE.fireCore`, 0.6 wide, light 1.5). Its halo is narrower in Moonshot, because
  the wordmark's clear space begins just inside the board.
- A standing billboard has the same phosphor tube (0.42 wide, light 0.9, always at half the face's light) in Moonshot and Moon Bounce; Brick by
  Brick's small plate has only its two ends.
- One nebula, one violet crest, one pair of lights. The grid's strength is set by eye for each game's ground: 0.15, 0.17 and 0.22.
- The word COZMC stands in one place only, Moonshot's launch sign on a canvas 591 px wide or more; the other
  signs carry the infinity, about 18 units wide (33 px on a canvas of 343).

`tests/arcade-after-dark.test.ts` holds the first two and the lights.

**Checked on the three together** (29 Dec 2026): replays Medium seeds 1 and 2 with both ways of starting and Low seed 1, for each game, and Moonshot 400 px wide
with its boards in view: different: 0. `prebake.mjs` run again for all three, and `crew-suits.mjs`, gave the same files byte for byte; the marks are the
same as in `public/`. The browser tests `headers`, `site` and `offline-arcade` pass.

**Checked again after the founder's approval** (29 Dec 2026, no graphics card), with the darker cloud behind Moonshot's aiming words, the dimmer signs of
Moon Bounce's reduced motion, the smaller helmet maps on High and the `main` of that day merged in: replays of each game on Medium seeds 1 and 2 with both ways of
starting, Low, High and reduced motion seed 1: different: 0. Triangles, draw calls and shaders are the figures above. The pictures made beforehand are fresh for all three
games and the builder's suits; Brick by Brick's pictures are the same in every pixel, and so are Moonshot's in flight
(two moments) and Moon Bounce's with motion on (three). `npm test`, the wallet sign-in test and the browser tests `headers`, `site` and `offline-arcade` pass.

Not checked for either: a real graphics card, phones, Safari, Firefox, how the glow, the deck's swell or the thinning cloud feel in motion, a person playing.

## The COZMC theme (the first one, 27 Dec 2026)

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
well, the racks and the monitor are untouched. (The "Advertise your token here" plate that hangs between the hold rack and the
lines board came later and is not part of the theme: see "Billboards".)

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
  own start, Moonshot's maps were 72.2 MB on High, 41.8 MB on Medium and 31.7 MB on Low; they were 71.8, 41.4 and 31.4 MB
  before the theme, so High and Medium were over the 64 and 32 MB aimed at before it. (They have been brought down since:
  see "Texture memory of Moonshot and Moon Bounce".)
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
  0.4 MB. Moonshot's High and Medium and Moon Bounce's High were over before the theme. Moonshot's Medium and Low are inside
  now, and since 29 Dec so is its High (see "Texture memory of Moonshot and Moon Bounce"); Moon Bounce's High never was over, counted rightly.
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

The rule for all three (28 Dec 2026, the founder's): **a space for a billboard in every game, in the background, that takes nothing
from the play.** So each sign stands behind everything the game draws, covers no word, number, lamp, pad or hazard, never flashes and
never moves, and gives its light up when something of the game comes near.

| File | What it gives |
|---|---|
| `src/arcade/billboards.ts` | the words, the switch `BILLBOARDS.enabled`, the two shapes of sign (`board`, twice as wide as high; `plate`, four and a half times), the drawing (`paintAdvert`, on a 2D canvas), the brand's colours and type, and the plain rules: which board Moonshot's camera is nearest (`roadsideIndex`), how much light a sign keeps with something near (`gapTo`, `powerAt`), how fast that changes (`easePower`), when a sign is too small to read (`advertFits`). No three in it |
| `src/arcade/gfx/billboard.ts` | `createAdvertFace()`: the sign as one upright plate. It is the marks' own kind of plate (`picturePlates` in `brand.ts`) with the same shader, so a sign costs a game no new shader: lit by the sun, with light of its own of 0.6 as the marks have, and never drawn brighter than 0.68, which is under the glow pass and under the words the game writes. `setPower()` dims it; `dispose()` gives back the geometry, the material, the picture and the canvas |
| `moonshot3d/billboards.ts`, `moonbounce3d/billboard.ts`, `brick3d/rig.ts` | where each game's sign stands |

| Game | Where | Size on screen (of 192 across) | Its light | Not shown |
|---|---|---|---|---|
| Moonshot | a matt black board on two tall posts, 38 units behind the play plane, as the launch site's sign stands. Its face is rows 79.5 to 102.5: above everything that lies on the ground (pads and their arrows, rocks, the flags' numbers). Every 300 m from 250 m on (`firstRoadsideX` 520, `roadsideSpacing` 600), midway between two distance flags each time. The boards stand further apart than the picture is wide, so one board is built and stood wherever the camera is nearest | 46 by 23 (it was 64 by 32) | 0.8 of the face's own; down to a twentieth of that as the astronaut or anything on the course (but a crater) comes within 7 pixels of its edge, all of it back from 26 pixels on (the astronaut counts 8 pixels larger); a word the game writes: dark at 4 pixels, all of it back from 14. With reduced motion: one light, 0.2 | under 95 px wide (a canvas under 397 px) |
| Moon Bounce | a plain black board on one mast, 43 units behind the court at its right edge, in front of the ridge (rows 101.4 to 123.4, x 139 to 183) | 44 by 22 (it was 52 by 26) | 0.7; down to 0.04 of that as the astronaut or a live alien comes within 8 pixels, all of it back from 26 pixels on. With reduced motion: one light, 0.05 | under 95 px wide (a canvas under 415 px, so phones held upright) |
| Brick by Brick | a plate hung in the gap between the hold rack and the lines board (rows 45.6 to 53.2, x 11.9 to 46.1), between the two rods the lines board hangs on. **Always there.** It is the one place on the cabinet where nothing of the game is ever drawn and two lines can be read; it covers the little Earth that showed through that gap. The monitor at the right foot is what it was before the signs: its meter, and the messages | 34.2 by 7.6 | 0.8; 0.22 in danger and after the top-out, when the red lamps must be the brightest thing on the rig. With reduced motion: one light, 0.4 | under 95 px wide (a canvas under 534 px) |

**No free space in Brick by Brick, honestly.** The cabinet is full: the well, HOLD, NEXT, LINES with COMBO under it, the monitor and the
builder's corner take everything but two gaps eight and nine rows high and the picture's outer edge. The gap that was chosen is the larger
(9 rows, 37 units between the rods); a board of a size like the other two games' does not fit anywhere without covering something
of the game. Other places looked at: the empty lower rows of the NEXT rack (inside a game panel, under the queue: it would read as a
fourth piece's place), behind the builder (the astronaut hides half of it), the gap over the monitor (8 rows, with the monitor's handle
and leads in it, and right above the messages). So Brick by Brick's sign is small: its letters are about 9 px high on a picture 768 px
wide, and it is not shown at all under 534 px.

A sign's light never jumps. It is dark within a fifth of a second and back over a second and a half (`easePower`; Brick by Brick: half a
second and under four seconds), so a sign does not blink, however often something passes. That is the only thing about a sign that changes;
nothing on it moves.

**To switch every sign off:** set `enabled: false` in `BILLBOARDS` (`src/arcade/billboards.ts`) and build. No canvas is drawn, no texture is
made, no part is built, and the pictures are what they were before the signs: on High, Medium and Low, 21 pictures (6 of Moonshot, 6 of Moon
Bounce, 9 of Brick by Brick) from a build of commit `18170205` with the switch off were compared with the same pictures of the commit before
the signs (`27de93bb`), and every one is the same number for number. (Moonshot's memory work, below, came after that commit and changes
Moonshot's pictures a little with the signs on or off; it does not touch the signs.)

**Colours and type are the brand guide's.** Panel black `#070707`, the guide's line grey `#2c2c2c`, bone `#f1efe6` for the first line,
phosphor `#8dff6a` for the second, phosphor deep `#2c6b1f` for the corner marks; the boards' frames and posts are the same panel black and
line grey (a test fails on any other colour). The small "COZMC ARCADE" line is gone: at a sign's size it was a smudge, and no COZMC mark can
take its place, because the guide wants the wordmark at least 120 px wide and a sign is 137 to 184 px wide in all. The two lines are larger
for it. The type is **Saira, bold** (condensed on a board, as the guide sets headlines; semi-expanded on the plate, which is low and wide).
**Saira is not in the repository**: the site's pages take it from Google Fonts, an address they already use (`index.html`), and the sign
uses it only where the page has it. Nothing new is fetched and nothing was added to the content policy. If the type is on the page when the
game is built (the usual case: the site's own text is Saira), the sign is drawn in it at once. If it is declared but still on its way, the
sign is drawn in the visitor's system face and once more when the type has come (`whenSaira`: one small upload, no shader, no random
number, and building never waits). A page that declares no Saira (the tools' bare page) keeps the system face.

What it costs, measured (software drawing; the figures are counts, not speed):

| | Moonshot | Moon Bounce | Brick by Brick |
|---|---|---|---|
| Triangles while the sign is in the picture | 46 (board, two posts, face, the tube round it) | 26 (board, mast, face) | 12 (backing, face) |
| Draw calls | 3 | 2 | 2 |
| Shaders | none | none | none |
| Picture memory | 0.38 MB (Low 0.17 MB) | 0.38 MB (Low 0.17 MB) | 0.21 MB (Low 0.09 MB) |
| Busiest picture, High / Medium / Low | 59,209 / 23,769 / 13,811, as before (the limit is 60,000 / 24,000 / 14,000). The tool's canvas is too narrow for a board; one on top of the busiest picture adds 38 | 59,855 / 23,861 / 13,782, as before the move (before the signs: 59,829 / 23,835 / 13,756) | 34,720 / 17,428 / 11,662 (before the signs: 34,708 / 17,416 / 11,650), the sign in every one |
| Texture memory, High / Medium / Low | 59.96 / 30.72 / 22.89 MB of maps (see "Texture memory of Moonshot and Moon Bounce") | 35.72 / 25.56 / 20.48 MB of maps, counted the same way | 58.8 / 27.8 / 16.9 with the shadow map and the screen-sized targets (before the signs: 60.6 / 27.6 / 16.8; High lost its large Earth, 2.0 MB) |

All of it is inside the triangle limits (60,000 / 24,000 / 14,000).

Checked in pictures (Medium, 768 px, with Saira on the page): each sign can be read at that size and stands behind everything the game
draws; Moonshot's board is clear of the pads, their arrows and the flags' numbers in the pictures taken, and dark with the astronaut or the
octopus beside it; Moon Bounce's is dark with aliens in front of it; Brick by Brick's is beside no word and dim in danger and after the
top-out. With 3D on at a width where the signs show, each game's replay against the pixel game is the same in every frame (see "What was
checked"). Not checked: a person playing with the signs in view (whether Moon Bounce's board still draws the eye at the right edge, where
aliens come in; whether the dimming is pleasant in motion; whether Brick by Brick's small plate is worth having), the late arrival of the
type on a real connection (shown by the tests' stand-in and by a page with the font declared and not yet loaded), a real graphics card,
phones, Safari and Firefox.

## Sound

The games' sounds are made on the spot by `src/arcade/sfx.ts` (short square, triangle and saw notes and a burst of noise); there are no
sound files. The whole site shares it (the arcade, and the unlock and burn jingles). Since 27 Dec 2026 it also:

- **wakes the audio context** when a sound is wanted. Browsers start it suspended until the visitor has pressed something, Safari
  "interrupts" it after a call or a change of tab, and a browser may close it: it is resumed, or made anew. A browser that refuses or has no
  audio leaves the page silent and working;
- **hands a context that cannot play nothing** (28 Dec). A sound asked for while the context is suspended or interrupted used to be given
  to it all the same; it waited there, and every sound asked for meanwhile rang at the same instant when the context woke. Now such a sound
  is kept by the kit for 150 ms at most (8 at most): long enough for the first press of a visit, whose context wakes a moment after the
  press, and no longer. What is older is dropped, so nothing bursts;
- **owns the notes that come later and the sounds still ringing.** A melody is `sfx.sequence(notes, spacing, ...)`, not timers of the
  game's own. Mute, and in the three 3D games a new run (`sfx.runStart()`), the game-over notes (`sfx.runOver()`) and leaving the game
  (`sfx.leave()`, called from each game's `destroy()`) silence at once what is ringing, and a note that was waiting never sounds afterwards;
- **leaves the other games as they were** (28 Dec). `sfx.start()` and `sfx.over()` are the plain rising and falling jingles again and
  silence nothing. For a day they also silenced whatever was ringing, which cut sounds short in Belt Breaker (the extra life) and Nightshift
  Salvage (a cleared lane, the ferry), where they are played in the middle of play. Only Moonshot, Moon Bounce and Brick by Brick call
  `runStart()` and `runOver()`; a test fails if another game or the site's jingles call anything that silences;
- **rings at most 24 sounds at a time**; the oldest gives way;
- **passes every sound through one soft limiter** (28 Dec): a wave shaper that leaves a sum under 0.5 exactly as it is (ordinary play is a
  few sounds of 0.06 to 0.12 each) and bends anything louder over so that it never passes 0.98. Twenty-four sounds at the loudest allowed
  (6.0 together) used to clip; now they cannot. No delay and no pumping, as a compressor would have; a browser without a wave shaper plays
  as before;
- **gives every note a rise of a few milliseconds**, so a square wave no longer begins with a click, and bounds a note's length (4 s) and
  loudness (0.25);
- **draws its noise from a random stream of its own.** Before, a crash sound drew over ten thousand numbers from `Math.random`,
  which Free Play's course shares, so the same Free Play run went differently with sound on and off. Daily runs were never affected (their
  course has its own seeded stream).

`sfx.setPaused(on)` is there for a game with a pause: nothing sounds while it is on, and what was waiting does not come back. **Moonshot,
Moon Bounce and Brick by Brick have no pause**, so nothing calls it yet; the three games that do pause (Belt Breaker, Reaper Relics,
Nightshift Salvage) were not touched. The notes of each cue are the ones the site always had (`tests/arcade-sfx.test.ts` keeps them).

What is still different for the other games, compared with the commit before the sound work (`27de93bb`): the few milliseconds of rise on
every note, the limiter (nothing, in ordinary play), a jingle's later notes being dropped by mute at once, and a jingle's first note
sounding at once and not a moment later. Nothing of theirs is cut short.

Checked: `tests/arcade-sfx.test.ts` (25 tests, in `npm test`) runs the real file against a stand-in for Web Audio with a clock the test
turns: a hit and a long tone ring on through `start()` and `over()`, and waiting notes still come; three seconds of sounds asked of a
context that is held back hand it nothing, and nothing sounds when it wakes five seconds later; a sound asked for 40 ms before the context
wakes sounds once; 151 ms is too late, 150 ms is not; mute, pause, a new run and leaving forget what was held; the limiter's curve is
exact up to 0.5, never bends back and stays under 0.98 for any sum. In a real Chromium (27 Dec, headless, so nobody heard it): a
suspended context was running again as soon as a sound was wanted; a closed one was replaced; pause, mute and leaving left nothing ringing;
never more than 24 sources alive.
This headless Chromium starts an audio context running without any press, also when told to wait for one, so "held back, then woken"
was shown only by the stand-in tests, not in the browser. The limiter and the held-back sounds of 28 Dec were not run in a browser at all.

Not checked: how any of it sounds. Loudness, the rise at the start of each note, the limiter under a real pile of sounds, and whether the
cues still feel right need a person with speakers or headphones; so do Safari and phones, where the "interrupted" state comes from.

## Texture memory of Moonshot and Moon Bounce

Aimed at: 64 MB on High, 32 MB on Medium and Low, for the maps and the shadow map together (as Brick by Brick counts: `ground.ts`).
Measured with `mem-theme.mjs` (the site's own start, after one whole run, a picture 768 px wide; software WebGL), in MB:

| | Maps | Shadow map | Maps and shadow map | Screen-sized targets | All |
|---|---|---|---|---|---|
| High, before | 72.58 | 4.00 | 76.58 | 19.12 | 95.70 |
| High, 28 Dec | 70.58 | 4.00 | 74.58 | 19.12 | 93.70 |
| High, 29 Dec (Medium's hills and soil) | 65.96 | 4.00 | 69.96 | 19.12 | 89.08 |
| **High, now** (the helmet at 512) | 59.96 | 4.00 | **63.96** | 19.12 | 83.08 |
| Medium, before | 42.22 | 1.00 | 43.22 | 4.93 | 48.15 |
| Medium, now | 30.72 | 1.00 | 31.72 | 4.93 | 36.65 |
| Low, before | 31.89 | 1.00 | 32.89 | 3.33 | 36.22 |
| Low, now | 22.89 | 0.00 | 22.89 | 3.33 | 26.22 |

What was taken away (28 Dec 2026), none of it something a picture shows:

- **The surfaces' two arrays are 128 a layer on Medium and Low** (they were 256 on every tier): 8.0 MB less. A tile of a surface is 8 to 16
  units, which is 27 to 80 px of a Medium or Low picture, so the 256 level was never the one drawn (`layerSize` in `moonshot3d/index.ts`,
  `bakeDetails(..., layer)` in `gfx/bakes.ts`). High keeps 256. Moon Bounce and Brick by Brick are unchanged.
- **The Earth's map is 512 by 256 on every tier** (High and Medium had 1024 by 512): 2.0 MB less. The globe is 19 units across, 127 px of
  the largest picture, and shows half the map. Brick by Brick's High, which borrows Moonshot's sky and shows the Earth at half that size,
  shares it (2.0 MB less there too).
- **The sky's nebula is 512 by 256 on Medium** (it was 1024 by 512): 1.5 MB less. It is a soft cloud with no stars in it; the stars are points.
- **Low keeps a 16 by 16 shadow map**, not 512 by 512: 2.0 MB less. Low shows no shadows (their strength stays 0), so the map is never seen.

The pictures made beforehand were made again with `prebake.mjs`: three new files (the arrays at 128), two gone (the large Earth), every
other file the same byte for byte; Brick by Brick's list lost its large Earth too. With them, no map is drawn at start-up on any tier
(148 of 148 copied from pictures; Brick by Brick's High 88 of 88).

How much a picture changed, five moments a tier, the build before against the build after (numbers of 255): Medium, a mean of 0.19 and at
most 163 of 442,368 pixels more than 4 apart (worst 28: the sky, by one step, and a few edge pixels); Low, at most 853 pixels different at
all, at most 32 more than 4 apart (worst 16), and the picture with no ground in it the same in every pixel. High was not compared: only its
Earth changed.

And on 29 Dec, on High only: **the helmet's two maps are 512 by 256** (they were 1024 by 512): 6.0 MB less. The helmet is about 75 px across on
High's 1280 px picture and shows half the way round, so that is still over three texels a pixel. Eleven High pictures 1280 px wide, all six suits in them,
before against after: a mean difference of at most 0.004 of 255, at most 317 of 1,228,800 pixels more than 4 apart, all on the helmet and what it
mirrors; side by side and enlarged no difference was seen. Medium's and Low's pictures are the same in every pixel. `prebake.mjs` run
again left the 18 large helmet pictures out and gave every other file the same byte for byte.

**Where it stands.** All three tiers are inside for the maps and the shadow map: High 63.96 of 64 MB (0.04 MB to spare: a new map on High needs
something else to go), Medium 31.72 of 32, Low 22.89 of 32. With the screen-sized targets they are 83.08, 36.65 and 26.22. What is left on High: the
suit's two maps at 1024 (10.7 MB), the surfaces' arrays at 256 (10.7 MB), the ground and the hills, the light all round (4.0 MB), the
hazards' own maps.

**Moon Bounce**, counted the same way (MB):

| | Maps | Shadow map | Maps and shadow map | Screen-sized targets | All |
|---|---|---|---|---|---|
| High | 35.72 | 4.00 | 39.72 | 19.12 | 58.84 |
| Medium | 25.56 | 1.00 | 26.56 | 4.93 | 31.49 |
| Low | 20.48 | 1.00 | 21.48 | 3.33 | 24.81 |

It was never over. The 73.4 MB these pages gave for its High came from its own tool, which counted the smaller copies of many maps twice, added the
screen-sized targets, and used the tools' start, which keeps more suits' pictures at hand than the site does. Nothing was taken away from it. (The figures of 72.9, 73.4, 28.x and 20.x MB for Moon Bounce in the
older lists on this page were counted that way.)

## What was checked, and what was not

Checked, in a browser without a graphics card (the processor drawing):

- Gameplay is unchanged: a bot's runs of the original game, replayed with 3D on, give the same state, score line,
  events and count of random numbers in every frame, on Medium and Low, with the site's own way of starting.
  Again on 28 Dec 2026, after the signs were moved and Moonshot's maps made smaller (commit `c9fea2ff`): seeds 5 and 6 on
  Medium and 7 and 8 on Low, all three games, 42,823 frames, none different. And with the picture wide enough for the signs
  to be in it (the tools' own picture is too narrow for one): Moonshot 400 px wide on Medium (a board in 868 of 3,279
  frames) and on Low (1,152 of 3,393), Moon Bounce 480 px wide (in all 4,140), Brick by Brick 640 px wide (in all 3,256):
  none different.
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

## The covers

The three games' cover pictures (`public/assets/<game>/cover.webp`) are stills from these models: `scripts/arcade-covers/README.md` says how to draw them again.
