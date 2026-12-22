#!/usr/bin/env bash
# Measure and map terrain for several seeds: maps.sh <tag> [seeds...]. Pictures go to shots/<tag>-<seed>.png
bash "$(dirname "$0")/sync.sh" >/dev/null; . "$(dirname "$0")/env.sh"; T="$(cd "$(dirname "$0")" && pwd -W)"; cp "$T/terrain.mts" "$W/"; cd "$W"; tag=$1; shift
for s in "${@:-Elysium}"; do npx tsx terrain.mts "$W" "shots/$tag-${s// /}" "$s" 2>&1 | grep -v notice; done
python - "$tag" <<'P'
import glob,os,sys
from PIL import Image
for f in glob.glob('shots/'+sys.argv[1]+'-*.ppm'): Image.open(f).save(f[:-4]+'.png'); os.remove(f)
P
