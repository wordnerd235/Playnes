# Sample models (NOT in the game)

Better playnes and pilots, for the owner to look at first. Nothing here is loaded by the game or
published with it: this folder is outside `public/`.

- `pilot-cap.glb`, `pilot-hair.glb`: made by `scripts/next/pilot.py`, then `scripts/next/slim.mjs`.
  About 11,000 triangles and 2 draws each, one 1024 px picture (plus a 512 px one for shine), 19
  joints. Standing at ease.

The body, its face shapes and its joints come from MakeHuman's art, which is public domain (CC0):
https://github.com/makehumancommunity/makehuman (makehuman/data; see LICENSE.ASSETS.md there).
None of MakeHuman's program code is used. Clothes, hair, cap, painting and shading are our own.

    pip install numpy pillow scipy trimesh embreex
    python3 scripts/next/pilot.py <makehuman>/makehuman/data pilot.glb cap|nocap
    node scripts/next/slim.mjs pilot.glb models-next/pilot-cap.glb 11000 <folder with meshoptimizer>
