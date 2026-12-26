The art for Brick by Brick. To change it, replace a PNG here under the same name and rebuild. A missing, broken or wrong-size file falls back to the code drawing.

brick-active.png  7 x 7      one brick of the falling piece   (grey: the game adds the colour)
brick-locked.png  7 x 7      one settled brick                (grey)
brick-ghost.png   7 x 7      landing outline, clear centre    (grey)
brick-mini-5.png  5 x 5      brick in HOLD and the first NEXT (grey)
brick-mini-4.png  4 x 4      brick in the other two NEXT      (grey)
cabinet.png       192 x 144  everything around the board      (colour; the board area stays clear)

Grey 128 is the piece's own colour, 0 is black, 255 is white. Pixels are fully solid or fully clear.
The code draws the falling outline over brick-active.png, darkens settled bricks and lightens dark ghosts.
Drawn by src/arcade/games/brickByBrickArt.ts.
