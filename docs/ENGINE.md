# The engine, its budgets, and how it stays fast

One plan for the three.js engine (Test2 and Test3). Written 2 Jan 2027, after the owner's: "You need a unified, detailed
strategy for how this game engine works and how you can keep good performance once it is achieved. I feel like we have
optimized the stutter and detail issues many times now."

**Read this before changing anything that draws, loads or frees something. Then follow "Before and after every change".**

## Why it kept coming back

Each round fixed a real cause, and each was measured by hand, once. Nothing held the result in place:

1. **No limits.** Nobody had written down how much a frame may do, so a new feature (a biplane with smoke, a second playne)
   could use the room an earlier round had made, and nothing said so.
2. **No standing check.** The measuring scripts lived in scratch folders. The next change wasn't measured with them.
3. **Several regulators, each on its own.** Seven parts react to slow frames (below). One acting looks like trouble to another.
4. **The cure was sometimes a hitch itself**: every change of resolution makes all picture buffers anew.
5. **Tested in the wrong place**: on a machine without a graphics chip, on iPad settings only, or on a flight nobody flies.

So: a budget with numbers, a check that blocks a release, one list of who may change what, and a fixed way of working.

## Two different problems

- **Frame rate** (always a bit slow): the graphics chip has too many pixels, steps or shapes *every* frame.
- **Hitches** (one frame stands still): something happens *once*, all at once. Nearly every complaint since 23 Dec was this kind.
  Averages don't show it. A hitch is always one of these:

| What happens in one frame | Rule |
|---|---|
| A shader is built, or drawn with for the first time | Never in a picture that is shown. `prebuild`, then `drawOnce` (one hidden dot), then show it |
| A lot is sent to the chip (pictures, shapes) | One picture, or one or two map pieces, a frame. `sendPictures`, `MapPace` |
| Picture buffers are made anew | Only by `ResolutionGovernor`, and seldom. A turned or resized screen is the one other case |
| Many map pieces change together | Pieces arrive in steps and fade (`softSwap.ts`) |
| The game's own code works long | Spread it, or put it in a worker. Nothing over 4 ms in a frame |
| The browser clears up memory | Don't make new objects every frame. Nothing may stay behind after a flight |

## What a frame does, in order

`ThreeEngine.frame` in `src/engine/three/engine3.ts`. At 60 a second there are 16.6 ms for all of it.

1. Screen size, and the resolution if it is due to change (4 s apart at least).
2. **Game**: controls, physics, pilot, cockpit screens, the panels on top (`main.ts`, `safeFrame`).
3. **Scene**: camera, sun and sky, each playne into its pass. Within 350 m: the close pass. Further: the world pass.
   The two have different lights, so *different shaders*. A playne changes pass only once the other's shaders are there (`builtFor`).
4. **Map**: which pieces to draw (every second frame), what to load next, one or two new pieces to the chip (`googleWorld3.ts`, `mapPace.ts`).
5. **Drawing**: shadow, world, close pass, then about 20 steps over the whole picture (clouds, haze, glow, smooth edges, sharpening).
6. **After**: the frame's time goes to the regulators and the freeze recorder (`freezes.ts`).

On the iPad the graphics chip is the limit, and pixels are its biggest cost; the processor needs 4-6 ms of the 16.6 (`PLAN-fps-and-detail.md`).

## The budget

`tools/smoke-budget.cjs` holds the numbers and checks them: an iPad at Sharpest, a low weaving F-16 and a biplane doing snap
rolls, another playne coming past, then the same flight five times. It counts work and doesn't time it, so it gives the
same answer on a machine without a graphics chip. About 45 seconds.

| In one frame | Limit | 2 Jan 2027 (F-16 / biplane) |
|---|---|---|
| Drawing orders, usually | 400 | 200 / 300 |
| Steps over the whole picture | 24 | 20 / 20 |
| Triangles, usually | 1,000,000 | 345,000 / 583,000 |
| Sent to the chip, worst frame | 6 MB | 0.4 / 1.0 to 2.8 |
| ...while an unseen playne loads | 18.5 MB (one picture of 2048 x 2048 is 16.8) | 17 / 17 |
| ...in all but the worst twentieth | 1 MB | 0.2 / 0.4 |
| Shaders first used in a shown picture | **0** | 0 / 0 |
| Picture buffers made anew | **0** | 0 / 0 |
| Map pieces changed, worst frame | 60 | 37 / 16 |
| **All together** | | |
| On the graphics chip | 330 MB | 247 / 245 (up to 290) |
| Left behind by a flight (chip, scene, shaders) | 1 MB, **0**, **0** | 0, 0, 0 |
| Left behind in the page | 4 MB | 0 |

The same check on 7f9d8ce, the version the owner flew that day: 6 shaders first used in flight, and 40 and 32 MB sent in one frame (26 by the first meter).

(Two limits were first set from one computer only, 17 and 0.6 MB, and the release computer went over by a hair, 17.6 and 0.61, with nothing
wrong: on a slower computer more of the map arrives per frame, up to 0.8 MB at 60 ms a frame. Set to 18.5 and 1 the same day, before the
first release with the check. The meter also counted two frames as one now and then; it counts from picture to picture now.)

**A limit is raised only** when the owner has flown the new version on the iPad and it was smooth, with a line in "History"
saying why. A limit in bold is never raised. When a measured value has dropped for good, lower its limit to match.

**What it can't see**: real milliseconds, and faults of one chip only. Those need the owner's numbers panel (below).

## Who may change what, when it gets slow

| Regulator | Watches | Changes | File |
|---|---|---|---|
| `ResolutionGovernor` | frame time, 2 s windows; on computers the chip's own time | pixels drawn, a tenth at a time | `resolution.ts` |
| `DetailGovernor` | share of slow frames | the map's detail, up to 2.6x coarser | `world/governor.ts` |
| `RoomFit` | the map's pieces and memory | the map's detail | `detailShare.ts` |
| Speed and look-ahead | speed, height | where the detail goes | `detailShare.ts`, `googleWorld3.ts` |
| `MapPace` | nothing: fixed steps | how fast pieces arrive | `mapPace.ts` |
| `TierWatch` | under 22 fps for 12 s | the whole look, one step down, once | `look.ts` |
| After a graphics reset | the reset | the map's memory share | `glCare.ts` |

Rules for them, now:
- Each thing has **one** owner. Pixels: `ResolutionGovernor` only. Nothing else may resize buffers.
- Down quickly, up slowly, and after a failed try up, wait longer before the next.
- None acts while a place loads, just after the menus, or on a gap of over a second.
- The player's map detail setting is a promise: a regulator may go below it only within the floor set for that setting.
- A new feature gets no regulator of its own.

**When there isn't enough room, this gives way first**: (1) map detail far off and at the edges, (2) pixels, down to the setting's
floor, (3) map detail close by, (4) the look. Never: the playne, the cockpit's screens, the controls, the ground under the wheels.

## Before and after every change

For anything in `src/engine/`, `src/world/`, `src/next/`, a new playne, or anything that appears in flight:

1. `npm run check -- test3 budget` **before** (or use the table above), and **after**. A value up by a tenth needs a reason in the commit, even under its limit.
2. The map's loading or detail changed: also `tools/mapflight.cjs` against the old build, for `laptop` **and** `ipad`.
3. A new thing that appears in flight (an effect, a playne, a person): make the budget check's flight show it.
4. A bug the owner found: first make a check fail on the old version, then fix it. Without a failing check it isn't understood,
   and the report says "likely", not "fixed".
5. Release. `npm run lint`, `npm test` and the budget check run again in `deploy.yml`; if one fails, nothing goes out.
6. The owner's numbers panel on the iPad settles it. It counts hitches over the whole flight and names each one's cause.

## History: every stutter, its real cause, and what guards it now

| When | What the owner saw | Cause | Guard |
|---|---|---|---|
| 22 Dec | Slow everywhere at Sharper | page zoom multiplied the pixels | `resolution.test.ts` |
| 23 Dec | New York: "every so often the game would stutter" | up to 45 map pieces sent in one frame, memory sorted every frame | `mapPace.test.ts`, budget: sent |
| 23 Dec | Blurry ground ahead of the F-16 | detail spent at the edges and under the jet | `detailShare.test.ts` |
| 24 Dec | Crashes after several flights | each flight left things behind | `modelStore.test.ts`, budget: left behind |
| 27 Dec | Laptop: stutter, ground late | only the iPad was ever measured | `tools/mapflight.cjs` laptop and ipad |
| 28 Dec | Bombardier: "awfully stuttery" | our own search for scraps in nearly every frame | `scraps.test.ts` |
| 29 Dec | Laptop: 49-56 fps, uneven | the resolution rule took 49 for nearly fine | `resolution.test.ts` (the chip's time) |
| 1-2 Jan | Biplane: about 2 s frozen, twice, then again | pilot, smoke, clouds and haze built, then first drawn, in flight | budget: first used; `freezes.test.ts` names the next one |
| 2 Jan | Beckley, F-16: "tons of hitches" | likely: resolution changed 8 times, all buffers anew each time | `resolution.test.ts`, budget: made anew |
| 2 Jan | (found by the budget check) | another playne within 350 m: its shaders built and 26 MB sent in one frame | budget: first used, sent |

## Next steps, in this order

None is started. Each is done alone and measured before and after.

1. **Playne pictures packed like the map's.** They lie on the chip unpacked: 22 MB for each picture of 2048 x 2048, about
   100 MB for two playnes and a pilot, a third of everything. `packPictures.ts` needs an eighth for the map's. It would lower
   the risk of iPadOS closing the game, and the 17 MB step above goes with it. Check the paint close up: packing can show in lettering.
2. **One conductor.** `ResolutionGovernor`, `DetailGovernor`, `RoomFit` and `TierWatch` become one part that sees the frame time
   once and picks one thing to change, in the order above. Needs the owner's OK: it changes how the map looks when it's busy.
3. **Real times from the iPad**: the freeze recorder's list in the speed test's card, so each release can be compared with the last.
4. **Fewer steps over the whole picture** (20 now): each costs every pixel.
