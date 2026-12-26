Finished art for Moonshot. These PNGs are the game's normal look. Replace one and rebuild: no code edit is needed.
A missing, broken or wrong-size file is ignored and the code drawing is used.
The game adds a dark outline, dims earth and hills, gives the satellite a mast and dish, and puts wider flames behind
the fire (moonshotArt.ts, DRESS). The files themselves are never changed.

  fuel-can.png   8x10    good: centre at x, 119, stands on the ground line (124)
  fire.png       9x10    good: same place. #ff6a1a and #ffd13a flicker, and the picture flips
  octo.png       13x10   bad: centre at x, 118, bobs one pixel
  rock.png       9x8     centre of the image, in the sky
  satellite.png  13x5    centre of the image, in the sky. #ff2d2d blinks
  hills.png      384x28  bottom edge on the ground line, repeats sideways (a second, darker layer stays behind)
  earth.png      19x19   centre at 160, 22

Transparent background, hard pixel edges, light from the upper left.
Only Moonshot uses these files: Reaper Relics and Moon Bounce keep their own drawings.
With effects off (localStorage 'cozmc-arcade-fx' = 'off') the original code art is drawn and these are ignored.
