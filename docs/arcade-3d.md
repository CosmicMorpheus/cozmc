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
