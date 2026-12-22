# Sample models (NOT in the game)

The owner said yes on 22 Dec 2026: the finished ones are in `public-next/` and used by Test3 only.
The pilot is now made by `scripts/pilot/` (see docs/HANDOFF.md, "Test3"); these are the first samples.

Better playnes and pilots, for the owner to look at first. Nothing here is loaded by the game or
published with it: this folder is outside `public/`.

- `pilot-cap.glb`, `pilot-hair.glb`: made by `scripts/next/pilot.py`, then `scripts/next/slim.mjs`.
  About 11,000 triangles and 2 draws each, one 1024 px picture (plus a 512 px one for shine), 19
  joints. Standing at ease.

- `c172.glb`: the sample Cessna 172, inside and out. `c172-with-pilot.glb`: the same with the pilot
  sitting in it (for a look only).

      NEXT=1 OUT_DIR=/tmp/c node scripts/build-models.mjs c172
      python3 scripts/next/paint_c172.py /tmp/c/c172.glb models-next/c172.glb
      python3 scripts/next/pilot.py <makehuman data> sit.glb nocap seat=scripts/next/seats/c172-pilot.json
      python3 scripts/next/seat_check.py /tmp/c/c172.glb sit.glb     (does anything poke through?)

The body, its face shapes and its joints come from MakeHuman's art, which is public domain (CC0):
https://github.com/makehumancommunity/makehuman (makehuman/data; see LICENSE.ASSETS.md there).
None of MakeHuman's program code is used. Clothes, hair, cap, painting and shading are our own.

    pip install numpy pillow scipy trimesh embreex
    python3 scripts/next/pilot.py <makehuman>/makehuman/data pilot.glb cap|nocap
    node scripts/next/slim.mjs pilot.glb models-next/pilot-cap.glb 11000 <folder with meshoptimizer>
