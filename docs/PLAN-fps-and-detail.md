# Plan: more frames per second and a sharper map (Test3 first, then Test2)

Written 22 Dec 2026, after the owner's four iPad speed-test cards. **A plan only: nothing here is
built. Waiting for the owner's go-ahead.**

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

## Where it stands (22 Dec 2026, late)

Built, each behind a switch in `src/engine/three/tuning.ts` (`?tune=slant:4,sharpen:1,edges:fxaa,...`):

| Step | What | On in Test3? |
|---|---|---|
| 1 | Speed test by parts (`src/game/speedParts.ts`), Test2 and Test3, about 4 minutes | yes |
| 2 | Slant filter 4x on Google's pictures | yes |
| 3 | Cap, glow, tone and colour in one pass; no depth copy after the near pass (same picture) | yes |
| 3 | 11+11+10 bit colour in the two main buffers (no bands seen by day; check at Sunset) | waits for the iPad |
| 3 | FXAA (one pass) instead of SMAA (three) | waits for the iPad |
| 4 | Clouds' inner shadow maps 128 instead of 256 a side | waits for the iPad |
| 5 | Draw at Normal, enlarge and sharpen (`sharpenPass.ts`) | waits for the iPad |
| 6 | Detail where you look, load ahead | not built |

Test2 has the same code with every switch off. Full-screen draws in the test browser: 13 a frame
before, 11 with step 3's joined passes, 8 with everything. Pixels filled by them: 4.32 -> 3.44 -> 2.49 million
(at 800x550).

The clouds' inner shadow maps (two of 256 x 256, every other frame: about 65,000 rays a frame) are more
rays than the clouds on screen need; the "smoother" look never touched them, which may be why it
barely helped. The speed test has a row for it.

**Next:** the owner's card decides which switches go on in Test3, then Test2.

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
