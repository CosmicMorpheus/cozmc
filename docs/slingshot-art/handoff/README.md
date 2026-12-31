# Slingshot art sources

The packaged exports are ready to use. This folder is for future changes. Keep it outside the game build.

- `masters/` holds the five original PNG illustrations. [ART-PROMPTS.md](ART-PROMPTS.md) lists the prompts and reference inputs. The generation tool was OpenAI’s built-in image generator.
- `export-art.cjs` encodes the cover, both result cutouts, and the plain and lettered share cards. The result exports retain alpha, with sub-1% resampling noise cleared.
- `backdrop.cjs` draws a deterministic 256 × 192 starfield and scales it 4× with nearest-neighbor sampling. The orbit and pad zones attenuate the edge clouds.
- `sprites.cjs` draws the launch platform from a mirrored pixel map and generates the rotating accretion disc around a fixed opaque black center. Colors, spiral phases and light falloff are editable.
- `verify.cjs` checks the eight default files, transparency, 4× blocks, deck contact, horizon mask and strip frames. Its luma readings are visual review aids.

## Optional local rebuild

Use Node.js 22.13+ and Sharp 0.35.4 in an isolated working copy. Run from this directory. The commands below write a separate `rebuild` folder, leaving the delivered exports intact.

```sh
npm install --no-save --package-lock=false sharp@0.35.4
node export-art.cjs ./rebuild
node backdrop.cjs ./rebuild/public/assets/slingshot
node sprites.cjs ./rebuild/public/assets/slingshot
node verify.cjs ./rebuild/public/assets/slingshot
```

To check only the delivered files, run `node verify.cjs`. The files in `../review/` are visual references and are outside the rebuild. The launch and orbit proofs reuse the dynamic overlay pixels from the supplied game scenes.
