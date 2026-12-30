"""python3 check.py picture.png out.png : the picture as the prize page covers it (gold tag, dark foot) with the 6% edge, 20% and 76% lines, and its size and edges in numbers"""
import sys
from PIL import Image, ImageDraw
im = Image.open(sys.argv[1]); print(im.size, im.mode); a = im.convert('RGBA'); w, h = a.size; o = Image.new('RGBA', a.size); d = ImageDraw.Draw(o)
for y in range(int(h * .77), h): d.line((0, y, w, y), fill=(0, 0, 0, int(230 * min(1, (y / h - .77) / .10))))
d.rounded_rectangle((w * .04, h * .05, w * .53, h * .18), 40, fill=(242, 196, 92, 235)); d.rectangle((w * .06, h * .06, w * .94, h * .94), outline=(89, 230, 255, 200), width=2)
for y in (.2, .76): d.line((0, h * y, w, h * y), fill=(255, 255, 255, 180), width=2)
Image.alpha_composite(a, o).convert('RGB').resize((800, 600)).save(sys.argv[2])
