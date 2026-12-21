# Draws the Slingshot art guides (layout, templates, palette) from the scene's real geometry (src/slingshot/scene.ts at 4x).
# python3 scripts/slingshot/art-guides.py [output folder]; default docs/slingshot-art/guides
import math
from PIL import Image, ImageDraw, ImageFont
import sys, os
OUT=(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '../../docs/slingshot-art/guides')) + '/'
F=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', s)
FB=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', s)
GREEN,CYAN,AMBER,PINK,VIOLET,RED,WHITE='#8dff6a','#59e6ff','#ffb020','#ff8ad8','#b06bff','#ff2d2d','#f1efe6'
def circle(d,c,r,col,w=2,dash=False):
    x,y=c
    if not dash: d.ellipse([x-r,y-r,x+r,y+r],outline=col,width=w); return
    n=max(24,int(r/6))
    for i in range(0,n,2):
        a0,a1=360*i/n,360*(i+1)/n; d.arc([x-r,y-r,x+r,y+r],a0,a1,fill=col,width=w)
def label(d,xy,text,col=WHITE,size=18,anchor='la',bold=False):
    d.text(xy,text,fill=col,font=(FB if bold else F)(size),anchor=anchor)

# 1. play-screen backdrop layout, 1024x768
im=Image.new('RGB',(1024,768),'#020104'); d=ImageDraw.Draw(im)
C=(592,376)
d.ellipse([C[0]-340,C[1]-340,C[0]+340,C[1]+340],fill='#0b0714')
circle(d,C,340,'#3a2a55',2,True); label(d,(790,706),'keep the big circle dark & quiet\n(340 px radius)','#8a7aa8',15)
circle(d,C,336,'#7d7c76',1,True); label(d,(C[0]-60,C[1]+340-28),'waiting orbit r=336','#7d7c76',14)
for r,col,name in [(288,GREEN,'2×  r=288'),(229,CYAN,'5×  r=229'),(171,AMBER,'10×  r=171'),(112,PINK,'100×  r=112')]:
    circle(d,C,r,col,2)
    a=3.72; label(d,(C[0]+math.cos(a)*r+6,C[1]+math.sin(a)*r-10),name,col,15,bold=True)
d.ellipse([C[0]-80,C[1]-80,C[0]+80,C[1]+80],outline=VIOLET,width=1)
d.ellipse([C[0]-40,C[1]-40,C[0]+40,C[1]+40],fill='#000000',outline=VIOLET,width=2)
d.line([C[0]-12,C[1],C[0]+12,C[1]],fill=WHITE); d.line([C[0],C[1]-12,C[0],C[1]+12],fill=WHITE)
label(d,(C[0]+48,C[1]+44),'hole centre 592,376\nevent horizon 80 px across',WHITE,14)
d.rectangle([40,640,152,712],outline=GREEN,width=2); d.ellipse([92,676,100,684],fill=GREEN)
label(d,(40,600),'launch pad\ncentre 96,680','#8dff6a',15)
d.line([860,140,1000,20],fill=AMBER,width=3); d.polygon([(1000,20),(978,26),(992,40)],fill=AMBER)
label(d,(760,60),'winners leave\nthis way','#ffb020',15)
label(d,(16,14),'PLAY-SCREEN LAYOUT  ·  1024 × 768  (256 × 192 game pixels at 4×)',WHITE,16,bold=True)
label(d,(16,36),'Guide only. Rings, labels, astronaut and the violet pull are drawn by code on top of backdrop.webp.','#a9a4b8',13)
im.save(OUT+'backdrop-layout-1024x768.png')

# 2. hole, 192x192 shown at 4x for readability plus the real-size file
h=Image.new('RGBA',(192,192),(0,0,0,0)); d=ImageDraw.Draw(h)
d.ellipse([16,16,176,176],outline=(176,107,255,255),width=1)
d.ellipse([56,56,136,136],fill=(0,0,0,255),outline=(176,107,255,255),width=1)
h.save(OUT+'hole-template-192x192.png')
big=h.resize((768,768),Image.NEAREST); bg=Image.new('RGBA',(768,860),(2,1,4,255)); bg.paste(big,(0,92),big); d=ImageDraw.Draw(bg)
label(d,(14,10),'hole.png  ·  192 × 192, transparent (shown here at 4×)',WHITE,18,bold=True)
label(d,(14,38),'Solid black event horizon: 80 px across, centred.  Glowing disc: out to ~160 px across.\nEverything outside the disc stays transparent. Optional: 8 frames side by side (1536 × 192).','#a9a4b8',14)
bg.save(OUT+'hole-guide.png')

# 3. pad 128x64
p=Image.new('RGBA',(128,64),(0,0,0,0)); d=ImageDraw.Draw(p)
d.rectangle([0,0,127,63],outline=(141,255,106,255)); d.line([64,0,64,8],fill=(255,255,255,255)); d.line([40,16,88,16],fill=(255,255,255,160))
p.save(OUT+'pad-template-128x64.png')

# 4. cover 1280x960
c=Image.new('RGB',(1280,960),'#020104'); d=ImageDraw.Draw(c)
d.rectangle([160,120,1120,840],outline='#3a2a55',width=3); label(d,(176,132),'keep the subject inside here: the card crops and the cover shows ~320 px wide on phones','#8a7aa8',16)
circle(d,(700,470),220,'#b06bff',2,True); label(d,(600,460),'black hole + rings','#b06bff',20)
d.ellipse([360,560,420,620],outline=GREEN,width=3); label(d,(300,630),'astronaut whipping round','#8dff6a',18)
label(d,(16,14),'cover.webp  ·  1280 × 960 (4:3)  ·  no title, no words',WHITE,20,bold=True)
c.save(OUT+'cover-guide-1280x960.png')

# 5. share 1200x630
s=Image.new('RGB',(1200,630),'#020104'); d=ImageDraw.Draw(s)
d.rectangle([60,180,520,450],outline=AMBER,width=3); label(d,(76,196),'space for the word SLINGSHOT\n(we set it, or send your own lettering)','#ffb020',18)
circle(d,(850,315),200,'#b06bff',2,True); label(d,(760,305),'artwork here','#b06bff',20)
label(d,(16,14),'share.jpg  ·  1200 × 630  ·  link preview on X and Discord',WHITE,20,bold=True)
s.save(OUT+'share-guide-1200x630.png')

# 6. palette
pal=[('Space','#020104'),('2× ring / COZMC green','#8dff6a'),('5× ring','#59e6ff'),('10× ring','#ffb020'),('100× ring','#ff8ad8'),('The pull / hole rim','#b06bff'),('Disc hot centre','#fff4c2'),('Disc gold','#ffd13a'),('Swallowed','#ff2d2d'),('Thruster orange','#ff5a1f'),('Text white','#f1efe6')]
P=Image.new('RGB',(900,60+len(pal)*56),'#0d0a12'); d=ImageDraw.Draw(P); label(d,(20,16),'SLINGSHOT PALETTE',WHITE,20,bold=True)
for i,(n,hx) in enumerate(pal):
    y=60+i*56; d.rectangle([20,y,120,y+44],fill=hx,outline='#333'); label(d,(140,y+4),n,WHITE,18); label(d,(140,y+26),hx,'#a9a4b8',14)
P.save(OUT+'palette.png')
print('ok')

# 7. Live burns banner, 1200x160
bb=Image.new('RGB',(1200,160),'#0a0806'); d=ImageDraw.Draw(bb)
d.rectangle([0,0,479,159],fill='#050403'); d.rectangle([0,0,479,159],outline=AMBER,width=2)
label(d,(16,40),'the page writes here:',AMBER,14); label(d,(16,62),'BURNED BY SLINGSHOT',WHITE,14,bold=True); label(d,(16,84),'24,838.14 COZMC','#ffb020',30,bold=True)
label(d,(16,128),'keep this 480 px dark and plain','#8a7aa8',13)
for i in range(14):
    x=520+i*48; d.polygon([(x,160),(x+18,108-(i%3)*14),(x+36,160)],outline='#ff5a1f')
label(d,(540,24),'embers / bonfire glow: brightest at the right and along the bottom',WHITE,15)
label(d,(16,6),'burn-banner.webp  ·  1200 × 160  ·  top of the Live burns panel (scales down to ~360 px wide on phones)','#a9a4b8',12)
bb.save(OUT+'burn-banner-guide-1200x160.png')

# 8. flame icon, 16x16 game pixels -> 64x64
fl=Image.new('RGBA',(16,16),(0,0,0,0)); d=ImageDraw.Draw(fl); d.rectangle([0,0,15,15],outline=(255,176,32,255)); d.point([(8,15),(7,15)],fill=(255,255,255,255))
fl.resize((64,64),Image.NEAREST).save(OUT+'flame-template-64x64.png')
print('ok 2')
