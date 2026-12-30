#!/bin/sh
# sh look.sh round [sets]: whole and a crop of the feet, no air
r=$1; shift; node build.mjs; node render.mjs moon-bounce ../rounds/bounce/$r.png --w 640 --n 6 --set maps=2048 "$@" | grep -vE "picture|ready|hips"; node render.mjs moon-bounce ../rounds/bounce/c.png --w 640 --n 6 --set maps=2048 --crop ${CROP:-0.22,0.42,0.52,0.52} "$@" |grep -vE "picture|ready"
cd ../rounds/bounce; python3 -c "
from PIL import Image
a=Image.new('RGB',(1280,480));a.paste(Image.open('$r.png').convert('RGB'),(0,0));a.paste(Image.open('c.png').convert('RGB'),(640,0));a.save('v.png')"
