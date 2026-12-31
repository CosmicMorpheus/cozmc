"""python3 small.py a.png [b.png ...] out.png : each picture at 312 and 92 px wide with the site's rounded corners, on black, twice as large on screen for looking"""
import sys
from PIL import Image, ImageDraw
*f, out = sys.argv[1:]; s = Image.new('RGB', (len(f) * 430 + 10, 254), (8, 8, 10))
for i, p in enumerate(f):
    im = Image.open(p).convert('RGB')
    for w, x, y in ((312, 10, 10), (92, 328, 10)):
        h = round(w * .75); m = Image.new('L', (w * 4, h * 4)); ImageDraw.Draw(m).rounded_rectangle((0, 0, w * 4 - 1, h * 4 - 1), 14 * 4, fill=255); s.paste(im.resize((w, h), Image.LANCZOS), (x + i * 430, y), m.resize((w, h), Image.LANCZOS))
s.resize((s.width * 2, s.height * 2), Image.LANCZOS).save(out)
