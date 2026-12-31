# Seven clean game covers — production contract and status

**None of the seven replacement covers was generated in this review round.** This folder is an asset specification and source audit, not a finished art pack. Do not wire missing clean-cover paths into production. Keep the working original-image/canvas fallbacks.

## Measured input issue
The supplied Reaper Relics source is 1024 x 768, not 1280 x 960 as the package README implies. The other six supplied covers are 1280 x 960. All seven are JPEG references; they are not the original repository WebP masters. An incoming ZIP containing better source files should take precedence after version verification.

## Output contract
1280 x 960, 4:3, RGB WebP, no transparency, maximum 250,000 bytes. Derivative 640 x 480. Keep the full frame. No title, logo, numerals or signs, including markings on suits, balls, ships and equipment. Website titles remain HTML. No redrawing, recoloring or imitation of the protected wordmark, BEX artwork, Originals or Guardians. If scene fidelity and asset protection cannot both be achieved, mark that game skipped with the exact reason; never substitute a made-up scene.

Keep key action/faces inside the 6% inset and top two thirds. Use a calm, dark lower-left title area. The proposed pixel coordinates are in the brand addendum. Do not use a whole-image darkening pass as a substitute for composition.

## Exact paths and reference notes

### Moon Bounce
- Main: `public/assets/moon-bounce/cover-clean.webp`
- Small: `public/assets/moon-bounce/cover-clean-640.webp`
- Source: `3-game-covers/moon-bounce-cover (current, Moon Bounce).jpg` (1280 x 960).
- Observed scene: White/green astronaut on a small circular platform; red and green aliens; luminous grid and planetary backdrop.
- Status: **not generated**.

### Brick by Brick
- Main: `public/assets/brick-by-brick/cover-clean.webp`
- Small: `public/assets/brick-by-brick/cover-clean-640.webp`
- Source: `3-game-covers/brick-by-brick-cover (current, Brick by Brick).jpg` (1280 x 960).
- Observed scene: White/green astronaut with multicolored falling block stacks, green/purple starfield and gridded floor.
- Status: **not generated**.

### Moonshot
- Main: `public/assets/moonshot/cover-clean.webp`
- Small: `public/assets/moonshot/cover-clean-640.webp`
- Source: `3-game-covers/moonshot-cover (current, Moonshot).jpg` (1280 x 960).
- Observed scene: White/green astronaut propelled diagonally from a bright launch effect; grid, distant Earth and black-hole scene.
- Status: **not generated**.

### Infinity Maze
- Main: `public/assets/stardust-run/cover-clean.webp`
- Small: `public/assets/stardust-run/cover-clean-640.webp`
- Source: `3-game-covers/stardust-run-cover (current, Infinity Maze).jpg` (1280 x 960).
- Observed scene: Purple-hooded Reaper runner with cyan eyes in the existing purple/lime maze; companion chomp figure and stars.
- Status: **not generated**.

### COZMC Billiards
- Main: `public/assets/cosmic-pool/cover-clean.webp`
- Small: `public/assets/cosmic-pool/cover-clean-640.webp`
- Source: `3-game-covers/cosmic-pool-cover (current, COZMC Billiards).jpg` (1280 x 960).
- Observed scene: Cratered moon cue ball, wooden cue, black-hole-styled dark ball and orbital pool table; remove the ball numeral too.
- Status: **not generated**.

### Reaper Relics
- Main: `public/assets/reapers-relics/cover-clean.webp`
- Small: `public/assets/reapers-relics/cover-clean-640.webp`
- Source: `3-game-covers/reapers-relics-cover (current, Reaper Relics).jpg` (1024 x 768).
- Observed scene: Detailed Reaper beside floating relic tiles, eclipse gate, violet/green sky and existing relic tray; no invented character.
- Status: **not generated**.

### Nightshift Salvage
- Main: `public/assets/nightshift-salvage/cover-clean.webp`
- Small: `public/assets/nightshift-salvage/cover-clean-640.webp`
- Source: `3-game-covers/nightshift-salvage-cover (current, Nightshift Salvage).jpg` (1280 x 960).
- Observed scene: White salvage tug, blue-panel satellite, detached module, glowing ring, rocks and Earth horizon; retain the existing low-poly scene.
- Status: **not generated**.

## Handoff acceptance

Check each image at 100% for stray lettering and identity changes; compare it to its own original, not to another game. Confirm that the 6% inset and title area work in the actual GameThumb. Validate dimensions, byte size, RGB mode and derivative naming. Load normal art, force a missing image, and restore it to confirm recovery. The file checker supplied here validates only mechanical properties. It cannot certify visual fidelity, absence of lettering or protection of the original artwork.

## Integration note

The supplied REQUEST says to add `coverArtClean` in each game descriptor and expects a small copy checked by `tests/game-covers.test.ts`. The actual branch code and tests were not in this package, so Claude must confirm the current loader/test contract before editing. No source code is changed by this handoff.

## Other uploads

COZMC-Puzzle.gif is explicitly excluded and not included in this ZIP. The existing homepage puzzle implementation is a separate asset and should not be replaced with that file. User-supplied Zodiac masters and other approved art remain untouched. The source-card PNGs in the input are reference renders, not permission to regenerate the art.
