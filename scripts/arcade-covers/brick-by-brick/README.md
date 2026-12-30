# Cover studio

Still covers (1280 x 960) from the games' own 3D models. Not part of the site. The models are read from this repository; the finished covers were drawn from commit 22cf1111 (`SITE=/other/clone node build.mjs` for another).

    sh go.sh moonshot r20 --w 800 --n 12                       # build and take a quick look: ../rounds/r20.png, about 55 s
    node render.mjs moonshot ../final/moonshot.png --w 1280 --n 96   # the final, about 4.5 minutes (run node build.mjs first)
    node render.mjs moonshot x.png --w 1000 --n 16 --crop 0.18,0.45,0.42,0.42   # a close look: left, top, width, height in shares
    more: --no-title, --art file.png (the picture without its title), --set name=number (read in a scene with s.num('name', default)), --set font=silkscreen, --set maps=2048
    python3 opaque.py ../final/moonshot.png                    # last step for a final: no alpha channel
    python3 small.py a.png b.png out.png                       # 312 and 92 px wide, round corners
    python3 check.py a.png out.png                             # under the prize page's gold tag and dark foot, with the 6%, 20% and 76% lines

## A new scene

Copy `src/scenes/moonshot.ts` to `src/scenes/<name>.ts` (found by its file name). `build(s)`, in this order:
1. `s.around(KEY_AROUND)` (what metal mirrors; before anything made with `s.mats`), `s.look({from, at, fov, blur, focus})`, `s.sky(nebulaSky({...}))`.
2. The world: `createGround`, `createRange`, `createStones` (land.ts), `earth`, `blackHole`, `card` (sky.ts), `tube`, `ring` (neon.ts).
3. The things: `createSuit` (suit.ts), `createGun` (cannon.ts), `alien`, `trampoline`, `bricks`, `bonfire` (games.ts; `models-test` shows them all). Any other model: `s.kit` is what the games' create functions want; `s.mats.surface({...})` makes a material. Soft shapes (hands, puffs): `skin()` in shape.ts.
4. Light: `s.shadows(middle, radius)` round what throws shadows (as tight as you can), `s.lamp`, `s.spot`, `s.dome`.
5. After everything is posed: `suit.visor(s.mirror([x, y, z of the helmet], [suit.group.children[1]]))`: the visor mirrors the real scene, its own arm too.
6. Air: `plume`, `sparks`, `streaks`, `ribbon`, `halo` (fire.ts). 7. `s.before.push(suit.group)` puts it in front of the title. 8. `s.grade`.

`seen(x, y, far)` in moonshot.ts gives the point seen at x, y (-1 to 1, right and up) so many units ahead: place things by where they are in the picture. A share of the height h is y = 1 - 2h.

## Posing the suit

`suit.pose({ at, up, front, head: {look, up}, bow, side, twist, left, right, legLeft, legRight, size })`. Call it once: the gloves are made in the first call.
- `at`: the helmet's middle. The helmet's radius is 6, the suit about 28 high. `up`: from the hips to the neck, `front`: where the chest looks, in the world.
- Body axes: x outward, y to the head, z out of the chest. The LEFT arm is on our right when they face us.
- Arm: `to` is the wrist from the shoulder (body axes), or a place in the world with `world: true`; reach is 9.6 times `long` (up to 1.6). `elbow`: which way it bends out. `point`: where the fingers or knuckles look (world), `back`: where the back of the hand looks (world). `hand`: fist, open, loose, grip, or your own `Hand` (glove.ts: three joints for each finger in degrees, four points for the thumb). `size` 1.08 usual, up to 1.7 for a fist at the camera.
- Leg: `to` from the hip in the pelvis's axes, or `world: true`; reach 11 times `long`. `knee`, `ankle` (+ toes down).
- `suit.where` has the helmet, hips, feet, hands and pack afterwards.
- A suit is lying down when `up` is nearly level. Check a new pose with `--crop` before anything else. The scene `suit-test` shows the suit alone.

## What was changed from the games

`build.mjs` (FINER) raises the number of sides and the maps' size while bundling, and makes the boots' caps and soles grey instead of black. `suit.ts` (WHITE): cleaner cloth, and the bands in green instead of the game's blue. The hands are new (the game's are mittens this size cannot carry). The black hole is a painted one in the game's look with a wider disc (`playedHole` is the game's own shader). If a game's file changes and a rule no longer fits, the build stops and says which.

No mark, wordmark, infinity, billboard or score is in any of these pieces; `createSign`, `createBillboards`, `createSite`, `brandPlates` would bring one in: do not use them.

## Brick by Brick (this copy of the studio)

Scene `src/scenes/brick.ts`; `src/wall.ts` has `brickWall` (the brick in real relief), `shards`, `well`. `go.sh` writes to `../rounds/brick/`. The builder guides the cyan bar into the gap; its foot closes the third row, which is the one bright line; two rows of the gap are still open, edged in cyan as the game marks a landing. Handy numbers: `--set drop=` (rows the bar still has to fall; LINE is the lit row), `cx cy cz ax ay fov` (camera), `hx hy hz size` (builder, in the picture and on a plane z), `gx gy gz` (his guiding wrist), `line` (how bright the row is), `ghost`, `high` (where the rails end), `--set air=0` (no sparks or glow).
The scene before the polish: `../rounds/brick/brick-scene-before-polish.ts` and `wall-before-polish.ts`.
