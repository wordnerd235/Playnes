# Plan: Test2, the same game on a three.js engine (16 Dec 2026, waiting for the owner's go-ahead)

Goal: a third copy of the game at `.../Playnes/test2/` that draws the world with three.js instead
of CesiumJS, to find out whether the game runs clearly smoother on iPads. The main game
(`.../Playnes/`) and the test copy (`.../Playnes/test/`) stay on Cesium and are not touched.

## Why it might be faster, and what it can't fix

- Cesium is a whole-planet map engine: a globe, sky and atmosphere, several drawing passes per
  frame (it draws near and far in separate passes), its own tile scheduler, and about 4.5 MB
  of code. Playnes uses a small part of it. three.js is a plain 3D engine (~0.6 MB): we decide
  exactly what is drawn, how far out, and at what detail.
- What three.js can't change: Google's 3D tiles are the same data either way. Over Manhattan,
  the number of tiles and the iPad's memory still set the limit. three.js lets us cap them
  harder (a firm draw distance, fewer tiles, no second pass), but that is not a guaranteed
  win. Phase 0 measures it before any big work.
- Already in our favour: three.js is already in the project (it builds every playne and the
  hangar's spinning preview), and the playnes are glTF files made by three.js, so they load
  as they are, moving parts included.

## How it fits next to the current game

- **Same branch, same code, a second engine.** All work stays on `claude/awesome-pasteur-jvhruw`.
  The parts that don't care about the engine are shared and keep working in both copies:
  flight physics (`src/sim/`, already engine-free), the HUD and menus (`src/ui/`), sounds,
  voices, controls, airports and data, progress, multiplayer messages, Flight School.
- The Cesium-specific code (about 9,300 of the game's 24,300 lines, mostly `world/`,
  `game/flight.ts`, `game/planeView.ts`, `avatar/walker.ts`) gets a thin "engine" layer:
  place a model, move the camera, ask the ground height, add a label, a line, a billboard,
  and so on. One version of that layer uses Cesium (today's code, moved behind it), the other
  uses three.js. Moving today's code behind that layer is checked by the existing test
  scripts, so the main game and Test2 can't drift apart.
- **Published copy:** the deploy workflow builds a third copy with `PLAYNES_ENGINE=three` into
  `test2/`, with its own saved progress (`playnes-test2.*`) and no offline cache, like the
  test copy. A small "Test2" badge so the two test copies can't be mixed up.
- If the owner prefers a separate branch for Test2, that needs the owner's say-so (pushes go
  to this branch only).

## The three.js engine: what gets built

1. **Earth and camera.** The world stays in real Earth coordinates (WGS84, like Cesium and
   Google's tiles), but drawn around the camera ("floating origin"), so there's no jitter
   in the cockpit 5,000 km from the Earth's centre. A logarithmic depth buffer covers 5 cm
   (cockpit) to 150 km (horizon) in a single pass.
2. **Maps.**
   - Cartoon map: terrain from our own height grid plus our map pictures, as tiles that get
     finer near the playne (our own terrain code, or 3d-tiles-renderer's height-tile plugin
     fed with our heights). Works offline like now.
   - Free photo map: the same terrain code with the aerial photos; buildings, bridges and
     trees load as they do now (they're already standard 3D Tiles: Draco, WebP).
   - Google: 3d-tiles-renderer (NASA-AMMOS, maintained; 0.5.5 checked) with its Google sign-in
     plugin, fade-in plugin and the Google attribution text, which must stay on screen.
   - Cesium ion mode is left out of Test2 (the other three maps cover it).
3. **Sky and light.** Sun by time of day, a sky-colour shader with haze toward the horizon,
   night sky with the moon and stars, fog that hides where the map ends. This is where
   Test2 will look most different at first; the aim is "as nice", not identical.
4. **Playnes and the rest.** The playnes and their moving parts (flaps, gear, doors, the
   cockpit displays), the avatars and cabins, hoops, runways, approach lights and PAPI,
   the sky guide line, clouds, the trees as instanced billboards, airport buildings, place
   names and friends' names (as an HTML layer over the 3D view).
5. **Ground and crashes.** Height under the playne from our own terrain data (cartoon, photo)
   or a ray against Google's tiles; the crash and landing rules stay the same.
6. **Speed controls.** Draw distance, tile detail and screen resolution tied to the existing
   frame-rate governor and the "Low (older iPad)" setting.

## Phases, each with a check before going on

- **Phase 0, the measuring test (first):** a bare Test2 page that flies the Cessna with the
  real physics and HUD over (a) the cartoon map at Tri-Cities and (b) Google's tiles at
  LaGuardia and Manhattan. Same routes in today's game and in Test2: average and slowest
  frame rate, memory, load time, on the computer here and on your iPad.
  **Decision point:** keep going only if Test2 is clearly smoother (for example 1.5x the
  frame rate, or no more stutters, in New York). If not, we stop there, having lost little.
- **Phase 1:** the engine layer in the main code (Cesium behind it, every existing test still
  passing), then Test2 with free flight on the cartoon and photo maps: playnes, cameras,
  runways, takeoff and landing, crashes.
- **Phase 2:** sky, night, clouds, trees, buildings, place names, the sky guide, hoops,
  Google mode with its attribution, the home screen and hangar.
- **Phase 3:** avatars and cabins, doors and stairs, Fly with friends, Flight School and
  missions, charters, the offline cartoon download, settings and the speed test.
- **Phase 4:** every test script run against Test2, a side-by-side comparison on the iPad,
  and your call on whether it replaces Cesium in the test copy and later the main game.

Rough size: Phase 0 is about one working session. Phases 1 to 4 are a large job, similar to
the whole avatars-and-multiplayer work, done in steps you can try along the way.

## Risks

- Google mode may be only a little smoother, because the tiles are the limit (Phase 0 tells).
- Cesium gives us things for free that have to be rebuilt: the atmosphere look, tile
  scheduling and caching, picking and height sampling, labels. Each is a known three.js
  pattern, but together they're a lot of work.
- Two engines to keep working until one is retired: every new feature then needs doing for
  both, or Test2 falls behind. Best kept short: decide after Phase 4.
- Google's terms (attribution on screen, no saving tiles) apply the same way in three.js.

## Questions for the owner before starting

1. Go ahead with Phase 0 only, then decide? (recommended)
2. Same branch with a shared engine layer (recommended), or a separate branch for Test2?
3. OK to leave Cesium ion mode out of Test2?
