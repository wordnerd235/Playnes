#!/bin/bash
# Builds Test3's playnes: shapes and baked shadows, seats and doors (src/next/rig-<id>.ts), then
# the painting, into public-next/models.  bash scripts/next/build.sh latitude g700 ...
# TMP=<folder> keeps the unpainted builds; FAST=1 skips the baked shadows (for a quick look).
cd "$(dirname "$0")/../.."; export D=${TMP:-$(mktemp -d)}; mkdir -p "$D" public-next/models
one() {
  rm -f "$D/$1.glb"
  NEXT=1 OUT_DIR=$D RIG_OUT=src/next/rig-$1.ts node scripts/build-models.mjs $1 | grep -v "^$1.glb"; [ -f "$D/$1.glb" ] || { echo "$1: NOT BUILT"; return 1; }
  p=scripts/next/paint_jet.py; [ -f scripts/next/paint_$1.py ] && p=scripts/next/paint_$1.py
  python3 $p $D/$1.glb public-next/models/$1.glb
}
export -f one; printf "%s\n" "$@" | xargs -P 4 -I{} bash -c 'one {}'
