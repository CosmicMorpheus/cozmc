#!/bin/sh
# sh go.sh <scene> <round> [more for render.mjs]: build, then draw into ../rounds/<round>.png
cd "$(dirname "$0")" && node build.mjs && s=$1 && r=$2 && shift 2 && node render.mjs $s ../rounds/bounce/$r.png "$@" 2>&1 | grep -vE "^picture|scene ready"
