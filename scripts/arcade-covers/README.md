# The three 3D games' cover art

How `public/assets/{moonshot,moon-bounce,brick-by-brick}/cover.webp` were made (30 Dec 2026, approved by Mark): still pictures from the
games' own 3D models, with new gloves, faces, sky and light. Only needed to change a cover; nothing here is part of the site or its build.

Each folder is a complete studio for one cover, with its own README (`moonshot/README.md` is the fullest). They began as one and were
changed separately, so a fix in one is not in the others.

| Cover | Folder | Scene |
|---|---|---|
| Moonshot | `moonshot/` | `moonshot` |
| Moon Bounce | `moon-bounce/` | `moon-bounce` |
| Brick by Brick | `brick-by-brick/` | `brick` |

- Run `npm ci` in the repository first. In a cover's folder: `node build.mjs`, then
  `node render.mjs <scene> ../final/<name>.png --w 1280 --n 96` (about 4.5 minutes), then `python3 opaque.py ../final/<name>.png`.
- The build changes the games' models in memory by rules that must match the code. If a game has changed since, it stops and says so: read the
  models from a clone at 22cf1111, which the covers were drawn from, with `SITE=/path/to/clone node build.mjs`.
  Brick by Brick's bricks turned neon after its cover was drawn, so only that clone gives the same bricks.
- On the site a cover is 1280 x 960 WebP (quality 90, about 220 KB). The prize page lays a gold tag over the top left and a dark fade over
  the bottom: keep the title below 20% and faces above 76% of the height (`check.py` shows both).
- Fonts: Saira and Silkscreen (SIL Open Font License), the ones the site uses.
