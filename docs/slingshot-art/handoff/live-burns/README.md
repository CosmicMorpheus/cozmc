# Live Burns pixel sources

Both drawings are editable in these local scripts. The supplied PNG and WebP exports are ready for use.

- `banner.cjs` draws the 300 × 40 logical banner from color ramps, hand-placed contours, deterministic dithering and individual embers. The leftmost 120 columns stay blank.
- `flame.cjs` contains four 16 × 16 pixel maps and a five-color palette plus transparency. The static icon uses the first map.
- `verify.cjs` checks dimensions, formats, the 4× grid, clear margins, frame differences, the still match, lighting and safe area.

To reproduce the runtime assets in a new folder, use Node.js 22.13+ and Sharp 0.35.4. Run from a working copy of this directory.

```sh
npm install --no-save --package-lock=false sharp@0.35.4
node banner.cjs ./rebuild
node flame.cjs ./rebuild
node verify.cjs ./rebuild
```

Run `node verify.cjs` without an argument to check the original exports. The example previews in `../review/` are separate from the site assets.

## In this repository

The game uses the exports in the repository's `public/assets/slingshot/`. The scripts' default folder, `../public/assets/slingshot`, follows the handoff zip's layout and doesn't exist here, so pass a folder: from this one, `node verify.cjs ../../../../public/assets/slingshot` checks the game's copies. The review previews were not added.
