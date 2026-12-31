# Slingshot artwork handoff

## Task for Claude

Integrate the supplied artwork into HumbleShaman’s existing **COZMC → Event Horizon → Slingshot** page (`#/event-horizon`) and its entry cards. Inspect the current renderer and asset loader first. Use the existing game state and animation clock. Keep changes limited to presentation. Test locally with simulated results and return the changed paths, screenshots and test results. Leave deployment to the owner.

Start with [the art sheet](review/Slingshot-art.jpg) and [the one-second loop](review/Playfield-loop.webp). These are layout previews using the supplied game reference. Copy the eight ready-to-use files from [public/assets/slingshot/](public/assets/slingshot/) into the matching folder in the app. Keep `review/`, `source/` and this document outside the public build. No new runtime dependency is required.

## Where each file goes

| File | Source pixels | Placement |
| --- | ---: | --- |
| `cover.webp` | 1280 × 960 | Event Horizon cover and link cards. Use a centered 4∶3 crop and keep the title in page text. |
| `backdrop.webp` | 1024 × 768 | First playfield layer. It contains the starfield, nebulae and a mint star at the winner’s exit. Skip the old static starfield once this image is ready. |
| `pad.png` | 128 × 64 | Transparent launch platform. Align the deck contact point, not the image center. |
| `hole.png` | 192 × 192 | Still version, also the fallback for reduced motion or an unavailable strip. |
| `hole-strip.png` | 1536 × 192 | Eight transparent frames in one horizontal row. Each is 192 × 192. Use one frame at a time in place of the still. |
| `escaped.webp` | 480 × 480 | Transparent illustration beside the confirmed escaped result. |
| `swallowed.webp` | 480 × 480 | Transparent illustration beside the confirmed swallowed result. |
| `share.jpg` | 1200 × 630 | Text-free link image with space on the left for a title. Use [the lettered alternate](optional/share-titled.jpg) if a finished social card is needed. |

The default share image leaves room approximately from `(60,180)` to `(520,450)`. If the site uses a fixed JPEG for link previews, the lettered alternate can be copied as `share.jpg` instead. Avoid adding a second title to it. Use existing Slingshot-specific metadata if available. Check how the site handles previews on its hash route before changing site-wide metadata.

## Canvas placement

Use the column that matches the renderer’s coordinate system. Rectangles are `x, y, width, height` from the top left.

| Layer or point | Logical 256 × 192 | Export 1024 × 768 |
| --- | --- | --- |
| Backdrop | `0, 0, 256, 192` | `0, 0, 1024, 768` |
| Hole destination | `124, 70, 48, 48` | `496, 280, 192, 192` |
| Hole center | `148, 94` | `592, 376` |
| Horizon / disc diameter | `20 / 40` | `80 / 160` |
| Pad destination | `8, 166, 32, 16` | `32, 664, 128, 64` |
| Deck contact on screen | `24, 170` | `96, 680` |
| Deck contact inside pad | `16, 4` | `64, 16` |

Disable canvas smoothing after any resize and use `image-rendering: pixelated` for the playfield. Keep the existing ordering of dynamic effects. Replace each old drawing in its own layer once its asset has decoded. Retain the procedural fallback on a load failure. Avoid doubling the old hole shimmer or drawing both hole versions.

The following example assumes decoded images on a 256 × 192 canvas. The source rectangle always uses the strip’s original pixel units. The loop runs clockwise at 8 fps. Frame zero matches the still.

```js
ctx.imageSmoothingEnabled = false
ctx.drawImage(backdrop, 0, 0, 256, 192)
ctx.drawImage(pad, 8, 166, 32, 16)

if (stripReady && !reducedMotion) {
  const frame = Math.floor(elapsedMs / 125) % 8
  ctx.drawImage(strip, frame * 192, 0, 192, 192, 124, 70, 48, 48)
} else if (stillReady) {
  ctx.drawImage(still, 124, 70, 48, 48)
} else {
  drawExistingProceduralHole()
}
```

## Preserve the existing game

- Keep the flight sprite, every unlocked helmet skin, the menu icon, orbit paths, ring count and radii, multiplier labels, violet pull, exit and result timing under existing game control. The large illustrated helmets appear only on cards and beside results.
- Keep the result message and values as accessible live text. Treat the accompanying illustration as decorative with `alt=""` when the message already conveys the outcome. Reserve square space beside the result and clear it on reset. A display width of 96–160 CSS pixels is a useful starting point.
- Keep the existing transaction, payout, wallet, free launch and random outcome logic unchanged. Exercise visual states with mocks or fixtures only.

## Acceptance checks

1. Compare the waiting state with [Launch.png](review/Launch.png) and flight with [Orbit.png](review/Orbit.png). The pad sits below the helmet, the halo stays concentric with the rings, and the labels remain legible.
2. At phone and desktop widths, check the 4∶3 cover, unobstructed controls, both outcomes and the return to waiting. Verify a non-default helmet skin and a different active ring.
3. Check the 8-frame wrap, reduced motion, and missing-art fallbacks. Confirm there are no duplicate stars, platforms or discs.
4. Run the project’s build and tests. Report any remaining limitations. The supplied previews are offline composites. Live integration still needs verification in the app.
