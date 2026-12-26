# Building the photo map on a Windows laptop

Not started. Nothing here costs money: the finished map stays on the laptop or the portable drive until the owner says to put it online.

## For the owner

1. **Install the Claude desktop app** from https://claude.com/download and sign in with the same account.
2. **Make a folder** called `Playnes` straight on the C: drive (`C:\Playnes`). Avoid Desktop and Documents: OneDrive may try to copy everything in them.
3. **Plug in the portable drive** and note its letter in File Explorer (for example `E:`).
4. In the Claude app, click the **Code** tab, choose **Local** (not Cloud), then **Open folder...** and pick `C:\Playnes`.
5. **Paste this message** (change the drive letter if yours isn't E):

   > Set up the Playnes project from github.com/wordnerd235/Playnes, branch claude/awesome-pasteur-jvhruw, in this folder.
   > Read docs/LAPTOP-MAP.md and docs/HANDOFF.md first. My portable drive is E:. Install what's missing, asking me first.
   > Then build ONE airport as a test and tell me the download size, the time and the space it used. Don't upload anything.

6. Claude asks before it installs or runs things. Read each request, and allow it if it matches the job.

For the long build later: keep the laptop plugged in, and in Windows Settings > System > Power set sleep to **Never** while plugged in. Leave the lid open.
Work in one place at a time: when the laptop session is working on the project, leave the cloud chat alone, and the other way round.

## For Claude on the laptop

- **Written on Linux, never yet run on Windows.** The builders use pathlib, worker processes behind `__main__` guards, and no Linux-only calls. Expect small surprises; fix them so they still work on Linux.
- Install (ask first): Git, Node 22, Python 3.13 (64-bit). In a venv: `pip install numpy pillow scipy shapely requests rasterio pyarrow laspy lazrs mapbox_earcut DracoPy`. Then `npm ci`.
- Set `PYTHONUTF8=1` (the scripts read text files without naming an encoding; Windows would not use UTF-8).
- The scripts' usage lines are for bash. In PowerShell set variables with `$env:NAME = "value"` first.
- **Folders**: `<out>` outside the repo. Work on the internal drive (many small files), move finished areas to the portable drive. Check the portable drive's format: exFAT wastes a lot of
  space on small files, NTFS doesn't. **Never reformat it**: it may hold the owner's own files. Check free space before each step.
- **No uploads, no Cloudflare or Google keys.** `photo_r2.py`, `photo_upload.py` and `r2_store.py` are not for the laptop (they rely on the cloud session's network for their token).
- **First test, one airport: Mobile (MOB)**, because its box and settings exist and it can be compared with the live one. It needs the national satellite layer around it:
  `photo_us.py` makes just a box with its last argument (`w,s,e,n`). Order of the steps: docs/HANDOFF.md, "1 m photo-map test area", *Build*. Then `photo_split.py`.
- **See it without uploading**: `node tools/serve-maps.mjs <out> 8953`, run the game with `PLAYNES_TEST=3` and `PLAYNES_ENGINE=three`, and open it with `?photomaps=http://127.0.0.1:8953/`.
- Report to the owner in plain words: gigabytes downloaded, minutes, space for working files and for the finished area, and what that means for 424 airports. Ask about a monthly data limit.
- **Still to be written before the whole country can be built** (don't start until the owner says so, and they have picked 2 m, 1 m or 0.5 m after trying Mobile): one command that goes through all the
  airports and carries on after a stop; boxes for all 424 airports; national terrain; the national layer's lower zooms; the game reading the national layer; downloads by region for offline play.
- The national layer (zoom 12, 7.3 GB) is already finished and kept in the project's private storage. It can also be made again from the public source with `photo_us.py`.
- Before stopping: update docs/HANDOFF.md, commit and push to the same branch. Never commit map files.
