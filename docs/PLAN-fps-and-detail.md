# Plan: more frames per second and a sharper map (Test3 first, then Test2)

Written 22 Dec 2026, after the owner's four iPad speed-test cards. Go-ahead
given the same day; "Where it stands" below says what is built.

## What the four cards say

iPad, version 79e2c28, 3D clouds on "smoother" unless the row says otherwise. The cards don't say
whether they came from Test2 or Test3. Average fps:

| Test | Sharper (2 cards) | Normal (2 cards) |
|---|---|---|
| LaGuardia runway, smoother clouds | 40, 38 | 53, 49 |
| LaGuardia runway, full-detail clouds | 39, 36 | 49, 51 |
| LaGuardia runway, painted clouds | 52, 50 | 60, 60 |
| LaGuardia runway, fewer pixels | 54, 52 | 60, 60 |
| Over New York, smoother clouds | 33, 37 | 40, 44 |
| Over New York, painted clouds | 37, 43 | 59, 54 |
| Over New York, automatic | 42, 44 | 45, 42 |
| After a long flight, fixed | 32, 36 | 47, 45 |
| After a long flight, automatic | 43, 43 | 47, 55 |

1. **The graphics chip is the limit.** The processor needs 4-8 ms of a 17-32 ms frame.
2. **Pixels are the biggest cost.** Drawing two thirds of the pixels on Sharper gives +14 fps at
   LaGuardia. The automatic resolution works: +7 to +11 fps over New York on Sharper.
3. **The 3D clouds cost about 6 ms at LaGuardia** on Sharper (12 fps), and 3-8 ms over New York.
   **The "smoother" clouds of 22 Dec barely helped**: within 6 fps of full detail in every pair,
   and slower in two of the eight. So the cost isn't in how finely the clouds are worked
   out; it's in the fixed work around them.
4. **Over New York, the bigger view costs about 1-6 ms** more than the runway.

Measured here (Test3, high look): each frame makes about **10 full-screen passes** over the whole
picture, each reading and writing 8 bytes a pixel. iPad graphics chips are quick at shading
but slow at moving whole pictures in and out of memory, so this is the first suspect. Google's map
pictures (256 x 256) have smaller copies for distance, but the filter that keeps them sharp at a
slant is **off** (set to 1; most devices allow 16).

## The owner's speed-test card (iPad, Test3 4963450, 22 Dec 2026)

Over New York, Sharper, 1.5 Mpixels, medium look. "Everything on" (the old way to draw) was measured
three times: 25.1, 25.9 and 25.8 ms (39-40 fps), so differences of half a ms and more are real.

| Left out | saves ms | | New way to draw | saves ms |
|---|---|---|---|---|
| The map | 6.6 | | All new together | 5.4 (49 fps) |
| A third of the pixels (Normal) | 5.2 | | All new, and sharpen | 5.5 (49 fps) |
| 3D clouds | 4.8 | | Smaller colour format | 2.8 |
| The glow | 3.7 | | Draw at Normal, sharpen | 2.0 |
| The clouds' inner shadows | 2.6 | | Joined full-screen steps | 1.9 |
| Sky and haze | 2.5 | | One-step edge smoothing | 1.1 |
| Edge smoothing | 2.2 | | Lighter clouds | 0.9 |
| Playne and pilot | 0.7 | | Slant filter | 0.0 (free) |

- The processor needs 6-7 ms; the graphics chip is still the limit.
- Drawing at Normal and sharpening won nothing on top of the rest: its own step (11 reads a pixel) cost
  what the fewer pixels saved. Now 5 reads; still off, and still in the test.
- Quarter-size inner shadow maps won back only a third of what those maps cost.

## The second card (iPad, Test3 81d46d9, 23 Dec 2026)

Sharper, 1.5 Mpixels, over New York. Test3 as it is: 59, 60, 60 fps (16.9, 16.6, 16.7 ms; processor 6 ms).
**60 is the most Safari shows, so there may be room above it that no row can show.** "All of it, as in Test2":
40 fps (25.3 ms), 8.6 ms slower. One thing back to the old way: clouds' inner shadows -1.2 ms (56 fps),
full-size glow -0.6, three-step edges -0.6, the other two nothing by themselves. Finer map (a third): -1.2 ms
(56 fps, 18.0 ms, processor 7). Draw at Normal and sharpen: +0.2, still not worth it.

## The third card (iPad, Test3 521755e, 23 Dec 2026)

With the piece limit at 1.5 times. Test3 as it is: 51, 59, 50 fps (19.8, 16.9, 20.1 ms; processor 6-7 ms), slower
than the second card's steady 60. "All of it, as in Test2" 36 fps (27.7 ms). Without the map 60 and processor 1 ms: the
map is nearly all of the processor's work. Back to the old way: full-size glow -3.2 ms, clouds' inner shadows
-2.4, three-step edges -1.5, depth copied -1.0. A third more pieces -1.1 (48 fps). So: limit back to 1.2 times, and the
map's own work spread out (`steady`, mapPace.ts), which is also the fix for the stutter the owner saw.

## The fourth card (iPad, Test3 4846dd1, 23 Dec 2026)

With `steady` and the piece limit at 1.2 times. Test3 as it is: 56, 61, 61 fps (17.8, 16.4, 16.4 ms), processor 6, then 4 ms (6-7
before). The first row is measured soonest after loading. "All of it, as in Test2" 40 fps (25.2 ms). Nearly every row is at Safari's
60 limit, so the small differences say nothing. **A third more map pieces: 60 fps, 16.6 ms, processor 5**, so there
seems to be room for more map again (the third card's 1.5 times without `steady` was too much). Since that evening: 1.4 times in Test3, and Test2
draws as this card did.

## Why the map wasn't sharper, whatever the setting (23 Dec 2026)

**Memory, not the detail setting.** Low over Manhattan the view asks for more than 435 pieces. An iPad may keep
294 MB of map, and pictures were 225 of the 244 MB measured. More than 1,000 pieces were refused, a
group with one piece missing isn't shown at all (the coarse piece under it is), and so 84 pieces were on
screen, the same at 10.5, 14 and 30. Now in Test3:

- `packed` (`packPictures.ts`, `etc.ts`, `etcWorker.ts`): every map picture is packed as ETC2 in two background
  workers before its piece is shown: an eighth of the memory. A device that can't, or whose workers don't answer
  for 12 s, keeps the pictures as they come. About 50 ms per 256 x 512 picture in the test computer.
- `focusMap` (`detailShare.ts`): finer in the middle of the view and up to 1.5 km away, coarser at the
  edges and far off; loads for where the playne will be in 2.5 s; `RoomFit` eases the detail until the pieces asked for
  fit the number the device may draw (`pieces` in tuning.ts times device.ts's; at 1.2: tablet 210, at Sharper 252, at Sharpest 315; phone 162).

| Test browser, iPad size, 294 MB | 350 m, before | now | 900 m, before | now |
|---|---|---|---|---|
| Pieces on screen | 84 | 176 | 133 | 166 |
| Pieces refused | 1,039 | 0 | 684 | 0 |
| Map memory | 294 MB | 129 MB | 294 MB | 122 MB |
| Draws | 174 | 304 | 221 | 265 |

Time to start at LaGuardia the same (18.7 and 19.1 s there). Tried and dropped: `loadAncestors = false` and
letting the lowest coarse layer go (holes down to the sea, smeared far shores).
Traps: `usedSet` also holds the map's lists of pieces still being fetched (count only `hasRenderableContent`);
without ETC2's sloping mode dark water came out in brown patches.
Not known yet: what twice the pieces cost on a real iPad (the speed test's "A third more map pieces" row
shows what is left).
Google data, measured 23 Dec (one eight-stop flight, LaGuardia to lower Manhattan, one run each): the old map
1,926 pieces and 139 MB, the new one 2,358 pieces and 165 MB (19% more), both with one billed map session. With the
first, lower piece limit it was 131 MB, but the new map then drew fewer pieces than the old one low over the
city, so the limit was raised by half (then set to 1.2 times after the third card).
Packing one picture takes 21 ms instead of 36 (`etc.ts` picks each block's direction first; 33.0 against 33.2 dB).

## Where it stands (23 Dec 2026)

Each behind a switch in `src/engine/three/tuning.ts` (`?tune=slant:4,sharpen:1,edges:fxaa,...`):

| Step | What | On in Test2 and Test3? |
|---|---|---|
| 1 | Speed test by parts (`src/game/speedParts.ts`), version 2: against Test3 as it is now, each new way switched back, buttons hidden, a finer map | yes |
| 2 | Slant filter 4x on Google's pictures | yes |
| 3 | Cap, glow, tone and colour in one pass | yes |
| 3 | 11+11+10 bit colour in the two main buffers (no bands by day or at sunset) | yes |
| 3 | FXAA (one pass) instead of SMAA (three) | yes |
| 3 | `leanDepth`: the world's depth read where it is, not copied; not written out when done with; no copy of the picture after the clouds | yes |
| 3 | `smallGlow`: the glow worked out from half the picture's size | yes |
| 4 | Clouds' inner shadow maps 128 a side, every 8th frame or when the view has turned 4 degrees | yes |
| - | `flatGlass`: no blur behind the buttons and dials (the browser redoes it every frame) | yes |
| 5 | Draw at Normal, enlarge and sharpen (`sharpenPass.ts`) | no: won nothing |
| 6 | `focusMap`, `packed`: detail where you look, load ahead, map pictures packed | yes (23 Dec) |
| 7 | `steady`: choosing, tidying and sending map pieces spread over the frames | yes (23 Dec) |
| 8 | Small map list (`mapList.ts`), sharp ahead at jet speed and low over the ground (`viewError`, `ViewSpeed`) | always on (23 Dec, late) |
| 9 | What holds up the view loads first (`loadOrder.ts`), more detail far ahead when low (`detailShare.ts`), `pieces` 1.6 in Test3 and 1.4 in Test2 | always on (23 Dec, night) |

Test2 has the same switches on since 23 Dec (evening), with `pieces` 1.2; Test3 1.4. Full-screen draws in the test browser: 13 a frame before,
5 now; pixels filled by them 4.32 -> 1.50 million (at 800x550). 

The clouds' inner shadow maps (two of 256 x 256, every other frame: about 65,000 rays a frame) are more
rays than the clouds on screen need; the "smoother" look never touched them, which may be why it
barely helped. The speed test has a row for it.

**Next:** one speed-test card from each copy on the iPad, and one from the iPhone.

## The steps, in order

Each is its own version with a switch, compared on the owner's iPad before the next one, and dropped if
it doesn't pay. Gains are estimates until then.

**Step 1: find out exactly where the time goes (one speed test, about 3 minutes).**
Safari can't time the graphics chip directly, so a new short test switches off one thing at a time:
clouds, clouds' shadow maps, haze, glow, edge smoothing, the playne's shadow, the map. The card also names
the copy (Test2 or Test3) and the settings. This also repeats one row, to show how much the numbers wander by
themselves (up to about 8 fps between the cards above).

**Step 2: sharper map for little cost.**
- Slant filter on Google's pictures (4x, then 8x): the ground ahead and runways stop smearing. Clearest
  gain for the least work. Cost expected to be small, but measured.
- Use the memory freed on 22 Dec (the home screen's second world no longer stays loaded) to keep
  more map pieces, so places already flown over stay sharp. In small steps: too much memory is what
  made the graphics reset.

**Step 3: fewer and lighter passes (expected: the largest gain with no change in the picture).**
- Join haze, brightness cap, colour and tone into fewer passes: from about 10 to about 6.
- Half-size colour format (4 bytes a pixel instead of 8) wherever see-through isn't needed.
  Must be checked for bands in the sky.
- Estimate: 2-5 ms a frame on Sharper.

**Step 4: clouds that cost less.**
- Work out the clouds' inner shadows rarely (the sun hardly moves) instead of every other frame.
- Skip the cloud passes entirely when none is in view, such as looking down.
- Draw clouds at half their present size, or every other frame, with care for ghosting behind the playne.
- Estimate: 2-4 of the 6 ms. If the test in step 1 shows it can't be had, keep "painted" as the fast choice.

**Step 5: sharper look at Normal's cost.**
Draw at Normal and enlarge with an edge-aware sharpener (the method games consoles use), instead of
Safari's plain stretch. It should look close to Sharper and run close to Normal. The writing and
buttons are not affected. Compared side by side with real Sharper before it replaces anything.

**Step 6: put the map detail where you look.**
- Finer pieces close to the playne and low down, coarser far away and at the picture's edges, with
  the same total. Helps most when low over a city.
- Load ahead along the flight path so pieces arrive sharp instead of sharpening as you pass.
- Make the speed test use the owner's own map-detail setting (it always uses the standard one now).

## What to expect

- **Goal: a steady 50-60 fps at LaGuardia and 45 or more over New York, on Sharper, with 3D clouds.** A goal, not
  a promise: steps 1 and 3 decide if it's in reach.
- **A limit nobody can code around:** Google's finest pieces have a fixed sharpness. Very
  low over streets, cars and trees stay melted-looking whatever the setting.
- More map detail also means more Google data per flight. Steps 2 and 6 must count tiles before
  and after (see `PLAN-sharing-and-google-costs.md`).

## Not suggested

- Turning map detail down to gain frames: earlier tests showed fewer pieces barely help and cause
  visible swapping.
- Another cut in cloud detail: the cards show it doesn't pay.
- Changing engine again: the time goes into passes and pixels, which any engine has to pay for.

## Notes for whoever builds it

- Pass chain: `src/engine/three/engine3.ts` (constructor). Joining effects: `postprocessing` merges
  effects in one `EffectPass`; the near pass (the playne, fresh depth) must stay between haze and tone.
  Bloom and SMAA need their own inputs. `setSize` empties the clouds' memory (clouds3.ts `since`).
- Format: `R11F_G11F_B10F` has no alpha; the clouds' and haze's buffers use alpha, the main one may not.
- Slant filter: set `map.anisotropy` in google.ts `load-model`, before the first upload; keep it through
  `reloadTiles`.
- Memory: watch `$N/gl.cjs`-style totals (see HANDOFF, 22 Dec night) and the WebGL context.
- Test2 shares this code: put each change behind a flag, on in Test3 first.

**Fifth card (23 Dec, 7c8df6f, `pieces` 1.6): 51 / 59 / 58 fps (19.8 / 17.0 / 17.2 ms), processor 5 ms.** "A third more map
pieces" 53 fps, 19.0 ms. So 1.6 is as far as this iPad goes: the step after it doesn't hold 60. More detail ahead has to come
from cheaper frames first (the biggest single parts now: the clouds' inner shadows 2.7 ms, edge smoothing 2.0, sky and haze 1.9), not from more pieces.
Only the first line was slow (51), as on the card before (56).
