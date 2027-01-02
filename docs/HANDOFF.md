# Handoff: the detailed-models work (for whoever continues it)

Written at the end of the first stage of the "make the graphics excellent" work. Read this
first, then `docs/AUDIT.md` (what is and isn't realistic in the game, with a suggested order)
and the model section of `docs/SETUP.md`.

## Start here (state on 2 Jan 2027)

- **How the engine works and stays fast: `docs/ENGINE.md`** (owner, 2 Jan 2027: "You need a unified, detailed strategy"). Read it before touching anything that draws, loads or frees something.
  Its limits are checked by `npm run check -- test3 budget` and again before every deploy (`deploy.yml`); over a limit, nothing goes out.
- **Roadmap** (owner, 26 Dec 2026): Stage 1 core game (models, flying, features, offline maps, performance), Stage 2 gameplay (modes, leveling and unlocking, new ideas),
  Stage 3 release. The full plan is a private document of the owner's, "Playnes roadmap" (https://claude.ai/artifact/A5gU1uZisPt31yostVtARW); keep its release details out of this public repo.
- **Maps, decided 26 Dec 2026**: the cartoon map is not extended; it goes as a place to fly once the photo map covers the 48 states and works offline (its tiles stay: the small and big
  maps draw them in every mode, and the photo map's ground outside its areas and all offline play use it today). **The national photo map is NOT to be started yet, and nothing that adds storage
  fees** (R2 holds 7.6 GB of the free 10). The owner wants it built later on their laptop, output on a portable drive. The builders (`scripts/world/photo_*.py`) take an output folder, can be stopped
  and go on, and `tools/serve-maps.mjs` + `?photomaps=` shows the result on that computer without uploading. First step there: one airport, to measure download, time and space. It is a Windows laptop: steps for the owner and for Claude there are in `docs/LAPTOP-MAP.md`.
- **Live on /test/, /test2/, /test3/**: 7f9d8ce (2 Jan 2027 UTC: nothing built for the first time in flight), with 1c78b05 (2 Jan 2027 UTC: wheels-up landings, automatic landing gear setting, the biplane's voice), with a78417e (2 Jan: stunt biplane in Test3, items below), f28c1d1 (31 Dec 2026 UTC: iPhone long flight, page restarts itself), 1bec9e1 (30 Dec: the crash card says why), 9d9ca34 (29 Dec 2026, evening: live cockpit screens, F-16 landing, Blackbird climb, clouds), with 341d532 (the iPhone findings), with 82f3833 (Osprey and Blackbird in Test3), with 04c0b5a (scraps helper, sharpness by the chip's own time), with 92de288 (60 fps rule for computers, step well), f43d602 (solid step edges, lighter scraps search), cb2aef5 (menu picture, haze C, second scraps rule, steady shadows), all of (4) below, the 27 Dec fixes, the jets' instrument panels, Google's map on Windows computers, saving for offline play quieter swaps of the map's pieces, and steady far hills. Main game still built from `.stable-ref`.
- **2 Jan 2027, the owner's second batch of that day: built and checked; the owner said deploy** (commits after 7f9d8ce). Test2 and Test3 unless said:
  - *Snap roll freeze, Beckley hitches, the engine plan*: the first fix (7f9d8ce) had built the shaders ahead but not drawn with them: an iPad's chip finishes the job at the first picture. `drawOnce` does that in one hidden dot.
    `tools/smoke-budget.cjs` then found one more of the same kind: a playne passing 350 m (a friend's, or your own seen from far) got all its shaders again and sent 26 MB in one frame; now `builtFor` and `sendPictures`. On iPads the
    resolution goes back up less often (it had changed 8 times near Beckley, each time all buffers anew). The numbers panel counts hitches over the whole flight with their causes (`freezes.ts`).
  - *Parked bounce*: two causes. The ground was read at a slightly other spot each time (`recentAnswers.ts`), and the start's 3-second recheck overwrote the settled height (`seedRunwayOffset`). `tests/parked.test.ts`.
  - *Clouds bouncing*: every change of resolution emptied the clouds' memory of earlier pictures; it is carried over now (`clouds3.ts`). The earlier fix had cured one cause only.
  - *Blue bar at the bottom* (`fullHeight.ts` looks again every second), *route icon breaking up* (its tail was clipped), *HondaJet*: engine mount clear of the lowered flap, galley with a real counter.
  - *White page "Turn the iPad sideways" after a pause*: iPadOS had closed the paused game; on coming back the first request failed and an older saved page came up whose files are gone. `scripts/sw-test-copy.js` asks three times first and serves saved files for a saved page. The main game's own `sw.js` is unchanged.
  - **Black squares on the ground on foot (owner's photos 9:10): NOT found.** They lie on the ground, about 0.45 m, hard edges, corner to corner. Ruled out here: holes in the map (probe at TRI on Google's map, none), triangles taken out by `scraps.ts` (none near),
    a wrong block from our picture packing (4 x 4 dots are 0.47 m there, a striking match, but 1.2 million test blocks came out right). Left: the iPad's own chip reading a packed block wrongly, or a broken number in the picture. Ask: do they stay on the same spot of ground when you walk or turn? If so, try one flight with packing off for the ground nearest the pilot.
  - **Blurry map** (owner's choice: the next sharper level for the whole country): zoom 9 everywhere now, `public/world/us9` (2,895 pictures, 34 MB, `scripts/world/build_conus_tiles.py`), zoom 10 still only in the Southeast. `mapPictureUrl` in maps.ts;
    on the website only /test/ carries the folder, Test2 and Test3 borrow it. "Save for offline play" leaves it out: offline you can only fly where the detailed Southeast pictures are saved anyway.
- **2 Jan 2027, two freezes of about 2 seconds in the stunt biplane, live since 7f9d8ce** (owner, iPad, Sharper: "two major stutters while doing it. Total frame loss for about 2 seconds"). Test2 and Test3.
  - Measured on Google's map at Sharper with the biplane's stunts: the game's own work and the map never took over 70 ms, and the smoke is light to draw. What did hold the picture up: shaders built by the graphics chip the first time something is drawn. In flight that was the pilot (the biggest, every playne, first flight after opening the page), the pilot's shadow, the smoke, buildings and trees on the cartoon map, and, when frames stay slow and the look steps down, the whole haze shader, the lower look's colours and the painted clouds. `warmUp` only ever covered what was there when the map was made (and since 28 Dec the menus no longer make a map first).
  - Not proven: this machine can't time an iPad's chip. Likely the two were the pilot or the smoke, and the smoke or the step down. If it still freezes: ask what was just tapped, and for the performance numbers.
  - Fix (`engine3.ts`): `prebuild(obj, scene)` has the chip build beside the drawing; the thing stays hidden until it's done (5 s at most). **Anything new that turns up in flight must go through it.** The pilot is made behind the loading screen (`startPilot`, 4 s at most; loading takes as long as before). The haze keeps one shader (`NO_CLOUDS` instead of null). The clouds' shaders are built once, before they show. The step down waits for its shaders.
  - Traps: a shader depends on where it's drawn to (screen or picture buffer) and on the scene's lights; one built for the wrong one is wasted and the right one is still built in flight. `tools/smoke-firsttime.cjs` fails on both (1c78b05: 8 built in flight; now 0).
- **2 Jan 2027, landing with the wheels up, live since 1c78b05** (owner: "wheels up landings should count as crashes", "Make the auto gear a setting option that defaults to off", "Don't let the warning always go through and override settings"):
  - With Crashes on, touching a main runway with the wheels up is a crash like anywhere else (it was a "safe landing"). Within 8 s of lifting off the wheels hadn't folded yet: no crash. Crashes off: as before.
  - New setting "automatic landing gear" (`autoGear`, `#set-autogear`, off): wheels left up come down by themselves just before the ground. The Osprey always did that; now only with the setting. Lessons and charters as before (the co-pilot helps).
  - A warning at 150 m and 45 m (voice, message, lit Wheels button: `sayWheelsUp`), only with the co-pilot's tips on (they start off): **warnings never override the tips setting**.
- **1-2 Jan 2027, live since a78417e**:
  - *All 17 playnes tried the way people try them* (`tests/firstTries.test.ts`: full power and nothing else, stick held back, held hard over, no flare, a gentle landing) and flown long as an iPhone; approaches over high ground start higher
    (SAN, MHT, SBP); PC-12 wheels stay under the wing skin while folding; the tallest pilot brushes about half as much in the four tightest cabins; the Names button clear of the throttle on small windows. Branson "through a hill" is a false
    alarm: the height data is older than the airport (opened 2009).
  - *The stunt biplane (`s2b`), Test3 only*: see "Stunt biplane" below. Its 10 new spoken lines are recorded (live since 1a05822; /test2/ and /test3/ play the recordings from /test/audio, their own copies are left out of the deploy);
    `tests/game.test.ts` lets exactly those through: take that exception out once they are recorded.
- **29 Dec 2026 (evening), live since 9d9ca34**:
  - *Live cockpit screens, Test3* (owner: "make every single cockpit screen be fed live data if it is available"): `src/next/screens/` (`index.ts` runs them, `jets.ts`, `military.ts`, `c172.ts` draw them in the painters' own places,
    `data.ts` works out the figures; `jets.json` comes from `scripts/next/live-layout.mjs`: run it again after a cockpit changes). Each screen has a small canvas; only that piece of the cabin's picture goes to the graphics chip (`ThreeModel.paint`), round
    dials as 16 strips so their square corners stay as painted. 3-12 ms of work per second of flying here. Not in the game, so still painted: fuel, oil and hydraulics, radio frequencies, transponder. Riding in a friend's playne: painted.
    Checks: `tests/liveScreens.test.ts`, `tools/smoke-livescreens.cjs` (reads the picture back from the chip).
  - *F-16 losing speed on approach* (owner: "maneuvering makes me drop speed very fast, even little turns"): the passing g of a jab at the stick was counted up to 9 g even when the wing can only give 2 or 3 at that speed, and its drag was charged
    (`physics.ts`, `wingG`; `tests/gentleTurns.test.ts`). And the co-pilot's own speed brakes (landing help) opened at up to 70% power and stayed till 165 kt: now only below 45% power (`HELP_LEVER`), away again by themselves.
    F-16 approach: 150 kt; power about 17% on a 3 degree path, 25% level at 170 kt.
  - *F-16 "impossible to land, instant crash when the wheels touch"* (owner, 29 Dec, photo near Myrtle Beach: "last: strike, sink 0 fpm"): away from an airport's main runway a touchdown only counted as a landing with the power under 25%, and the
    F-16 carries 17-25% on the approach, so a gentle touchdown was "flew into the ground". Now wheels down and slower than 1.6 x approach speed is a landing whatever the power (`flight.ts` "touchdown", `ground.ts`); open ground takes 900 ft a minute like
    a runway (was 700); a map piece loading in higher under the wheels isn't a crash (`groundPopped`), a building still is. Tests: "touching down away from a runway" in `tests/freeFlight.test.ts`, every playne.
  - *Live since f28c1d1: iPhone stopped the game on a long flight, 30 Dec* (owner, 1bec9e1: "crashed after a long flight from TRi to biltmore house. Went white screen that said tilt iPad to play and wouldn't restart"). Two faults.
    (1) iOS closed the page (its memory, most likely; not seen here). NOT a leak: 112 km on a stand-in for Google's map (`tools/longflight/`, made-up ground, no Google opening) levels off in 2 minutes. Phones now keep 100 MB of map pieces
    nobody needs any more instead of 150 (`keepBytes` in google.ts; same pieces on screen, same detail, same downloads) and 90 minimap pictures instead of 160. The scraps helper costs nothing measurable. (2) The page iOS opened again got
    neither style nor code (white, and then the turn-sideways text always shows; probably an older copy of the page naming files a newer version had replaced), and nothing tried again. `index.html` now asks for the page afresh, 3 times, then shows a
    button; `vite:preloadError` does the same when a version came out while the page was open. A flight leaves a note every 5 s (`src/game/stopped.ts`); still there at the start = the device stopped it: logged with the graphics resets
    (performance numbers, settings), the map holds 20% less for 5 days, and the Free Flight card says the flight is saved. Check: `tools/smoke-restart.cjs`.
  - *Google and this machine, put right 1 Jan 2027*: nothing changed on the owner's or Google's side. The key answers only requests that name the game's website, and the test scripts here have sent that address (`referer` in
    `extraHTTPHeaders`) since 14 Dec; two new scripts on 30-31 Dec left it out and got 403. **The owner said yes on 2 Jan: tests and the voice generator may send the game's web address.** Set it for the whole browser (`extraHTTPHeaders`), not per request in `route.continue` (that gives 403). Flown on Google's real map that day: the biplane at TRI (takeoff, loop, upside down, landing) and three F-16 landings at MYR (sink 190, 493 and 628 fpm): no crash, no ground jump on the runway. Each page load opens the map once (1,000 a month free): still use the stand-in map (`tools/longflight/`) where Google isn't the point.
  - *Live since 1bec9e1: why it was a crash* (owner, F-16 gently onto a highway, "last: strike, sink 294 fpm", then a safe landing at the next try): most likely over 240 knots (1.6 x approach speed; 50% power or more
    gets there with the wheels down); the crash sets the speed to 0, so nothing showed it. Now a gentle touchdown that is too fast skips off again (`skipsOff`), a warning comes below 100 m, the crash card says why (`crash(why)`), and
    the performance numbers' "last:" line has the speed, the wheels and how far the ground sat above. (Real Google ground not tried for this: Google answered 403 "Permission denied" to this machine from 30 Dec; the owner's own map works.)
  - *Hands really on the controls, Test3*: they rested 5-8 cm beside every stick and yoke. The palm, not the arm's own line, goes to the grip (`PALM`, `rig.ts`), and `reachHeld` (`pose.ts`) gets there however far out to the side it is.
  - *The bigger cause of the F-16 losing speed*: fighters counted every nose movement up OR down as a pull, frame by frame, so a trembling thumb cost the drag of a steady 2.4 g (5 knots a second at 30% power, flying straight). Now the signed movement is
    eased first (`FlightState.pull`), so tremble cancels out. Test: "a trembling stick costs no speed" in `tests/gentleTurns.test.ts`.
  - *Blackbird hung at 52,800 ft, nose up* (stick held back): the climb is now held to a speed it can keep (`assist.ts`, `blackbirdClimbSpeed`); every jet reaches its ceiling with the stick held back (`tests/holdBack.test.ts`). 80,000 ft takes 16 minutes flown by the book.
  - *Osprey*: its power lever stays where the pilot put it while the flight computer changes the power underneath.
  - *Clouds hopping* (owner's film "Cloud shake"): their undersides moved in square steps (`clouds3.ts`). Not the ground height (owner's idea, tested: the reading only moves the camera's near and far limits).
  - *Speed and height boxes* keep their size. *Landing card missing and a false takeoff award*: a fast landing that floats off again for a second no longer counts as a takeoff (`leaving`, `leftGround` in `flight.ts`).
- **29 Dec 2026, the owner's iPhone findings, fixed**: Blackbird: fins no longer run down into the exhausts, legs, braces and doors clear of each other all the way up (`rig.retractShift` slides the
  main legs in, `rig.braces` are posed each frame in `planeView.ts`); Osprey: the nub (stowed refuelling probe) gone, the hold can be entered up the ramp from any side (`footprint.ts` kept people 2 m short of
  the ramp; the Chinook's ramp corner no longer catches either); the engine is heard from outside (`audio.setEngineLevel`); the yoke always comes back after the map (`hud.releaseYoke`, `maps.ts` `onTap`,
  the map's autopilot can't outlive the map) and steers the turn at the edge of the map. The owner's exact yoke fault was never reproduced: two likely causes were fixed. Hangar on a phone: the 3D
  playne beside the facts, full height (`styles.css` max-height 560px). New checks: `scripts/pilot/gearthrough.py`, `tools/smoke-boarding.cjs`, `smoke-mapyoke.cjs`, `smoke-phonehangar.cjs`.
  Known and left: the PC-12's main wheels show 3-4 cm above the wing for a moment as they fold.
- **29 Dec 2026: two new playnes, Test3 only: the Osprey (`v22`) and the Blackbird (`sr71`)** (owner: "make the osprey and blackbird... realistic and right from the beginning"). Built from published
  drawings and handbooks (NASA, the V-22 guidebook, a pilot training guide), not from pictures in the repo. `NEW_AIRCRAFT` in `src/data/aircraft.ts` puts them in the game only when `__TEST3__`.
  - *Osprey*: `scripts/next/v22.mjs` + `paint_v22.py`, flying in `src/sim/tiltrotor.ts` (`FlightState.nacelle` 90 up to 0 forward; the flap lever is its ROTORS lever), checks `tests/tiltrotor.test.ts`, `tools/smoke-osprey.cjs`.
  - *Blackbird*: `scripts/next/sr71.mjs` + `paint_sr71.py` (shapes in `shapes.mjs`), flying in `src/sim/blackbird.ts`: thrust that grows with speed, burners from 70% power, 45 degrees of bank at most at Mach 2.5+,
    spikes that slide back .66 m, a parachute on landing (`FlightState.chute`), no flaps. Mach shows under the speed. Free Flight has "Start: On the runway / At Mach 3" for it (`settings.highStart`). Checks `tests/blackbird.test.ts`, `tools/smoke-blackbird.cjs`.
    Measured: lifts off at 210 kt; Mach 3 about 15 minutes and 260 nm after takeoff; Mach 3.2-3.3 at 80,000 ft; stops in about 5,200 ft on the parachute. Google's map keeps up (nothing waiting after 36 s at Mach 3 over Colorado).
  - A ladder with a handrail: `ladder.bar` in the rig (`src/data/rigTypes.ts`); only the Blackbird has one, the F-16's climb is unchanged.
  - Known harmless in the model checks: `tyres` lists axles inside wheels, `loose` lists flames; `rails`, `doorshell` and `seen` don't work on a playne with a car-style door.
  - Other ideas the owner liked, for later: see "New playnes to add" in the private roadmap.
- **27 Dec 2026: automatic tests for the biggest untested parts** (owner: yes). `npx vitest run` now runs 45% of the code's lines (was 28.5%). New, all driving the real code: `freeFlight` (whole
  Free Flights), `screens`, `cockpitPanel` (keys, touch, controller, gauges, maps, menus), `audio`, `friendsSession` (several copies joined through a pretend relay). Page tests use happy-dom, which has no layout:
  give places by hand. What is left untested there is mostly drawing (engine3, world3, terrain, clouds), which `tools/check.mjs` covers in a browser. To measure: `npm i --no-save @vitest/coverage-v8@4.1.12`, then `--coverage`.
  Real bugs found and fixed, shared by every copy, live on the three test copies since ab11035 (not in the main game): Free Flight's pink line never went away behind the playne nor was drawn again after
  leaving it (`planRoute` kept the playne's own live position as its first point); "+" typed with Shift, Shift let go first, left the power sliding to full (`controls.ts`); the grown-ups' sum could show one wrong answer twice.
  Vite is 8.3.8 since 27 Dec 2026 (8.3.0-8.3.6 had a security notice for the development server; the built game came out the same).
  *Housekeeping* (owner: yes, 27 Dec 2026): **done**: `npm run lint` = oxlint (`.oxlintrc.json`: likely mistakes only, no style rules) + types of `src` and, new, of `tests/` (`tsconfig.tests.json`); the deploy
  runs it before the tests. Model scripts are linted without the unused-names rule: their unused colours hold places on the paint sheets, don't remove them. **Left**: split `flight.ts` (4,490 lines) at the END of Stage 1,
  one part at a time (Free Flight, the Chinook, friends, walking), nothing else changing. Shared helpers for the browser scripts: only when a script is touched anyway. Trimming the site: not needed (575 of 1,000 MB).
- **28 Dec 2026: far hills flickering, scraps of ground in the sky, phone pauses** (owner on the phone, facc6b9: "Still some stuttering, and the far mountains still had a flicker. Also, near JC, there was a strange bit of
  terrain built into the sky."). Test2 and Test3; live since caa73d7. (1) Flicker: the haze kept the camera's near distance from the start while the real one follows the height above the ground, so far hills got paler and
  darker with every bump below (`measureHaze` in `engine3.ts`). The same bug had wiped out most haze higher up, so its strength is now a choice, `HAZE_DISTANCE`: **owner, 28 Dec: C (0.2), after flying with B; may be adjusted later**. A 0.06, B 0.12, C 0.2, D 0.35 (D was too hazy for them);
  pictures of all four are on the owner's private page https://claude.ai/artifact/PQZTGRUMzYeggdLhjykuUd (update "chosen" there if it changes). (2) Scraps: Google's own coarse pieces hold loose bits hanging above the ground (275 m wide over Buffalo Mountain); `looseBits.ts` takes out small ones clearly above the ground, only on land over 200 m up, never long flat ones
  (bridges); small ones close to steep slopes stay. (3) The map-detail setting never reached the map's memory and piece limits on computers (a name hidden by a parameter in `setMapDetail`); iPads and phones keep what they really had.
  (4) Page size remembered instead of measured several times a frame (small gain only). The phone's remaining pauses are outside the game's own code (it reports 3-5 ms a frame) and can't be measured here: not claimed fixed.
  `tools/mapflight.cjs` now also takes `phone`.
- **28 Dec 2026 (later): menus, more scraps, crawling shadows.** (1) *Menus, Test3 only* (owner: "Need a static image OR a pre-recorded video loop for the menu screens. Don't like loading the map each time like it's doing."): one picture
  behind every menu (`public-next/menu/evening.webp`, taken in the game over the public photo map by `tools/menu-picture.cjs`; never over Google's map, whose pictures may not be kept), no second 3D world at all (`showMenuPicture` in `main.ts`), and the
  flying map gets ready behind the title: "Tap to fly!" to the menu 0.07 s here (was 6.9 s). The two settings about the map behind the menus are gone from Test3's page.
  (2) *Scraps the first rule missed* (owner's laptop picture near Jonesborough; view 36.283, -82.318, 800 m, heading 275): cones that are map pieces of their own, so `scraps.ts` compares suspects with every piece drawn around them (a worker, `scrapWorker.ts`,
  finds loose parts; at most 0.7 ms a frame on the game's thread). Only land over 200 m; towers (Atlanta), the New River Gorge bridge unchanged. One slab on Buffalo Mountain's ridge (36.2714, -82.3417) is joined to the mountain in Google's data and stays.
  (3) *Flicker of the playne in flight and of small surfaces while walking* (owner: "I suspect it's related to the shadows": right). three.js softens shadow edges with a grain fixed to the SCREEN; `steadyShadowEdges` in `look.ts` puts readings tied to the shadow in its place (one reading fewer;
  `tests/shadowEdges.test.ts` fails if a three.js update undoes it). Trap: the packed three.js has no comments in its shaders. And above 120 m the shadow's box stopped following the playne; now at any height (checked against traced rays), with a margin by playne size.
  Left: thin edges (wing edges, window frames) still step along a little (no multisampling), not the shadows. **Owner, 28 Dec: don't do anything on those yet, they look at this version in the game first.** Idea if wanted: 4 readings per pixel
  for the near pass only, computers only, into a buffer of its own with the picture so far copied in first (keeps every blend as it is). Checks: `$S/n45/shim.cjs`, `walk.cjs` turned the camera one pixel at a time.
- **29 Dec 2026 (later): the sky at Sharpest, and the laptop's built-in graphics chip.** Live since 04c0b5a. Test2 and Test3. The owner's two photos (F-16, Sharpest, past the
  mountain by Johnson City): a brown sliver still in the sky; the fast graphics chip forced: 62 fps, "chip 9 ms"; not forced (built-in chip): 56 fps, "chip 15 ms" at resolution 1.20x, "had the stutters again".
  (1) *Sky*: checked at Sharper before, and the owner flies at **Sharpest**, where the strip is cut over three and more pieces and far more pieces arrive than the search got through (a third of a millisecond a frame; about 200 suspects in line).
  Now a helper beside the game does it all with its own copy of the pieces on the screen (`scraps.ts` = `ScrapFinder`, run by `scrapWorker.ts`; the game's side is `scrapCleaner.ts`): a whole screen (140 pieces, 217,000 triangles)
  in 0.3 s here, so a piece is judged while it still fades in. Wider rule: a loose part also counts when nothing of its own piece is within 30 m (`WELL_CLEAR`), and up to 6 may hang together. Checked at Sharpest, standing at four spots (36.303,-82.345 to
  36.290,-82.339, 643 m, heading 158-162) and in flight at 249 m/s: clear, but for a few faint dots in one picture of ten while a scrap fades in. Nothing real taken: Grand Canyon, Royal Gorge bridge, Salt Lake City 0; New River Gorge and Denver a few loose triangles.
  **Check the sky at detail 5, at an F-16's speed.** (2) *Stutter*: the 60 fps rule looked at frame times only and took 56 fps for nearly fine. On computers the chip's own time now decides when the browser tells it (`byChip` in `resolution.ts`: over 12.5 ms it goes
  straight to what should take 11): the owner's built-in chip should end at about 1.05x instead of 1.2x; the fast one stays at full; phones and iPads don't use it. The performance line names the chip. Map pieces unpack over several frames (`startInSteps`, 3 ms a frame)
  and a new piece's first ground rays build no lookup tree (`groundIndex.ts`), computers only. Slowest 2% of frames here 24.7 -> 21.9 ms. What is left in the slow ones: the map library choosing pieces, and the browser's memory clean-up. Forcing the fast chip (Windows graphics settings) stays the better setup.
  `tools/mapflight.cjs` laptop and iPad: same as 92de288.
  **Owner, 29 Dec (posted in another chat by mistake, passed on): forcing the fast chip in Edge (edge://flags/#force-high-performance-gpu; the laptop has an Intel UHD and an RTX 4060) gives 50+ fps on Sharpest without stutters; and if the sliver can't be solved,
  live with it and take the attempts out again, so they don't cost speed.** Measured for that: the scraps' part in the game's own time is 0.19 ms a frame on average (98 of 100 frames under 1.2 ms, once 9 ms) at Sharpest and F-16 speed; the search itself runs beside the game.
  So: if the owner still sees scraps with this version, take `scraps.ts`, `scrapCleaner.ts` and `scrapWorker.ts` out instead of trying again.
- **29 Dec 2026: ground still hanging in the sky, stutter on Sharper (laptop), the step well.** Live since 92de288. (1) *Sky* (owner, f43d602, fast and low past Buffalo Mountain: "the artifacts are still in that same spot"; view 36.285, -82.335, 753 m, heading 152):
  the slab there comes in a new version at every level of detail (10, 40 and 65, 450 and 355 triangles), and the search only looked after 0.4 s, in a long line, and never at pieces of over 150. Earlier checks stood still, where it had time: **check it in flight**. `scraps.ts` now remembers where a scrap was, so
  other versions are out before they are drawn; looks at once at small pieces fading in (up to 1.2 ms a frame, 3 ms beside a known scrap, 0.3 ms otherwise); takes up to 1,500 triangles, but a big or wide piece must be clear by the map's own error there (hilltops stay). Checked against what was drawn at each removal: nothing whole
  taken in the Grand Canyon, the New River Gorge or Denver. (2) *Stutter*: the owner's pictures say 49 fps with 11 ms of game code in each 20: the graphics chip, on a 60 Hz screen, so some pictures stand twice as long. The automatic resolution thought 45 fps fast enough. On computers only (`resolution.ts`): aims at 57+, in one
  step, down to the screen's own points at any detail setting, tries back up after 30 s to 10 min. iPads and phones as before. New "chip N ms" in the performance numbers (Chrome, Edge). Not proven here: no graphics chip.
  (3) *Step well* (grey bar flashing, brown bar): floors end inside the well's panels (`INSET` in `jet-kit.mjs`), the step's board no longer 1.5 cm too long; Global 8000 and PC-12; the Phenom 300's exit window rim is whole. `samespot.py` had skipped dark colours; it counts them now.
- **28 Dec 2026 (evening): steps flashing like a strobe, and stutter on Sharper.** (1) *Steps* (owner's laptop picture: "These steps are going wild like a strobe"): NOT the shadows: the yellow edge of every tread lay in exactly the same
  place as the tread's own front, on all 12 jets with stairs, and the graphics chip picked either at random as the view moved. Fixed in `jet-kit.mjs` (`treadAt`). New check for this on every playne, door shut and open: `python3 scripts/pilot/samespot.py [folder] [ids]`
  (run it after every rebuild; a few spots are only where two parts cross). It also found and we fixed: the Global 8000's wing skin folded back over itself at the root, the gear legs' lower ends, the Chinook's ramp edges and grilles, cabinets' feet, galley back walls, side panels. From about 9,700 spots to about 300.
  (2) *Stutter* (owner: "trying the bombardier around TRI on sharper, and it's awfully stuttery"): partly our own: the search for scraps (`scraps.ts`, in cb2aef5) followed up 2,800 loose bits in a minute there and used its 0.7 ms in nearly every frame, with steps up to 17 ms. Now a loose
  part counts only when it hangs over ground of its own piece (the worker decides), pieces go to the worker one at a time once they are drawn, at most 0.3 ms a frame, and long steps rest halfway: a third of the time, 264 left waiting instead of 2,983; the sky near Jonesborough still clean, Atlanta and the gorge bridge unchanged.
  Slow frames are now as many as in caa73d7. The graphics chip's part can't be measured here: a picture of the performance numbers while it stutters would show it.
- **28 Dec 2026: quieter swaps of Google's map pieces** (owner, same laptop, 49 fps: "Much better, still lots of distracting loading of tiles about midway into the distance, and the far away mountains kind of had a flicker
  occasionally"). Test2 and Test3. Found by counting swaps (`tools/mapflight.cjs`, new: **run it as laptop AND ipad whenever the map's loading changes**). (1) The library fades a piece in only when a coarser one was there; every swap
  BACK to a coarser piece was sudden, on top of the finer ones fading out: `softSwap.ts` `fadeBothWays`, every device. (2) Swaps undone seconds later while weaving: a piece shown finer stays so until its error is 1.7 times
  smaller (`STAY_FINER`, in `google.ts` `viewError`), every device. (3) Computers: a swap takes 1 s instead of 0.3. (4) Computers: the frame-rate governor (0.85-2.6, slow from 24 ms) moved the whole map's detail a fifth up and
  down all flight; now as on iPads never finer than the setting, slow from 34 ms. Pretend laptop, 36 s: sudden 101 -> 3, undone 148 -> 60 (over 5 km away 44 -> 23), pieces drawn 339 -> 350. Pretend iPad: sudden 64 -> 1, undone 78 -> 31,
  pieces 194 -> 197, memory the same. New pieces ahead still arrive (about 34 a second at 340 kt low down): only softer. More pieces (`most` in `googleWorld3.ts`) would make each swap smaller, for processor time: not done.
- **28 Dec 2026: "Save for offline play" on the test copies** (owner: yes). It could not work on any of them: their service worker kept nothing on purpose (always the newest version); on Test2 and Test3 it never even started
  (their code runs after the page's "load"; `main.ts` now registers at once then); and those two have no recordings of their own (they use ../test/audio, `src/audio/voiceList.ts`). Now `src/game/offline.ts` puts the files in a
  store of the copy's own (`__SAVED__`), and `scripts/sw-test-copy.js` (written as sw.js by `vite.config.ts`) uses it ONLY when the network doesn't answer; with internet everything is still fresh and nothing is kept. The list now
  has all code files, the sky, clouds, place names and Test3's pilot. The button checks what was really kept before "All set!"; about 90 MB. Saved again after a new version: press it again (the old saved version keeps working offline
  until then). The main game keeps files as before (`public/sw.js`); that worker now only clears its own old stores. Check: `tools/smoke-offline.cjs` (saves, cuts the internet, opens again, flies), passes on all four copies.
- **27 Dec 2026: Google's map on Windows computers** (owner, Test3 in Edge on a laptop: stutters while pieces load, the ground right under the playne late). Test2 and Test3. Causes and fixes: (1) pictures were only
  packed on chips with ETC2 (iPads); Windows chips read S3TC: `s3tc.ts`, chosen by `PicturePacker.kindFor`, also for the photo map's roofs. (2) A computer unpacked three pieces at a time whatever the line, while fetching
  16: `loadPace.ts` unpacks more, fetches less when behind, and drops pieces no longer asked for. (3) No limit on pieces: now 300 x `tune.pieces` at high (in `googleWorld3.ts`, NOT `device.ts`, which the Cesium copies use).
  (4) Every device: a piece is only swapped when all its parts are there, and the parts of a list outside the view were put last (`loadOrder.ts` `wanted`), so the piece under the playne stayed a blur for 40 s.
  Same 60 s flight, pretend laptop: 134 pieces drawn instead of 22, 94 waiting instead of 1,934; pretend iPad: sharp under the playne in 8 s instead of 46, same frame rate, a sixth less memory. Not yet flown on a real laptop.
  Checks: Test3 all 38 (`fieldtakeoff` failed on the live 4f085c7 too: its pilot let go of the stick for 4 s just above rising ground; the check pulls up now), Test2 `free` and `planes`, unit tests in both modes.
- **27 Dec 2026: the 12 jets' instrument panels** (found by the linter; Test3 only, wrong in the live copy from 26 Dec up to ab11035): `atlas.mjs` had two places called `panel`, the cabin's wood silently replaced the cockpit's, so
  every panel around the screens was plain cabin wood without its switches and labels. The cabin's is now `bulk`. The same rebuild gives the G650ER, G700, Falcon 8X and Global 8000 their solid HUD glass: a wrong
  paint name ("satin" is not on the inside sheet) had stopped their last build unnoticed. **After `build.sh`, look for "NOT BUILT" in its output.** (To check a live jet file, compare it with `checks/test3/site/models`: the release compresses them, so they never equal `public-next/models`.) Shapes otherwise the same, triangle by triangle; rig files unchanged.
- **26 Dec 2026 (4): lessons and charters reviewed, then all ten bugs and the ideas done** (`docs/MISSIONS-REVIEW.md`, "What was done"). Shared by every copy, but the cloud
  sea is Test3 only. New: `src/game/flightPlan.ts` (clear approaches and climbs, runway needed), `src/data/{geoid,hills,landmarks}.ts` (made by `scripts/world/{geoid.mjs,hills.py,landmark-heights.py}`),
  `src/engine/three/cloudSea.ts`, `tests/{guidedFlights,flightPlan}.test.ts`. Simulated over real ground: 1,864 hands-off charters from every airport, all landed on their runway.
  *Google map stuck blank after a jump* (Test2 and Test3, found in a DEN-EGE test flight; `loadOrder.ts` `neededFirst`): pieces still in line for the last airport kept their old urgency, often
  "endless", and nothing new was unpacked: one piece drawn for a whole flight. Now whatever the map still asks for goes first. Also (`tryAgain.ts`) a piece whose request failed was never asked for again;
  now after 1, 3, 8, 20, then every 30 s. `world.debug.mapNow()` shows what the map is doing.
  Browser checks before release: Test3 all pass. Still failing, and the same on 6e0a4ce run side by side: on /test/ pad, switch, moon, phone, planes (several read three.js-only debug values), steps, third;
  on Test2 switch, steps, third. On /test/ heli and lessons need more than check.mjs's 8 minutes and pass when given it. (Comparing with an old commit in a git worktree: run `scripts/copy-cesium.mjs` there, or /test/ has no map.)
  Known, small: a Cessna climbing out of Branson (BKG) brushes a rise and flies on; at San Diego, Manchester and San Luis Obispo the approach passes 18-27 m over the ground.
- **26 Dec 2026 (3): the owner's photos of the misses.** Lesson, in the owner's words "these misses": look from the pilot's own seat and in the game's own
  conditions, not only at the part that was changed. Models are Test3 only; maps.ts, Night and the Moon are shared.
  *Doorways* (`jet-kit.mjs` `FWD`): the pilots' seats and the side ledge stood across the front of the door in the Global 8000, Falcon 8X, G650ER and G700; those cockpits are
  now 36-45 cm further forward (first the folded rail was blamed, wrongly). New checks: `DOOR=1 scripts/pilot/fixtures.py` (what stands in a doorway), `seen.py` (outside skin seen
  from inside). Room maps (`src/next/rooms/`) must be made again after any such move.
  *Windows*: a side window's frame ends where the windshield's begins (they overlapped on the Gulfstreams and the PC-12), dark ledge; the folded head-up glass is a real pane (was a wire loop).
  *Parking brake* (`cockpit.mjs`): a small red T-handle on its own plate (it was a fat red bar through other switches).
  *Landing gear* (`LEGS`): legs forward (12-30 cm on most, only 2 cm on the Gulfstreams, 4 cm on the Phenom 300; the HondaJet's 32 cm back, as in its drawing), 20-119 cm of wing before the flap, trailing arms, open wheel bays. The PC-24 and HondaJet are checked against the makers' drawings;
  *Checked against sources, 26 Dec 2026* (www.faa.gov is allowed now): the FAA Aircraft Characteristics table (faa.gov/airports/engineering/aircraft_char_database/aircraft_data) agrees with our wheelbase within 16 cm on the Challenger, HondaJet, Latitude and PC-12, and differs by 0.7-2.4 m on the others, but it is not reliable enough to move wheels by: Pilatus's own side view of the PC-24 (wheelbase 7.14 m, nose tip to main wheel 8.71 m; ours 6.91 and 8.67) is 60 cm from the table's 7.74, and the table gives the Global 7500 a shorter wheelbase than the Global Express. Embraer's brochure drawings have the wheels up. Still unconfirmed: G650ER, G700, Global 8000, Falcon 8X, both Phenoms, Praetor (a maker's side view with the wheels down would settle each).
  *Engine mounts* (`cowl`, `mount`): shaped arms that blend into the body and the engine.
  *Clouds* (`clouds3.ts`): the vertical streaks: sky at no distance (nothing there) was "moved" by a bogus amount while the view turned.
  *Big map* (`maps.ts` `standIn`, `marks`): it was painted blank at every zoom step until the new pictures came, and every marker was made again. Now what is loaded stands in, and markers only move.
  `tools/smoke-bigmap.cjs`.
  *Night* (Free Flight, Test2 and Test3; `engine3.ts` `moonlitNight`): dark, near a full Moon, the Moon about 10 degrees up in the east. "Now" keeps the Moon at its real place, often too high for
  the view behind the playne; and black night clouds hid it: they are moonlit now, and the disc is twice its real size and brighter. The map's light is unchanged. `tools/smoke-moon.cjs`.
  *Phones* (`PHONE_POINTS`): Test3 drew 1 in 9 of the screen's points with no edge smoothing; now about 1 in 4 with it. iPads were 1 in 4 with it already: unchanged.
  *Photo map, Tri-Cities*: big plain buildings outside cities are metal sheds, not three-storey offices (`photo_shapes.py` `style`); uploaded. New York and Mobile not made again.
- **26 Dec 2026: the owner's model and movement checks, second round.** Models and movement are Test3 only; hangar, controls, F-16 view, clouds are shared.
  *Hangar crash* (`src/ui/planeSpin.ts`, `modelStore.ts`): every card opened its own 3D view and never closed its pictures (45 MB a playne: 655 MB after 15); now one view for all, emptied each time.
  *Landing gear and tails* (`jet-kit.mjs`, `tail.mjs`): the wheels stand clear of legs and doors, wheel counts and door shapes as on each real one; the PC-12's
  rudder goes down to the tail cone. Checks: `scripts/pilot/{tyres,geardoors,gear,surfaces}.py`. *Steps*: the support bar no longer goes through the carpet (`rails.py` sees it now).
  *Movement* (`src/next/moves.ts`): no hands on tables or seats: arms hang where there is room, else a stooped sidestep. Arms are blended and limited as turns in
  space (`quatOf`, `shoulderBetween`): blending the three angles jerked the hand near a straight-down arm. A hand lets go of a rail nearer than 0.42 of the arm's length.
  Cessna: a new way in and out (`entry.behind` in the rig). `shake.mjs` counts the upper arm's own turn now, so its older numbers were too kind.
  The head keeps its place unless another is clearly better (`KEEP` in `room.ts`): in tight doorways it trembled between two equal ones, 5 cm squares apart. Jerks, live before / now:
  Phenom 100 776 / 450, PC-12 581 / 476, HondaJet 488 / 482.
  *Own head* (`figure.ts`): the head is its own mesh, hidden in first person. *Galleys and the cockpit divider* (`cabins.mjs`, `jet-kit.mjs`): built in, floor to ceiling
  (they were boxes hung on a curved wall).
  *F-16 view* (`planeView.ts` `headFrame`, `hudGlass.ts` `cornerPin`): the view turns with the cockpit; the green figures lie on the glass from any side. `tools/smoke-cockpitview.cjs`.
  *F-16 against real figures*: held turn 20.1 deg/s at sea level (real, informal sources: 20-21.5), best 23 (about 25), 16.7 held at 10,000 ft (17.5), Mach 1.2 low (1.2),
  Mach 1.81 at 40,000 ft (about 2.0). Nothing changed; the top speed high up is the one thing a bit low.
  *Moon* (`sky.ts` `setMoon`, `moonFace`): with "Now" only; real place and phase, half again its real width; lights nothing. `tools/smoke-moon.cjs`.
  *Clouds* (`clouds3.ts`): newly seen sky settles over 16 pictures, and the memory is read sharper while the view swings.
  *Controller*: LB / RB zoom on the big map and on foot (in the pilot's seat they stay the throttle). *Touch*: GO! / STOP above and below the throttle, the percentage on its knob.
- **25 Dec 2026: the owner's list after testing on the iPad.** Cabins, doors and models are Test3 only; flying, sound and clouds are shared.
  *Doors* (`walker.ts`): a door shuts only when nobody is on it; your own pilot steps clear first (`doorSpot`, `steer`). Door and seat both in reach: two
  buttons (`actionLabel` / `otherLabel`; B, Q). *Cabin camera*: stays inside on sofas and steps; the see-through cut that rolled seats up is gone.
  *Steps*: both hands on the rails. *Cessna*: new climb-in. Tests of all this need Test3's own modules:
  `PLAYNES_TEST=3 PLAYNES_ENGINE=three npx vitest run tests/doorsTest3.test.ts` (skipped in a plain run); browser: `tools/smoke-switch.cjs`.
  *Models* (`jet-kit.mjs`, `ch47.mjs`): stair rails on parallel links; `python3 scripts/pilot/rails.py <unpainted folder> [ids]` moves every door from
  shut to open and lists what the rails cut (all clean). PC-12 propeller clear of the nose. Chinook: closed edges and moving rams at the ramp.
  *Keep flying in another playne* (`src/game/otherPlayne.ts`): height, speed and power made to fit the new one.
  *F-16*: since the physics update full stick could turn it 65 degrees a second; now 19-22, as the real one (`turning.test.ts`).
  *PC-12*: a turboprop's sound. *Clouds* (`clouds3.ts`, `EDGE_GLSL`, `stirFor`): the library took points outside the picture as "not moved", which dragged
  streaks in from the edge; and the clouds' memory lets go sooner while the view swings. No extra passes. Off the settled picture after a fast look round: 7.6% -> 5.8% at once, 4.4% -> 2.8% after 0.4 s.
- **25 Dec 2026 (2): what was left over.** Test3 only. Moments with 5 cm or more in something hard (15 playnes, 3 pilot sizes; `walk.py`), beside
  arms along a held rail: 1,141 -> 665; the steps' rails on top of that: 1,606 -> about 60.
  *Steps*: hands on top of the rail with a nearly straight arm, feet closer together between narrow rails, body in the middle of the stairs. The HondaJet has
  one folding rail (the rear one), as the real one; the Phenom 100 keeps two, its stair frame clear of the sill. *Pilots' seats* (`sit()` in `moves.ts`): a new way in,
  found by a search against the console, wheel and armrests; standing nearly in the middle between tall headrests (`MIDDLE` in `jet-kit.mjs`), so the seat you FACE is
  the one offered (`nearSeat`). *Cessna*: hands go to the lap first, then the wheel; hips further forward past the door post. *Tables* 4 cm shorter at each end.
  Tried and dropped: feet lifted over the cockpit's step (looked like a stumble); standing nearer the Latitude's sofa (the pilot got stuck, `walk` found it).
  `tests/avatar.test.ts` is for the older pilots: 4 of its tests fail if run with PLAYNES_TEST=3, before and after.
- **25 Dec 2026 (3): the owner's model checks.** Test3 only.
  *Pilots*: `src/next/gait.ts` (new): walking and running outside follow the path a person's feet take. On steps the hands close on the rail
  (wrists turn, one hand at a time). In a narrow aisle the hands go to what stands beside it (`support` in `room.ts`, from the cabin's height map; not
  above 24 cm under the shoulder, or the elbows lift; not through a seat back). Pilots' seats: turned sideways and slid in. Feet stay planted at the
  door. First person: you look 110-120 degrees round, not at your own face (`NECK` in `walker.ts` and `planeView.ts`).
  *Models*, with a check for each kind of fault over all 15 (`python3 scripts/pilot/<name>.py <CHECK build folder> [ids]`; run them after any model change):
  `gear` (legs joined to wing or body), `geardoors` (doors against legs, through the whole movement), `surfaces` (flaps, rudder... through their travel; the
  flaps' roots inside the wing fairing and the F-16's tail roots are known and hidden), `doorshell` (the open door against the body: negative = clear; airstair jets only),
  `rails`, `holes` (outside skin seen from inside), `writing` (mirrored pictures; the jets' panels read "mirrored" because of how they are built: a false alarm),
  `loose` (parts touching nothing; needs `pip install rtree`). `scripts/pilot/shake.mjs`: does the pilot shake? `scripts/next/clearances.mjs` trims moving
  surfaces to clear the tail while building.
  *What changed*: door hinge on the skin's outermost point (the open door's shell went into the body on every jet); Gulfstreams' cockpit 0.4 m further forward, so
  the stairs have room; Falcon 8X tailplane from Dassault's photos (43 degrees, drooping tips); T-tail bullet fairing on the Praetor; HondaJet pylons; solid
  seats; PC-12 floor; F-16 sill rails, one nose-gear door (its side is from memory, not confirmed) and gear doors clear of the legs; Chinook ceiling panel the right way round.
  Pictures of unpublished models: `preview-model.cjs ... from=<folder>`; doors part open: `preview-moves.cjs ... open=0.5`.
  Left: short touches of the tallest pilot in the small cabins (head on the other seat's headrest while sliding into the Phenom 100's seat).
- **25 Dec 2026 (4): cockpits laid out like the real aircraft** (the owner: "make cockpit control layouts specific to the real aircraft. Check lots of
  sources to get it right."). Test3 only, all 15.
  *Jets*: `scripts/next/cockpits.mjs` describes each one (screens, standby, yoke or side-stick, levers, gear handle, centre console, hood), `cockpit.mjs`
  builds it, `cockpit_paint.py` paints it. Its header says what comes from makers' photos (Phenom 100EX and 300E, Praetor 600, PC-12 NGX, PC-24, Latitude,
  Falcon 8X) and what only from written descriptions (HondaJet, Challenger 3500, G650ER, G700, Global 8000). Corrected: the G650ER has yokes, the Global 8000
  side-sticks. *Cessna* (`c172.mjs`, `paint_c172.py`): today's Skyhawk from Textron's photo. *F-16* (`f16.mjs`): from descriptions. *Chinook* (`ch47.mjs`): five
  equal upright displays, two standby displays, fire handles on the centre panel, two control units, engine levers overhead: from descriptions; switch
  names on its small panels are plausible, not copied. An open simulator guide with its cockpit overview is on www.digitalcombatsimulator.com (not reachable here).
  *Light* (`engine3.ts`, Test3): the screens ("display" material) and the cabin's own daylight ("cabin") are set against the exposure each frame; the screens
  used to wash out by day and go white after dark, and the panels were nearly black.
  *Builder* (`jet-kit.mjs`): `conform` and `fatten`: no needle-thin triangles round the windshields (they left white specks; the Falcon is 38,000 triangles lighter too).
  *New checks*: `barehull.py` (what the pilots see that is outside skin), `gearfloor.py` (wheels through a floor; from inside, a leg is hidden once half
  folded, `planeView.ts`). `tools/shot-cockpits.cjs` photographs every cockpit in the real game.
  Left: feet brush the centre console for a moment getting up in the Challenger and Gulfstreams (5-8 cm).
- **25 Dec 2026 (5): cabins like each jet's own.** (The owner: "I'd like the jet interiors to match unique offerings specific to the jet models. And an
  attempt to make them look as fancy and impressive as pictures can show them.") Test3 only, the 12 jets.
  *Files*: `scripts/next/cabins.mjs`: `CABINS[id]` = what each cabin has (seats, tables for four, sofas, beds, cabinets, wardrobes, walls with screens, colours,
  patterns) and `buildCabin` (furniture, lit ceiling rails, side ledges, small things on the tables). `cabin_look.py`: paints leather, stitching, carpet, wood, stone.
  The inside picture is now 2048 x 2048 (`atlas.mjs`). `engine3.ts`: polished things indoors mirror a cream ceiling, not the blue sky.
  *From makers' or operators' photos*: Latitude, PC-12, PC-24, Praetor 600, Phenom 100, Phenom 300, HondaJet, G650ER, G700, Falcon 8X. *From written descriptions
  only*: Challenger 3500, Global 8000. Colours and patterns are one real choice each (buyers pick their own); no makers' logos.
  *Walking*: the way through may swing from side to side past a bed or a table for four (`laneAt` in `jet-kit.mjs`; `aisleCamera` in `walker.ts` follows it).
  A stand-up spot outside that lane let the pilot sink half a metre into the floor: `stand()` keeps it inside.
  `soft(..., { even: true })`: for blocks bent afterwards; without it slits open along their edges (`holes.py` finds them).
  The ceiling rail stops at the entry door (its posts swing through there: `rails.py`).
  *Pictures from the real game*: `tools/shot-cabins.cjs`. Files are 8-18% bigger, the number of draws is the same to +1. All 33 browser checks passed.
  Left: at tables for four only the aisle seats can be sat in; hands brush seat backs for a moment in narrow places.
- **24 Dec 2026 (3): the owner's list of 23 Dec.** All on the branch; new models and pilot movement are Test3 only, the rest is shared.
  *Pilot movement* (`src/next/moves.ts`, `walker.ts`, `pose.ts`): new gait on steps (one foot per step, a hand on the forward rail),
  no joint turns faster than a person's, turns go the short way round. Cockpit seats: forward between the seats as far as the console allows
  (0.44 m behind the hips), bottom onto the cushion's inner side, one bent leg after the other. Cessna's door: right foot
  over the sill, sit, left leg. Two `lounge` places on every sofa. Look at any of it with `tools/preview-moves.html`
  (`do=up|down|sit:n|stand:n|in|out`). Clipping check: build with `CHECK=1` (keeps material names, or soft seats count as
  hits), then `scripts/pilot/pose.mjs` + `walk.py`; `QUICK=1` does only the pilots' seats, `STEPS=1` only the steps.
  *First person* (Test3): your own body, in the cockpit view (`actorSeen` in `planeView.ts`; a tall pilot is lowered so the
  collar isn't round the camera) and on foot when you look down (`firstFov` in `walker.ts`).
  *Saved pilots* (`src/avatar/savedPilots.ts`, `src/ui/pilotPicker.ts`, owner's note on the checklist page): up to 12, in the save file too.
  *Models*: tailplanes and elevators no longer overlap the fin (Falcon 8X, Latitude); the Cessna's wheel legs and wing struts no
  longer stick into the back of the cabin.
  *Sea* (`src/engine/three/seaBack.ts`): off Boston Google shows the sea bed (3,050 ft shown at 900 m above the sea) with open edges where it
  meets the sea-level pieces near the shore. Now a surface 4 m under sea level fills it, and height above ground counts from it. Sea
  level comes from a small table of the US coasts (test: `sea.test.ts`).
  *Photo map on the iPad (25 Dec)*: roofs and walls are packed (ETC2) into one picture store (`roofPictures.ts`), each block one mesh; 19-70
  blocks used to be refused for memory, so no buildings showed. Ground photos with see-through edges are packed too; detail goes ahead of the
  playne (`terrain.ts` `focus`). Trees: 6 m squares with the roads clear (`photo_roads.py`, then `photo_split.py --trees=t2`; `pieces.trees` in
  patches.json); in New York and Tri-Cities too since 25 Dec (the map host answers with an hour-old list after an upload). Tests that stand for an iPad must set `maxTouchPoints` to 5 (Playwright says 1).
  *Pink path*: shows for every airport picked, the Chinook too (it was only for airports never landed at).
  *Flying*: flaps move over a second or two, lift-off without a jump (`smoothFlying.test.ts`); the pink path turns no tighter than the
  playne (`route.ts`); "speed brakes out" only when they open; the controller view shows flap speeds and the brakes; X gets
  out, stands up; the landing card can be closed; airports can be picked on a map.
  *Graphics crashes, 24 Dec*: a real pile-up found (likely, not proven, cause: it can only be confirmed on the owner's iPad). Every playne flown stayed
  on the graphics chip until the page was reloaded, with its opened pictures in ordinary memory. Eight flights near LGA at iPad size: 390 MB + 193 MB
  before, 184 MB + 2 MB now. `src/engine/three/modelStore.ts` keeps only the last big file, and closes pictures once they are sent. Tests:
  `modelStore.test.ts`, `tools/smoke-planes.cjs` (also: pictures come back after a graphics reset). Still possible: pack the playnes' pictures (one 2048 x 2048
  is 22 MB; check the lettering).
  *Graphics crashes, 23 Dec* (a big jet at a few thousand feet; Mobile): cause NOT found then. 4.5 minutes round Mobile here: memory
  level (170-208 MB), no leak. What was done: after a graphics reset the device keeps 20% (then 34%) less map for five days (`glCare.ts`).
  *Stutter at 1,500 ft and with messages*: not reproduced here. (24 Dec: nor is any shader or big picture prepared for the first time in flight, cartoon or Google.) Detail no longer goes back and forth at the piece limit; pop-ups cost
  no layout; the device voice is only stopped when it was used.
  *iPad blur*: `.ios-top-bar` is now really painted (WebKit looks for a solid fixed bar 4 px below the top edge).
- **Map usage page**: `tools/usage/index.html`, on the site at /usage/. The owner signs in with Google; it reads this month's map openings from
  Cloud Monitoring. Project ID and Client ID stay in their browser: never put them in the repo. First real use (23 Dec): the free map
  pieces' counter has "3d" in its name too and was shown as 1.4 million openings and an $8,442 bill (Google's bill: $0). Now a
  counter only counts as openings if it says "root" or has a limit per day, and no day is over that limit; otherwise the page shows
  no cost and lists everything it got. The right counter
  is "3D Tiles root requests per day" (owner's screenshot, 23 Dec: about 460 in December, 126 on the 23rd, limit 10,000). Check: `tools/check-usage.cjs`. (Browser
  checks with Google's map use the owner's key and count as openings too: 1,000 a month are free for everything together, so use the cartoon
  or photo map for tests unless Google's map is what is being tested, and keep that to a few runs a day.)
- **1 m photo-map test area: Mobile (MOB), Test3 only** (24 Dec 2026; owner: "I want a 1m test area to try. Make it as realistic as possible"). In the
  map option "Real photos (test)", next to Tri-Cities and New York. About 46 x 33 km: 1 m photos over the middle 34 x 22 km (0.5 m over the airport),
  fading into the national 15 m satellite layer; 153,474 buildings, heights and trees from the USGS laser scan, 87 bridges.
  - *Files*: a second list on the map host (`PHOTO_LISTS` in photoData.ts; only Test3 reads it; if one list can't load the other still works).
    Since "Photo map in pieces" that is `areas/`, in R2. The first copy is still in KV under `next/` (335 MB, no longer read by any copy; it can be
    deleted to make room, KV is at about 885 MB of 1 GB).
  - ***Areas in pieces*, for areas of any size** (24 Dec): only what is near the playne is loaded, in zoom 11 map squares (14-16 km).
    `scripts/world/photo_split.py <built folder> CODE <out> --name=MOB1` cuts a finished area up; `CLOUDFLARE_ACCOUNT_ID=<id> python
    scripts/world/photo_r2.py <out>` sends it to R2 (changed files only, refuses to go past 9 GB in the bucket). A rebuilt area needs a new name (MOB2),
    because browsers keep files for a week. Game: `src/world/photoPieces.ts` (small map squares wait for their exact heights; trees and tall buildings within
    5 km; a rough height grid of the whole area is always there). Worker: serves only `areas/` from the private bucket, photos from zoom 11 down out of
    one pack per square. On this computer: `node tools/serve-maps.mjs <out> 8953 <older list's folder>` and `?photomaps=http://127.0.0.1:8953/`.
    Checked: heights, trees and tall buildings the same as the whole area's at 200,000 / 120,000 / 18,000 random places; as fast as KV; `smoke-pieces.cjs`
    flies 250 m/s at 150 m across the squares. Not done yet for big areas: the *builder* still makes an area in one go in memory (build in blocks).
  - *Build*: `photo_airport.py <out> MOB <national layer>` (needs rasterio; 3,740 photos in ~7 min with 4x4 pieces, then ~4 min), `photo_textures.py`,
    `photo_lidar.py <out> MOB AL_SWCentral_1_B22 10 9` (~9 min; `roof_heights()` picks the roof out of the branches), `photo_trees.py <out> tidy MOB` (after every
    lidar run), `photo_buildings.py`, `photo_bridges.py`, `photo_runways.py <out> MOB`. Upload: `PREFIX=next/ CF_ACCOUNT=<id> python scripts/world/photo_upload.py <out>`.
  - *In the game (Test3)*: photos at half brightness (`PHOTO_GAIN`: about Google's level; New York 0.85), fine grain under 900 m (not on the low look), baked real-looking
    trees with groves in woods (`tools/bake-trees.html`), crisp runway markings exactly over the photo's (`runwayPaint.ts`, ends measured by photo_runways.py),
    the cartoon ground round an area in natural colours (`uPlain`), pictures packed (`PicturePacker.photo`: 24-65 MB at iPad size), credits line.
    Trees are planted a little each frame (25 ms in one go before, 3 ms now).
  - *Shared fix (Test2 too)*: the photo map's first rough pieces put the playne 6 m under Mobile's runway, 12 m over Tri-Cities'; on a runway the exact height is
    used now (`runwayGround`).
  - *Trees missing after a start on a runway* (Test2 and cartoon map too): three.js caps an instanced shape at the first count it was drawn with
    (`_maxInstanceCount`). `ThreeBillboards.frame` makes a new shape each time, which also frees the old buffers.
  - Pictures: `tools/shot-photo3.cjs`. Doing the same (1 m within ~17 km) at all 424 airports is more than the plan below: about $1.1 a month.
- **National photo map** (not in the game): `scripts/world/photo_us.py`, ESA WorldCover 2021, zoom 12. **Finished 24 Dec 2026**: the 48 states,
  186,519 tiles, 7.3 GB, every file checked whole, all in R2 (about 9 GB with the lower zooms: make it smaller before adding those). Next: smaller files, lower
  zooms, the owner's choice of sharpness near airports, then a way for the game to read it. Tiles are kept in Cloudflare R2 (switched on 23 Dec), private bucket `playnes-maps`, under
  `build/us-z12/`: `scripts/world/r2_store.py save US` / `load US` (needs CLOUDFLARE_ACCOUNT_ID; refuses to go past 9 GB, free is 10).
  Costs: Cloudflare has no hard cap for R2 (budget alerts only e-mail). When the game reads it: keep the bucket private and go through the
  `maps` worker, which on the free Workers plan stops at 100,000 requests a day (about 3 million a month; R2 gives 10 million reads free). The container is
  switched off when the chat is idle, which stops the build: run it as a tracked background job; finished blocks are kept.
  *Sizes and cost* (24 Dec, estimates from the TRI and NYC pictures; 424 airports; R2 is $0.015 per GB a month above 10 GB): 2 m photos within 12 km of
  every airport about 29 GB; plus 1 m within 5 km, 37 GB; plus 0.5 m within 2.5 km, 42 GB. With the base layer (7.3 GB, about 2.4 more for the lower zooms) that is
  $0.43, $0.55 or $0.62 a month. The slow part is fetching: 540,000 to 960,000 pictures, 6 to 11 days at the 1 a second seen before (24 Dec: 9 a second with 4x4 pieces, so about 1 to 2 days). The base re-saved
  as AVIF would be about 44% of its size (slightly softer): not needed at these prices.
- **Physics fixes** (owner, 23 Dec: "Fix all the physics issues except don't do fuel/weight yet"). Shared code: /test/, Test2, Test3; the main
  game is pinned. All in `src/sim/physics.ts`, `assist.ts`, `src/data/aircraft.ts`; `tests/bookNumbers.test.ts` holds them to published numbers.
  - Lift-off, pull hint and lessons go by indicated airspeed (Denver, Aspen: a longer, faster roll).
  - Takeoffs: `takeoffFt` (published, over 50 ft) sets `takeoffPush` per playne; the 1.3 x push in Easy is gone. The jets' published
    figures allow for an engine failing, so the game aims at 80% of them. If speeds or thrust change, the test prints the new `takeoffPush`.
    G650ER, G700 and (Telluride only) Falcon 8X can't lift off before the end of 9 short or high airline runways (Telluride, Jackson Hole...).
  - Wheel brakes per kind (`BRAKES`), reversers 0.07 g: landings average the published distances, each within 35%.
  - PC-12 and PC-24: flaps-up and takeoff-flap stall speeds of their own (`vstallClean`, `vstallTakeoff`; `stallSpeed()`). The PC-24's
    flaps-up figure (104) is an estimate; the PC-12's come from 1.3 Vs in a Swiss handbook page. The hangar shows the flaps-down speed.
  - F-16: thrust grows with speed (1.15 x its weight standing still), the afterburner is the last tenth of the lever (`BURNER_LEVER`),
    hard turns cost speed (`HARD_TURN`): holds about 20 degrees a second at sea level, 15 at 15,000 ft (was 26 and 18).
  - Cessna: best glide at 68 knots (`vglide`, `windmillK`: the propeller brakes at idle).
    The takeoffs are measured with the stick back and the co-pilot's own climb (as the game flies them); the reduced takeoff thrust
    ends 3 s after lift-off. Check on it: the Cessna at 95 F needs 1,855 ft (handbook about 1,880).
  - Not done: fuel and weight (owner: not yet).
- **Speed test, landing sound, settings in the save file** (owner, 24 Dec; shared code: /test/, Test2, Test3):
  - The speed test flies the same way every time (`speedTestSettings()`, `SPEED_TEST_PLANE` in settings.ts): F-16, midday, calm, in the
    cockpit seat, no place names, friends, tour or performance numbers. It had used whatever was last picked (outside start, sunset). Quitting
    stops it within a tenth of a second (`waiter()` in speedTest.ts); it used to finish its step, then throw you to the home screen, even out of a new
    flight. `tools/smoke-speedtest.cjs` (cartoon map dressed up as Google's: no opening used).
  - Engines fade out behind the cards after a landing or crash (`stopFor()` in flight.ts, `hushEngines()`), the co-pilot talks on. `tools/smoke-landsound.cjs`.
  - Save files hold the settings (`settingsForSave()`: known ones with sensible values), never the map keys; graphics quality, map detail and cloud look
    only between the same kind of device. `tools/smoke-save.cjs`.
  - Jets' open steps (`toTheFoot()` in walker.ts; owner: on the Global 8000 the pilot walked through the bottom of the steps, then jumped up halfway): only
    an 8 cm strip down the middle counted as the steps. Now you curve in to the middle, get on at the foot, and the sides are solid. And in the
    over-the-shoulder view forward no longer turns sideways at the foot (an old camera direction in `stick.was`). `tests/steps.test.ts` (every jet, from
    nine places), `tools/smoke-steps.cjs` (look at its pictures too).
  - Folding jet stairs (Test3's 12 jets; owner: "They seem to grow and shrink from nowhere during the animation"): the stairs were one piece scaled up
    from nothing. Now solid pieces, as real ones: frame fixed to the door, lower part folded back over it on a hinge, treads flat against the frame,
    handrails lying across them (`piece()` in `scripts/next/jet-kit.mjs`; saved in the model as stowed). `DoorPart` got `when` (its part of the door's
    travel), `slide` and `stow` (drawn only while open or with the camera close); `door.stowed` = how far in the folded pile reaches, and the walker keeps
    out of it (`stairsRoom()`). Door 4.5 s (was 2.4). Falcon, G650ER, G700, Global: stairs 12-17 cm narrower, or folded they are in the left pilot's head.
    Look: `tools/preview-door.cjs` (`KIT_FOLDS=1` prints its input, and `POKES`: stowed pieces through the skin). `tests/foldingSteps.test.ts`.
    Real ones, sources: Airstair (Wikipedia), US11186353 (Bombardier: the door drives the handrail, which drives the lower step), US20230242238 (Textron, bifold).
  - Size of buttons and text (`src/ui/pageSize.ts`, `uiSize`; Test2, Test3; owner: "The phone web app in iOS zoom setting is too high"): the page's viewport tag
    draws the whole page smaller, as Safari's page zoom does; Automatic = 75% on phones (100% if Safari's own zoom is already on), 100% elsewhere; 50 to 100% in
    Grown-up settings. The 3D picture keeps its pixels (engine `pageZoom`). The compact phone layout now goes up to 670 page points high, phones only.
    `tools/smoke-phone.cjs`. Not seen on a real iPhone yet: check the notch side in the Home Screen app.
  - Settings: going back (B or the arrow) with something changed asks "Save your changes?", Yes picked (`leave()` in screens.ts `parentCorner`). Free Flight with a
    saved flight: the controller starts on "Keep flying" (padNav.ts). A resumed flight plans its route again, so the pink line comes back
    (`applySnapshot`). Another page starts at its top (`show()`). `tools/smoke-pad.cjs`, `smoke-resume.cjs`, `smoke-phone.cjs`.
  - Owner's card, Test3 c8f317b, iPad, Sharper: 60-61 fps in every row, also "A third more map pieces" (448 instead of 336; cpu 5 ms instead of 3);
    "as before 22 Dec" 41. (May have been flown with sunset or an outside start.) Next step if the owner wants it: `pieces` up by a third in Test3, after the
    crash near Mobile is cleared up.
- **Three flying options** (owner, 23 Dec; all off / Normal to begin with, and then exactly as before; `tests/options.test.ts`,
  `tools/smoke-options.cjs`; in /test/, Test2 and Test3):
  - "Weight in the controls" (settings, `heavy`, `StepEnv.heavy`): roll and pitch rates build up and die away (`weighty()`, `Perf.rollLag`,
    `pitchLag`: 0.12 s F-16, 0.16 s Cessna, 0.65 s the biggest). Free Flight and charters, never lessons.
  - "Air" in the Free Flight setup (`airTemp`: Cold 14 F, Normal, Hot 95 F; `setAirTemp()` for the whole flight): density and speed of sound;
    `perfFor` always calibrates on a standard day. Charters and lessons: Normal. The Chinook climbs less in the heat.
  - "Chinook: rotor air" (settings, `rotorAir`, `heli.ts`): air cushion under 18 m, more lift from about 16 to 80 knots, and settling into
    its own downwash (faster than 800 ft a minute down, under 17 knots): more lever doesn't help, flying forward does. With crashes off the
    co-pilot still catches it. Off while the autopilot holds the height (big map open).
  - Flying a friend's playne, your own two settings go with you (`PilotSettings`); the air is the friend's.

- **23 Dec 2026 (UTC): commercial assessment written.** Owner: "Note, this is no longer a game targeted at children." New text and
  features are for a general audience from now on; the existing child wording stays until the owner says to change it. The
  assessment is a private Claude Doc, "Can Playnes be sold? Commercial assessment" (find it with list_artifacts). It is not
  copied here because this repo is public. Checklist: the assessment came off, its follow-ups went on.
- **Owner's notes from the checklist page, 23 Dec 2026.** Test2: "I don't particularly care about test2 right now. I mainly just wanted it to
  document the last version before we did major updates in test3. You can apply optimizations to it, but it's not a priority for
  testing." Satellite map mode for iPads: "Don't think this is a concern anymore." Main game over New York: "Main game is similar" to
  Test2. All three came off the checklist, with the low cartoon-map flight (ticked).
- **24 Dec 2026 (2): the blur at the top of the Home Screen app, and the fifth speed-test card.** Owner's photo: the top strip is
  still blurred (the TEST3 label under the status bar too). It's iPadOS 26's own blur, but it does have an off switch: a solid
  fixed bar over 10 points tall at the very top (`solidTop` in `src/ui/fullHeight.ts`, `.ios-top-bar`; it paints nothing). iPadOS should
  then fill the status bar with its dark blue. Only an iPad can confirm it. If not: `apple-mobile-web-app-status-bar-style`
  "default" is the next try (read when the icon is added, so the owner would have to add it again: save file first).
  Second route: the full screen button now shows in the Home Screen app too, where the device allows it. Speed card: 1.6x pieces
  is the most this iPad holds (PLAN-fps-and-detail.md, fifth card). Confirmed good by the owner: crisper ground ahead, LaGuardia
  start, controller, long flight.
- **The owner ticks items off on a private page** (claude.ai artifact "Playnes checklist", made 23 Dec 2026; find it with
  list_artifacts). Its database, collection `items`, holds one document per item: `text`, `section`, `order`, `done`, `note`
  (what the owner saw). Before each report: read it (db_list), take ticked items off the checklist below, act on the
  notes, then bring the page in step (new items added, finished ones deleted). Never undo a tick or overwrite a note.
- **24 Dec 2026: tighter turns, calm cloud edges, small pictures in the clean view.** Owner: "Much better now." Then four things:
  *Turn radius* ("I'm pretty sure the f16 turn radius isn't at full potential again. May want to verify that for the other
  jets, too."). Two causes: (1) a stick moves in a circle, so pushed over and pulled back at the same time it gave 57 degrees of bank
  instead of 80: a full circle at 450 kt took 109 s instead of 36 (every playne, controller and screen yoke). Now
  `squareStick` (`src/input/pad.ts`): full bank at the rim whichever way is pushed most. (2) Free Flight capped the F-16 at 80 degrees (5.8 g) and
  the jets at 60 (2 g): `tightestBank` (`src/sim/assist.ts`) lets them go to their g limit (9 g, 2.5 g) when fast enough for the
  wing to hold it; pulling back as well never asks for more than the wing holds, so no height is lost. F-16 at 450 kt: 18-19 s
  a circle at every stick angle; Phenom 300 at 288 kt: 64 -> 49 s to the side, 104 -> 38 at the diagonal. Tests: `turning.test.ts`. Shared code: also in /test/.
  *Cloud edges* (`KEEP_GLSL` in `clouds3.ts`): the library held the clouds' memory to each frame's few noisy rays. Now it drifts
  there over a quarter of a second. Edge points that jump: 1.5% -> 0.1% a frame, inner light flicker a third. Memory
  is emptied after a jump of 300 m (was 5 km). Test2 and Test3.
  *Clean view* (`src/ui/miniState.ts`): a wing with its flap, three wheels, a power bar, the air brake while it's out.
  *Even more detail ahead?* Not changed. A third more pieces (448 instead of 336) makes about half of the spots 1.5-4.5 km ahead a quarter crisper in the headless
  flight, the rest the same; whether the iPad keeps 60 fps with it is what the speed test's row "A third more map pieces" says.
- **23 Dec 2026 (night): sharp ground ahead when flying low, and a clean view for the controller.** Owner: no stutters any
  more; but under about 1,800 ft "you only see good detail pretty close to the jet"; and "a feature on the hud to tap that
  toggles all the touch controls so we can have a clean view when using a controller".
  *Detail, three causes* (F-16, 170 m up, 480 kt, near New York, Google mode, Test2 and Test3):
  (1) The order pieces loaded in (`src/engine/three/loadOrder.ts`). A big piece is only swapped for its finer parts once ALL
  of them are there, and the part at its far corner waited behind 600 finer ones: every few seconds the map fell from 80 pieces
  drawn to 11-15 coarse ones. Now a part is as urgent as the piece it holds up: 170-200 drawn, steadily.
  (2) The cameras that measure runways within 60 km asked for as many pieces as the view (590 -> 1,190), loaded first, and
  counted against the view's budget. In flight they now wait (`canWait`) and don't count.
  (3) Low down, half the pieces went to ground under 1 km away (`detailShare.ts`: `detailDistance`, a haze factor, `far` 0.8).
  Blur in screen points at 120 m, 1.5 / 2 / 3 km ahead: 17 / 22 / 19 -> 6.5 / 7.1 / 7.2, the near ground as before.
  Also `pieces` 1.6 in Test3 (the card's "a third more", 60 fps on the owner's iPad) and 1.4 in Test2.
  Tried: 6 or 8 pieces prepared at once instead of 4: no faster here, not used. Longest frame in the test browser as before.
  *Clean view* (`src/ui/cleanView.ts`): a small hand button by the height gauge, there only with a controller connected. Hides
  every touch control (also Get out, Names, Friends, "?"), flying and walking; keeps dials, minimap, captions, Pause. A line
  shows power, wheels and flaps. Remembered; controls return by themselves if the controller goes. Shared code: also in /test/.
  Browser check: `clean`. Neither is confirmed on the iPad yet.
  Checks: Test3 all, Test2 (8 of them) and /test/ (`free`, `clean`) pass. `fieldtakeoff` fails now and then when the computer is
  busy (the F-16 comes down hard at 330 kt after the bump: a strike, as the game's rule says); alone it passes.
- **23 Dec 2026 (late): the owner's video of the stutter, and blurry ground ahead of the F-16.** Owner: "Still stutter. I
  think I saw at least 3 in this video. It's also annoying to have the tiles loading so close to the jet and being blurry
  until then." The clip (F-16, 480 kt, 700 ft, New Jersey) has three stops of 4-6 frames, 8 and 11 s apart, each with a
  2-frame one 1.1 s later; nothing on the map changes at those moments.
  *Stops, most likely cause:* the browser clearing its memory. The game's own map code was flown over the same route in
  Safari's JavaScript engine (bun, `BUN_JSC_logGC=1`): a full clean-up about every 8 s, 45-70 ms on this
  computer, about 2.5 million objects. Now (`src/engine/three/mapList.ts`): a piece's place is one object instead of 30, a loaded
  piece no longer holds on to its file and reader (only `asset`, which has Google's copyright line), and iPads keep 1,200 pieces
  instead of whatever fits. 0.65 million objects, 208 MB instead of 669, 18 ms instead of 45. NOT yet confirmed on the iPad.
  *Blurry ahead, three bugs:* (1) under 1,000 ft the ground-measuring camera switched off `focusMap` and the look-ahead
  altogether (they only worked with one camera): now worked out per camera (`viewError` in google.ts). (2) The speed estimate fell to 0
  on uneven frames, so the look-ahead came and went (`ViewSpeed`). (3) RoomFit never gave detail back in a fast jet, because
  pieces are always on their way there. Also: 750 m look-ahead instead of 300, less detail for the sides at jet speed, no extra
  easing up to 500 kt where the piece limit already holds, 16 downloads at once instead of 6.
  Pieces wanted on that flight: 280-300 steadily (was 100-560); of those drawn, 125 in the two finest steps (was 40).
  In Test2 and Test3. Measuring trap: bun needs stand-ins for ImageBitmap, or nothing is ever unloaded.
  Browser checks: Test3 all pass. Test2: `third` fails, and fails the same on 4846dd1 (live before this): in Test2's older
  cabins the third-person view loses the pilot at some spots by the PC-12's front and back, and one in the Global 8000.
  The better inside camera spots came with Test3's cabins. Not changed.
- **23 Dec 2026 (evening): Test2 draws like Test3 now, and Test3 has a little more map.** The owner's card: Test3 at 56, 61, 61
  fps; they said yes to both. Test2's own choices (`TUNE_TEST2` in `src/engine/three/tuning.ts`) are what that card
  measured: joined full-screen steps, lighter clouds' shadows, the packed, focused map in even steps, no blur
  behind the buttons. Test3 is the same with `pieces` 1.4 instead of 1.2 (294 pieces at Sharper on a tablet; the card's "a
  third more" was 336, at 60 fps). `TUNE_BEFORE` stays for the speed test's "as before 22 Dec" row and `?tune=`. The card
  is now named after the copy it runs in. Test2 keeps its own playnes, pilots and cabins.
  Low over Manhattan in Test2 (test browser, iPad size): 237 pieces instead of 155, 160 MB of map instead of 295, none
  refused instead of 777. At iPhone size (low look): 170 pieces, no errors. Not yet seen on a real iPad or iPhone.
- **23 Dec 2026 (day): the stutter over New York, and the third speed-test card.** Owner's card (iPad, Test3 521755e):
  50-59 fps, against 59-60 on the card before; and "every so often the game would stutter - perhaps while
  loading more tiles? It was noticeable."
  *Found* (same 60 s flight up Manhattan, drawing calls left out so this computer runs at full speed): 66 times
  a group of 6-13 new pieces (up to 3 MB) went to the graphics chip in one frame; choosing the pieces took a
  third of the work of every frame; the map library sorted its whole memory after every hidden piece.
  *Done* (Test3, switch `steady`, `src/engine/three/mapPace.ts`): pieces go to the chip as they arrive, one or two a frame,
  before they're shown (0-2 bursts left); pieces are chosen every second frame for a
  slightly wider and further view (no gaps in turns at 10-60 deg/s; faster: every frame); memory tidied 3 times a second; map photos are opened in the
  background worker (Safari opens them on the game's thread); quicker ground trees. Work a frame 12.3 -> 9.4 ms
  here with the same number of pieces; settled picture the same. *The piece limit* is back from 1.5 to 1.2 times `maxTiles`
  (252 at Sharper on a tablet): the higher one is what cost the iPad its 60 fps. The speed test has a new row, "Map's
  work in every frame". *Owner's next card (4846dd1): 56, 61, 61 fps, processor 4 ms.* Measuring script idea: replace gl.drawElements with an
  empty function, then log every frame's uploads.
- **23 Dec 2026 (night): five jobs while the owner slept.** Owner: "Can't speed test right now. Anything you can
  work on overnight?"
  (1) *Runway lights* (Test2 and Test3, `POINT_VERT` in engine3.ts): plain lights now shrink and dim with
  distance (as if 4.5 m across, never under 1.6 px) and add to what is behind them, so far away they are
  separate dots, not a bar. The PAPI lights are as before.
  (2) *Google data*: the sharper map took 19% more for one measured flight (table's notes in
  docs/PLAN-fps-and-detail.md); piece limit raised by half so it never draws less than the old map did; packing a
  picture is 40% faster.
  (3) *Smaller playne files* (Test3): `scripts/next/squeeze.mjs` packs every playne's GLB when the site is built
  (meshopt; public-next/ keeps the originals). All 15 within half a millimetre of the original. G700 4.2 to 1.9 MB
  (as sent: 2.0 to 1.2 MB). Anything that loads a Test3 GLB needs `setMeshoptDecoder`.
  *Far-away playnes*: beyond 200 m the cabin isn't drawn (`Placed.inside`, a third to a half of a jet's
  triangles). A light pilot turned out not to be worth making: the whole pilot is 14,000 triangles, a jet up
  to 169,000.
  (4) *Cabins* (Test3): feet go down in front of the seat, then slide under the panel; the last foot slides in
  under a table; feet step up over a raised floor's edge first and then across (`edge` in moves.ts); you turn to
  the front a step back from the pilots' headrests; the doorway line of doors right behind the pilots
  (Global 8000, a little in G700, G650ER, Falcon, PC-12) keeps clear of the seat backs. Walking check, 11
  cabins, moments with 5 cm or more: legs 838 -> 496, arms 318 -> 214, heads 67 -> 64 (worst 23 -> 18 cm).
  Tried and dropped: a lower foot lift or a nearer foothold (clear of the panel, but through the cushion;
  walk.py doesn't count cushions, so check that too).
  (5) *dompurify* updated to 3.5.2 (the game only shows its own fixed credit texts through it; the main game keeps
  its pinned version until the next promotion). `npm run check` (`tools/check.mjs`) runs all the browser checks.
  (6) *Painted clouds* (the low look, iPhones; Test2 and Test3): the dotted dark outline is gone. Half see-through
  edges wrote a distance, so the sky was never painted behind them; they are now cut out cleanly.
  Trap: the walking check writes gigabytes of poses; delete each playne's folder after scoring it.
- **23 Dec 2026: 60 fps on the owner's iPad, and a really sharper map in Test3.** The second speed-test card
  (Test3 81d46d9): 59-60 fps over New York at Sharper, Safari's limit; the old way 40. Then plan step 6: the map was
  held back by memory, not by the detail setting. Map pictures are now packed (an eighth of the memory) and the
  detail goes where you look: `packPictures.ts`, `etc.ts`, `etcWorker.ts`, `detailShare.ts`; switches
  `packed` and `focusMap` in tuning.ts (Test3 on, Test2 off; fixed for a flight, the speed test doesn't change them).
  Numbers, traps and what was tried in `docs/PLAN-fps-and-detail.md`. The performance numbers show "pictures
  packed N" and "room N.NNx" (how far the detail is eased). Not yet seen on a real iPad.
- **22 Dec 2026 (last): the owner's speed-test card, and what it switched on in Test3.** Card and table in
  `docs/PLAN-fps-and-detail.md`: 39-40 fps the old way, 49 with all the new drawing. Now on in Test3: small
  colour format, FXAA, lighter clouds (also only every 8th frame), and three new ones the card pointed at:
  `leanDepth`, `smallGlow`, `flatGlass` (tuning.ts). `sharpen` stays off (won nothing). The speed test is
  version 2: it compares with Test3 as it is now. Trap: with `leanDepth` the haze reads the depth of the
  buffer the world was drawn in, so no step before it may swap the buffers (the sky went black);
  `CloudPass` skips its copy for that. Seen on the way, older, in Test2 too, not fixed: far away at sunset an
  airport's runway lights melt into one thick glowing bar.
  Painted clouds have a dotted dark outline in the low look (before and after alike).
- **22 Dec 2026 (late): speed test by parts, and the first fps / sharper-map steps.** Owner: "Work on that
  speed test/improvement plan". See the table in `docs/PLAN-fps-and-detail.md`. New: `tuning.ts` (switches;
  Test2 all off, Test3 joined passes and the 4x slant filter on), `sharpenPass.ts`, `speedParts.ts` (flies the
  same stretch over New York 19 times, one thing changed each time, and shows the milliseconds
  saved against "everything on", which is measured three times because an iPad slows as it warms up). It
  forces Sharper, the "smoother" 3D clouds and the device's starting look, and puts the owner's
  settings back. The old test (`speedTest.ts`) is now only for the Cesium copies. Compare pictures with
  `$S/n17/cmp.cjs` (loads the map fully, freezes it, then switches). Seen on the way, older and not fixed: the
  clear of the clouds' shadow memory in `resetHistory` (clouds3.ts) fails ("All attachments must be
  unique"), so that memory isn't emptied on a new flight; bad values are caught elsewhere.
- **22 Dec 2026 (night): black map and jet after a graphics reset, F-16 leg, clipping, fps plan.**
  (1) *Black map, jet and pilot* (owner: "Climbing out in 3rd person view crashed the map and made the
  tile, jet, and avatar black"). An iPad drops a page's graphics when it uses too much memory. Two
  faults: in Google and photo mode the home screen's cartoon world stayed loaded as a second 3D engine
  (about half of all graphics memory), and after a reset decoded pictures are gone and went back as
  black. Now `freeHomeWorld()` (main.ts) lets the home world go once a flight's world is up (it loads
  again on the way home, over a still picture), an engine being destroyed gives its context back, and
  `onGraphicsReset` (engine3.ts) loads every playne's and pilot's pictures again, Google's pieces again
  (google.ts `reloadTiles`) and rebuilds the cartoon ground (terrain.ts `rebuild`). Reproduced in a
  browser with the pictures killed as iOS does; it recovers in Google and cartoon mode. Not yet seen
  on a real iPad. Shared code: Test2 has it too. (Google's map comes back coarse to fine, far to near;
  one piece a frame left the ground missing for minutes in the slow test browser, so `GoogleTiles.reloading`
  prepares up to 8 at once until it's back.)
  (2) *F-16 leg*: `reach()` flips when a foot passes the hip. The climb is re-staged (src/next/moves.ts)
  and `steady()` limits how fast limbs turn; `tests/flail.test.ts` keeps every climb and sit in every
  playne under 1,300 degrees a second (the F-16 was at 2,836 to 6,235).
  (3) *Head and feet* (Test3): `scripts/pilot/room.py <ids>` bakes a small map of the free space in each
  walk-in cabin from its finished model (`src/next/rooms/<id>.ts`, 5-9 KB); `src/next/room.ts` uses it
  as you move to lean the head clear of ceilings and to stand feet on the real floor beside furniture.
  **If a cabin's model changes, run room.py for it again.** Walking
  check (`scripts/pilot/walk.*`), moments with 5 cm or more inside something, all 15 playnes, about
  19,700 moments: heads 142 -> 39 (worst 27 -> 17 cm), feet and shins 317 -> 209 (worst 13 -> 12 cm).
  What is left: the PC-12 headrest when turning sideways; the last foot under the instrument
  panel getting in and out of pilots' seats; feet by tables and cabinets (Challenger, Global,
  Chinook). Tried without gain: other foot paths into the pilot's seat (over the cushion; higher;
  highest early on).
  (4) *Start outside* (owner: "places the avatar too close to the playne"): `standOff()` in flight.ts
  starts you 3.2-6 m out from the door spot (further for longer playnes) and a bit towards the nose,
  facing the door; behind the ramp for the Chinook. Shared code: all three test copies. The door button
  now shows once you have walked up to it.
  (5) *Plan for frame rate and map detail*: `docs/PLAN-fps-and-detail.md`, from the owner's four iPad
  cards. Not started; waiting for the owner's go-ahead.

- **22 Dec 2026 (evening): the "not perfect yet" list and the inside camera (Test3 only).** The owner
  asked to fix all five leftovers, and to check that pilots are visible from the third-person camera
  inside. All of it is behind `MOVES` (null outside Test3) or in Test3's own files. (1) Narrow cabins:
  slim seat backs (`SLIM`), better walking lines and side-steps; the walking check's touches
  (`scripts/pilot/walk.*`, moments x cm) went from about 720 to about 140 over all 15. What is left is
  short: the head near the ceiling while turning into the pilot's seat (Phenom 100, HondaJet, PC-12,
  Phenom 300; up to about 20 cm for a moment), feet and shins 5-10 cm on some steps and seats.
  (2) PC-12 (`pc12Front` in jet-kit.mjs, from Pilatus's side-on photos): passengers' door and steps
  front left, cargo door at the back, wheels and wing moved to match; right windows line up with
  their painted rims, and right-only windows on any jet get a rim. (3) Cessna: a right-hand door
  (`rig.guestDoor`); passengers use it, so nobody climbs over the pilot. Back seats: they step in and
  lean, then it cuts to sitting (the squeeze itself isn't shown). (4) F-16 canopy opens to 37 degrees;
  Chinook console and lane narrowed. (5) Friends: `src/net/body.ts` sends the drawn pose (~30 small
  numbers, `fg`; right door `dg`); older copies ignore it. Their body loads while they are parked, so
  the first moment isn't missed. (6) Inside third-person camera (walker.ts `aisleCamera`,
  `stepsCamera`): 2.1 m back in the aisle, looks at the body; when a wall is nearer it stands beyond it
  and cuts it away (camera near plane). "Forward" on the stick follows the camera. Tools:
  `tools/smoke-climb.cjs` (two players), `tools/smoke-third.cjs` (is the pilot in the picture).

- **22 Dec 2026 (morning): memory leak, cloud dots and lettering fixed; better models started.**
  From the quality check (`docs/PLAN-quality-models-avatars.md`). (1) Leak: engine3.ts
  `removeModel` frees a one-off avatar's shapes and a playne's light dots; six flights in a row
  now hold 157, 216, 216, 267, 267, 267 shapes (was 176, 253, 268, 334, 349, 364; what is left
  is new playne types, kept on purpose). (2) Cloud dots: clouds3.ts `SETTLE_GLSL`: the first 16
  frames are a running average, then fresh points are mixed in instead of overwriting, and new
  sky at the screen's edge uses the smooth blend. (3) Lettering: `paintLetters` in
  build-models.mjs lays the callsign on the skin as a small see-through picture (outlines in
  scripts/letters.mjs, Inter Bold) instead of raised blocks; all 15 playnes and hangar pictures
  rebuilt, nothing else in them changed (compared point by point) except the HondaJet, whose
  callsign moved from behind the engine to the engine covers and whose tail air brakes lost a
  grey patch. The close pass also starts further away when nothing is close (finer depth). Seen
  in Test2 and the Cesium copy. Not yet seen on a real iPad. `NO_RIGS=1` bakes one model by
  itself, so all 15 take about 4 minutes, 3 or 4 at a time.
- **22 Dec 2026: fewer pixels when it's slow (Test2 and Test3).** The owner still got ~30 fps on
  the iPad at Sharper with the smoother clouds (my "about 50" was a guess for the LGA runway from
  software drawing). iPhone card, High graphics, version 2e64e97 (fps): LGA runway smoother / full
  / painted clouds 20 / 23 / 18, fewer pixels x0.8 **39**; New York 16 / 14 / 18; FULL fixed 15,
  automatic 32. Reading: pixels are the cost, not the clouds. It drew 3496x1508 because Safari's
  page zoom was (by the numbers) at 50%: the page is told the window is twice as big.
  src/engine/three/resolution.ts (tested): (1) `pageZoom`: page zoom is taken out of the drawing
  size, the clouds' size and the map detail, so any zoom draws the same (High on that phone:
  1748x754). (2) `ResolutionGovernor` (in engine3's frame loop): on Sharper and Sharpest only,
  under 45 fps for 4 s drops the resolution a tenth, at most to 0.8 (= Normal's 1 pixel a point) or
  0.7; back up only when the extra pixels should still leave it over 45, waiting longer after a
  failed try. If the lowest step doesn't help (Low Power Mode holds pages at 30 fps) it goes back
  to full and waits 1, 2, 4, 8 minutes. The speed test's fixed rows switch it off; new row "Over
  New York: automatic" and a Mpixels column. Not yet measured on a real iPad or iPhone.
- **Test3 (22 Dec 2026): .../Playnes/test3/, the copy for the big model update.** The owner said
  yes to the sample Cessna and pilot: "Finish them, but create a Test3 going forward since this
  will be a big feature update." New big-feature work goes to Test3; Test2, /test/ and the main
  game keep their models. Test3 = Test2 (three.js) + new files, own saved progress
  (`playnes-test3.`; first start copies Test2's, or the main game's). Build:
  `PLAYNES_TEST=3 PLAYNES_ENGINE=three npx vite build --outDir dist-test3`. vite.config.ts swaps
  src/data/rigs.ts and src/avatar/{rig,actor,glbCache,figure}.ts for the ones in `src/next/`, and
  copies `public-next/` over the built files. Voices come from /test/, as in Test2.
  - **Pilot** (`scripts/pilot/kit.py`, then `slim.mjs` -> public-next/models/pilot-kit.glb, 1.8
    MB): MakeHuman's CC0 body (its data folder is an argument; none of its AGPL code), our own
    clothes, hair, hats and paint. The browser (src/next/pilot.ts) picks the pieces of a look,
    dyes one picture and joins them: about 0.1 s, 11,000 to 15,000 triangles, 1 mesh. Every choice
    on "My pilot" works. `spread()` in src/next/rig.ts shares the game's 11 joints over 19. Long
    hair is one draped sheet. `tools/preview-pilot.html` shows looks (development server).
  - **Cessna 172** (`scripts/next/c172.mjs`, `paint_c172.py`; rig src/next/rig-c172.ts; hangar
    pictures `NEXT=1 node tools/render-planes.cjs c172`). Full-size cabin: floor and seats lower
    than the old one, which was 14 cm short of head room.
  - **Clipping check**: `node scripts/pilot/pose.mjs <out> seats|stand|climb [ids]` poses the
    pilot with the game's own code, `python3 scripts/pilot/check.py <out>` tests every edge
    against every surface (MODELS=<folder of unpainted builds> to name the materials). Cessna:
    12 of 12 seated people clean (4 seats, 3 sizes); climbing out, 8 of 30 moments have a hand or
    foot brushing the wheel, door sill or carpet, never the head or body. walker.ts: the size
    change for low roofs now follows how far sat down (it popped when climbing out; all copies).
  - **All 14 other playnes rebuilt (22 Dec 2026, overnight).** `TMP=<folder> bash
    scripts/next/build.sh <ids>` = shapes, baked shadows, `src/next/rig-<id>.ts`, painting into
    public-next/models/ (TMP keeps the unpainted builds; FAST=1 skips the shadows). The 12 jets:
    `scripts/next/jet-kit.mjs`, `atlas.mjs` (where things are on the two pictures),
    `liveries.mjs` (made-up paint schemes), `paint_jet.py`, `cabin_paint.py`. F-16 and Chinook:
    own files (`f16.mjs`, `ch47.mjs`, `paint_*.py`) on `mil.mjs` / `mil_paint.py`. The build
    function must be a file's only export. Lamps keep the materials navRed / navGreen / white, or
    the night-light dots go. 1.6 to 4.6 MB and 41,000 to 121,000 triangles each.
  - Checked: everyone seated in every seat (3 sizes). Chinook 102 of 102 clean; the 12 jets 361 of
    366 (the other 5: a tall co-pilot's thigh grazes the yoke by 1-2 cm: Global 8000, Challenger
    3500, Latitude, PC-12, PC-24); F-16: only a tall pilot's shins brush the lower panel by about
    1 cm. Each loaded in the real Test3 game (ground, cockpit, a spot in the cabin) without errors;
    Latitude and F-16 also in the air with the gear folding, and at sunset. NOT checked: a real
    iPad or its speed; the night-light dots by eye.
  - Climbing the F-16's ladder: shins and feet brush the rungs and canopy rail; the check's canopy
    hits don't count (it tests it closed). Falcon 8X nose wheel and Phenom 300 main wheels show a
    little at the very end of folding, then the game hides them.
  - **Walking, doors, steps, climbing and jumping (22 Dec 2026, Test3 only).** `src/avatar/moves.ts`
    is `null`; Test3 swaps in `src/next/moves.ts`, and every new behaviour in walker.ts sits behind
    `if (MOVES)`, so the other copies move as before. Feet land on real treads and stay put, a hand
    takes the rail, hands and feet go up the F-16's rungs in turn, the Cessna is a foot in, bottom
    on the seat, other leg in; jumps wind up, tuck and land with the knees. New airstairs with rails
    on the 12 jets, tucked armrests, lanes that match the real gaps; HondaJet's door 10 cm and its
    four cabin seats 20 cm further back (Test3 only). The shared `spec-*.mjs` are untouched.
    Check: `node scripts/pilot/walk.mjs` + `python3 scripts/pilot/walk.py` walk all 15 with the
    game's own code (SPARSE=2 is quicker); `tests/moves.test.ts`; `NEXT=1 node
    --experimental-strip-types tools/smoke-doors.cjs <test3 url> <folder>` in the real game (ONLY=
    latitude, f16 or ch47). Result: every seat and door reached in all 15; no torso or head through
    a wall or roof, except: shoulders and hips brush the seat backs in the HondaJet, PC-12 and
    Phenom 100 aisles (gaps narrower than a pilot); in the Cessna a head can brush the roof lining
    or a front seat back while changing seats; shins or feet touch a doorway edge, a pedal or the
    centre console by a few cm. Friends still see the old simple poses (`src/net/friends.ts`). The
    PC-12's passenger steps are at the back in our model; the real one has them front left.
  - Cost against Test2, same flight (software drawing, so counts only): 168 draws against 221,
    287,000 triangles against 241,000. Real speed: the owner's iPad.
  - Known leftovers: tiny tags at the T-shirt's inner sleeve and neck corners; a tuft of long
    hair can show beside the helmet.

- **One chat only (from 21 Dec 2026).** The owner stopped using the second chat ("Duet");
  this Claude Code chat is the only one working on the branch. Still: pull first, push every
  change, and update this section before stopping. Note: Duet had no browser, so none of its
  20-21 Dec Test2 changes (the entries below marked "Duet" or "not tried in a browser") were
  ever seen running; they were checked only by the deploy's tests, type check and build.
  Last version from this chat before Duet's run: 6284030 (20 Dec 14:02).
- **22 Dec 2026 (late night, 7): lighter 3D clouds and a "Cloud look" setting.** Owner chose
  cheaper 3D clouds plus a switch, keeping today's clouds as an option. Grown-up settings,
  Test2 only: "Cloud look": "3D, smoother (default)", "3D, full detail (slower)" (as before),
  "Painted (fastest)" (settings.cloudStyle, src/world/cloudPrefs.ts style, set from main.ts
  cloudsOn(); phones still always get painted). Smoother (clouds3.ts setLight): the library's
  "low" settings, but keeping the edge puffs (shapeDetail), marching on through thick cloud
  (minTransmittance 0.01; "low"'s 0.1 left them pale and see-through) and two steps toward the
  sun; drawn at half a point per screen point on touch screens (0.75 on computers;
  CLOUD_POINT_SCALE_LIGHT); their shadow maps worked out every other frame (the shadow pass's
  update wrapped). Our own overrides (no light shafts, no cloud haze, shadow reach 60 km) are
  re-applied after any preset change. In the container (software drawing, so only the ratio
  counts) the lighter clouds cost about a third of the full ones (frame 210 ms against
  360-430, painted 118), and looked about the same (solid, puffy). Speed test (Test2) version 8:
  LGA runway smoother / full-detail / painted / fewer pixels, New York smoother / full-detail /
  painted, then FULL fixed / automatic; the Cesium copy keeps its old rows.
- **22 Dec 2026 (late night, 6): iPad speed test results (version 18a1fde, Test2, Google).**
  Owner's card (fps / low / frame ms / cpu ms): LGA runway fixed 38/29/26/5, automatic
  40/36/25/5, no 3D clouds 57/53/18/4, fewer pixels x0.8 51/48/19/4; over New York fixed
  37/31/27/5, automatic 36/29/28/6; FULL fixed 37/32/27/5, automatic 35/30/28/5, less detail x1.5
  37/31/27/4. Drawing 1475x1025, detail 14, ~295 MB. Reading: the iPad's graphics chip is the
  limit (cpu 4-6 ms of a 25-28 ms frame). The 3D clouds cost about 7 ms a frame (40 -> 57 fps
  without them); 20% fewer pixels gives about +11 fps; the amount of map detail makes almost
  no difference (New York fixed / automatic / x1.5 all ~36 fps), so loading less map won't
  help. Every New York and FULL row had the 3D clouds on. Options put to the owner: cheaper 3D
  clouds on the iPad (lower cloud resolution, fewer steps, updated every other frame), a
  separate "3D clouds" switch, or slightly fewer pixels.
- **22 Dec 2026 (late night, 5): pilot picture retry; save files; new long hair.** Owner:
  the captain editor sometimes shows no 3D pilot; wants saves as a file to download and load
  (with the pilot) instead of the code box; the long hair "looks pretty bad", especially from
  behind. (1) src/ui/planeSpin.ts gives up cleanly if the iPad hands it a lost 3D context (or
  loses it later); the pilot screen (screens.ts pilot(), mount) tries again after 0.4, 1 and 2
  s, then shows a "Tap to show your pilot" button. (2) New src/game/saveFile.ts: a JSON file
  `playnes-save-YYYY-MM-DD.json` ({game:"Playnes", version:1, saved, progress, pilot}); no
  settings or map keys in it. Grown-up settings > Progress: "Save to a file" (iPad share sheet,
  so Save to Files; a plain download elsewhere) and "Load a save file" (also takes an old
  PLAYNES- code in a text file; asks first, showing Wings / playnes / flights / pilot name).
  The code box is gone. Checked in Chromium: downloads, holds the pilot, loads back.
  tests/saveFile.test.ts. (3) src/avatar/build.ts `longHair()`: a solid curved sheet from cheek
  round the back to cheek, tucked under the top cap, covering the ears, soft strand grooves,
  a wavy uneven bottom, longest at the back. Looked at front / side / back / three-quarter,
  with and without the pilot cap.
- **22 Dec 2026 (late night, 4): Home Screen app top blur and bottom band.** Owner's
  screenshots: the blur at the top was the TEST2 badge sitting under the status bar (iPadOS
  blurs what's under it): t2.css puts it below the safe area. A plain blue band along the
  bottom: the known iPadOS quirk where a Home Screen app drawing under the status bar
  (black-translucent) is still told the page is shorter by the status bar's height. New
  src/ui/fullHeight.ts (called before the game starts): in a whole-screen Home Screen app that
  is short by 1-60 points, sets --app-h to the real screen height (html, body, #world and #app
  use it), and nudges a resize so the 3D view fills it. Checked with a pretend app (834 tall,
  told 810): fills 834; normal Safari unchanged.
- **22 Dec 2026 (late night, 3): Home Screen app fixes the controller; pause quiet; stick
  settings; yoke springs back; screen stays awake.** Owner: in the Home Screen app (no Safari
  UI) the bumpers and triggers work and it runs smoothly; nothing else helped (full screen,
  grabbing focus back). So on iPad the controller needs the Home Screen app (tell players).
  Then: pause silences the game (audio.ts engineBus: engines, wind and friends' engines fade
  to 0 in Flight.setPaused, the co-pilot stops; menu clicks still play). Settings "Controller:
  left stick (flying)" and "right stick (looking)", 1 to 10, default 5 (settings.leftStick /
  rightStick; Controls.stickLevel; pad.ts shapeYoke: a curve, level 10 = about straight through
  as before, 5 = about 0.33 at half push; a full push (95% of the stick or more) is always full
  control at every level, owner: the first version capped the default at 0.85 and the playne
  couldn't turn as tightly as with touch; lookScale 0.4 to 1.6x for looking, on
  foot too). The controller's yoke springs back to level with the stick unless real controls
  are on in Free Flight (Controls.ctx.holdYoke, set by Flight); the guide text says so. Screen
  wake lock (navigator.wakeLock) held while the game is open, asked again after a tap, a
  controller press or coming back to the game; "screen kept awake yes/no" in the numbers. The
  blurred strip at the top of the Home Screen app: the page already draws under the status
  bar (black-translucent, viewport-fit=cover); the blur is iPadOS's, no web setting removes it
  (asked the owner for a screenshot).
- **22 Dec 2026 (late night, 2): owner's iPad numbers.** "keys none" (the shoulder presses are
  not sent as keys, so blocking Tab can't help) and "page focus NO (lost 64x)": each LB / RB /
  LT / RT press toggles the focus out of the page and the next one brings it back, so a held
  bumper is never seen (power only in 10% taps). Safari's tab strip and address bar were on
  screen: the presses likely move the focus round Safari's own UI. Next tries for the owner:
  full screen, then the Home Screen app (manifest display "fullscreen"; no Safari UI at all;
  note iOS keeps its storage apart from Safari's, so progress starts fresh there). Added: when
  the focus goes while the controller is in use, the game tries to take it back
  (window.focus + an invisible focusable element, at 0 / 60 / 250 ms; "grabbed back Nx" in the
  numbers), and the numbers say whether it's full screen and whether it's the Home Screen app.
  If none of that works: an iPad map without the shoulder buttons (owner to choose).
- **22 Dec 2026 (late night): cause found: iPadOS keeps LB / RB / LT / RT presses.** Owner:
  every bumper or trigger press showed the "took the controller away" note; pressing the same
  button again (sometimes a few times) gave the controller back; RB slid the power to full.
  So each shoulder press moves the focus out of Safari's page, and while it's out the page sees
  the controller frozen as it was (RB still held: the hold-to-slide ran to 100%). Pad.poll now
  checks document.hasFocus() every read: no focus = every button let go, sticks centred, and
  nothing read; when it's back, buttons already down (the press that brought it back) are
  ignored until let go (test in tests/pad.test.ts). Experiment: keydown is logged (performance
  numbers "keys ...") and Tab is stopped while the controller is in use, in case iPadOS sends
  the shoulder presses as Tab-style focus keys. If the shoulders can't be kept, the iPad needs a
  map without LB / RB / LT / RT (asked the owner).
- **22 Dec 2026 (night): controller still going dead on the iPad after using the bumpers.** Not
  reproduced in Chrome (full takeoff roll with a pretend controller: input fine throughout).
  Lead: since iPadOS 26, people report some Xbox controller presses make iPadOS take keyboard
  focus away from Safari's page (e.g. B), after which the page gets no controller input while
  touch still works. Added: pad.ts watches page focus (blur / focus / visibility, plus a 0.5 s
  check) and the controller's own timestamp; padNav.ts shows "The iPad took the controller away
  from the game. Tap the screen once to give it back." when focus goes while the controller
  was used in the last minute. The performance numbers' controller lines now show page focus
  (and how often it was lost), seconds since the controller last sent anything, held buttons,
  raw sticks, the yoke, power, and TOUCH ON if the on-screen yoke is held. Full screen from the
  controller: browsers only allow it from a real tap or key, so A on that button shows a note
  to tap it instead. Waiting on the owner's iPad screenshot to confirm the cause.
- **22 Dec 2026 (evening): iPad slowing down more and more after the throttle moved (owner,
  with a controller).** Cause found in src/audio/audio.ts EngineSound.update: every frame it
  scheduled 5 new setTargetAtTime glides (pitch, loudness, wind) and never cleared them. Chrome
  drops the old ones; Safari keeps them, so on iPad the audio and the game got slower the longer
  the engine sound changed. That's likely also behind the earlier "slow on longer flights" iPad
  reports. Now glide() clears the setting's list first (cancelScheduledValues(0), hold the
  current value, then glide), and the engine updates at most 10 times a second and only when the
  throttle or speed changed (friends' engines too). Controller hardening at the same time: the
  read loop asks for the next frame first and catches errors per handler (one bug can't stop the
  controller); the "is a menu up?" check (it makes the browser measure the page) runs 5 times a
  second while flying, plus fresh on each press; the on-screen yoke measures its size once a
  second. The performance numbers have a "controller" line: reads a second (about the frame
  rate), slowest handling, where presses go (game / menu / map / guide), and any errors.
- **22 Dec 2026 (later): controller running + menu gaps.** On foot, pushing the left stick
  nearly all the way (past 0.9) runs, like the touch pad (Controls.walkInput). Menus (padNav.ts):
  B closes a playne's card (clicks its backdrop), LB / RB page the card to the previous / next
  playne, holding A holds a press-to-hold button (the grown-ups button: holdToOpen marks it
  data-pad-hold; A down / up send pointerdown / pointerup; the "Meet your playne" spots and the
  chat picker work on press too: PRESS list), left / right change a drop-down (Free Flight's
  state list), the hangar opens with the ring on your playne, and going back to a menu rings
  the button you were on. The focus ring no longer sets position / z-index (it could move
  absolutely-placed buttons). Checked with a pretend controller (scratchpad padmenu.cjs).
- **22 Dec 2026: game controller (Xbox-style) button map, menus, big map and a Controller guide
  (owner's map), on /test/ and Test2.** All controller reading is in src/input/pad.ts (one
  reader polled every screen frame; a press is seen once) and routed in src/input/controls.ts
  by where the player is (Controls.padMode): "guide" (the guide open), "menu" (any menu, card,
  tour or pop-up on screen: src/ui/padNav.ts topLayer), "map" (the big map), else "game".
  *Flying:* left stick = yoke that stays where it's left (HeldStick: let go, it keeps the
  furthest reading of the last 130 ms; brought back slowly by hand, it ends about centred; the
  on-screen yoke shows it); click left stick = centred (fly straight); right stick = look round,
  click = look ahead; D-pad up / down = flaps up / down; D-pad left / right = rudder, or the
  Chinook's slide (not in the owner's map: the right stick used to do it); View = camera;
  Menu = pause; RB / LB = power +/- 10% per tap, sliding at 50%/s held past 0.25 s; A = wheels;
  X = radio; Y = speedbrakes in the air, wheel brakes while held on the ground; RT = big map;
  LT = town names. *Walking:* left stick walks, right stick looks, click = look ahead (walker
  resetLook), A jumps, X uses (doors, seats), View = your eyes / over the shoulder, Menu = pause.
  *Menus:* left stick or D-pad moves a yellow ring to the nearest button that way (repeats while
  held), A presses, B goes back (Back / Close / Keep flying / the tour's Back...), sliders move
  with left / right; a new menu rings its main button. *Big map:* a yellow cross in the middle;
  left stick (or D-pad) moves the map, right stick zooms, click = whole map, A picks the airport
  at the cross, X flies there, Y clears the route, B or RT closes. *Help:* with a controller
  connected the "?" button offers "Screen tour" or "Controller guide": a drawn controller with
  labels for Flying / Walking / Menus & map (LB / RB change page), pressed buttons light up and
  the sticks move; B or Menu closes. Tests: tests/pad.test.ts (held yoke, dead zone, presses).
  Driven in the container with a pretend controller (scratchpad padtest.cjs): every mapping
  above did what it should, including menus, map, pause, guide, Cessna flaps and walking.
- **21 Dec 2026 (night): started 1,230 ft under LaGuardia after a crash at Salt Lake City,
  and LaGuardia's slow loading, fixed.** Owner (iPad, F-16): after a crash near SLC, a LaGuardia
  start put the playne about 375 m under the runway; LaGuardia took far longer to load than
  other airports.
  *Slow loading (reproduced):* a Free Flight start measured the runways of every airport within
  30 km before the loading screen ended. LaGuardia has four (LGA, JFK, EWR, TEB: eight runway
  ends), measured two at a time with up to 15 s each: 57 s in the container against 15 s at
  Tri-Cities, and the measuring filled the map's memory. Now only the starting airport is
  measured up front (when resuming away from it, the nearest airport within 30 km);
  refreshNearbyRunways measures the others as the playne comes near, as it already did past
  30 km. Container (iPad memory budget): LaGuardia start 33 s (was 73), after the SLC crash 15 s
  on the loading screen (was 60).
  *Under the runway (cause found in the code, not reproduced in the container):* 375 m is how
  far the flat middle of a coarse map piece (~140 km across) sags under the curved Earth. The
  ground index counted any piece as "the finest the map has" once the map had nothing loading
  for 2.5 s, and when the map's memory is full (after a long flight, on an iPad's smaller
  budget) the map library stops asking for finer pieces, so "nothing loading" happened with a
  1 km-coarse piece under the runway. Fixes: (1) groundIndex.ts: only a piece 40 m fine or finer
  can count as final that way (SETTLED_FINAL_MAX_ERR); (2) ground.ts plausibleRunwayHeight: a
  measured runway height must sit -60..+20 m from the published elevation (the ellipsoid
  offset in the US is -8..-50 m), else it's dropped and the published height is used
  (flight.ts believableHeights, for the start, missions and nearby runways); (3) startHeight
  doesn't believe a reading more than 20 m under the runway's line (it waits; after 25 s it
  starts above the line). Tests: 200 pass (coarse piece never final when loading stops; the
  LaGuardia numbers). Re-flown in the container with an iPad's memory budget: LGA, DEN fresh;
  SLC flight, crash, Go home, LGA: on the runway, ground known, 0 ft below the wheels.
- **21 Dec 2026 (evening): floating past the runway end at Concord-Padgett (USA), fixed.**
  Owner: placed on the runway at Concord, then on the takeoff roll "the runway drops off while
  the playne stays straight", no takeoff registered. Reproduced in the container (Google mode,
  Cessna, full power, no pull): along the runway the playne followed the ground within 0.5 m;
  past the end of runway 2 the real ground drops ~18 m, but runwayUnder() still counted the
  playne as on the runway (onRunwayArea: 400 m past each end, 120 m each side, since Nov) at the
  end's height, so it rolled on 15-18 m above the ground, "on the ground", then dropped 16 m
  at once. Not Duet's. Fix: on the streaming 3D maps (Google, ion) runwayUnder uses
  onPavedRunway (runway.ts: 60 m past each end, half width + 20 m to the sides); the offline
  maps keep the big area (they flatten the ground there). Re-flown: past the end the playne
  follows the real ground down; a pulled takeoff lifts off at 36 m/s and says "First takeoff
  from USA!"; side pictures on the runway all the way. Test: tests/runwayArea.test.ts.
  Note: the game lifts off only when the stick is pulled (rotate); without it a playne keeps
  rolling to the end.
- **21 Dec 2026 (afternoon): side-by-side check of Duet's work (this chat, with a browser).**
  Built 6284030 (this chat's last before Duet) and af900e5 (Duet's last) and flew the same
  flights in Google mode in the container's browser (look low, 860x480; scripts in the
  scratchpad, not committed). Results, same on both unless said:
  - Free Flight starts at TRI, DEN, LGA, SLC (Cessna), AVL (Chinook): on the runway, same
    height within 0.1 m, side pictures match.
  - Free look up and back, F-16 25-60 m over the ground near TRI: no false landing.
  - Level flight into Mount Pisgah: crash on both.
  - F-16 final into GSP runway 22: "Firm" landing on the runway on both. On af900e5 the playne
    rolls at the runway line (261.0) with the readings at 259.3-259.9 marked "about"; on
    6284030 it followed the readings. Not visible in the pictures; noted.
  - Look (cartoon map, medium): midday clearer and greener on af900e5 (clouds' haze off),
    Sunset the same. Home screen the same. Hangar paging (arrows, keys) and the Time of day
    buttons on the Free Flight screen work and save.
  - Fast and low over New York (F-16 250 m/s, 150 m up): Duet's version drew fewer map pieces
    (6-22 against 15-48). Part of that is its coarser jet-speed detail (45.8 vs 33.3, the 2.2x
    step, by design); part was the ground camera. Its loading line was the same length within
    run-to-run noise (two runs of 6284030: 1,407 and 2,011 waiting).
  Fix (this chat): the ground camera (groundIndex.ts follow) is off above 300 m over the ground
  (was 1,500), looks ahead only below 60 m (was 300), and asks for coarser pieces above 40 m
  (height/10, was height/20). Re-flown: free look, hill crash and GSP landing as before; more
  pieces drawn fast and low. Tests pass (197). Frame rate and memory blackouts can't be judged
  in the container; they wait for the owner's iPad.
- **21 Dec 2026 (12:15): crashes were impossible on 2b4a06c (owner), fixed, not yet flown.**
  Cause: a strike crashed only on ground "known exactly" (a piece 2 m fine or the finest), and on
  the iPad the map under a fast playne is rarely that fine in time, so every hit was a bump.
  Now (ground.ts strikeCrashes): with crashes on, hitting the ground when not landing crashes, at
  the same height the "above ground" figure shows. The bump is left only for the first 8 s after
  the playne is put somewhere new (a runway start, a respawn, joining a friend in the air) while
  the ground there isn't known yet. Known risk: a coarse map piece sitting above the real ground
  under a very low, fast playne now crashes it (it is what the height figure shows). Test added:
  level flight into a hill crashes, known ground or not.
  Real Google pieces still unchecked: the deployed Test2 opened in the cloud browser but stayed
  on "Getting the airport ready" (software drawing), so no real error values were read.
  Deployed 21 Dec: Test2 and /test/ live at af900e5 (run 50798735650: tests, type check and
  builds passed). Main game still on `.stable-ref`.
- **21 Dec 2026 (midday): the owner's first flights on the ground system, three fixes, not yet
  flown.** Owner on 8049fd3 (iPad): two starts fine; free look up low: no landing (fixed). But
  (1) landing at Greenville after flying from Asheville, the runway didn't match the "above
  ground" figure and the playne clipped under the map; (2) flying low into rising ground, no
  crash: it clipped through the ground with "0 ft above ground" showing; (3) most of the Google
  map blurry, sharp detail slow to load. Also: item 6 (daytime sky blue) confirmed, moved to Done.
  *Causes (from the code; not seen):* (1)+(2) the first version gave the physics nothing to
  touch while the ground wasn't "known" (a fine piece not loaded yet), so the playne sank through
  the drawn ground and through unmeasured runways (Greenville wasn't measured: its line comes
  from its published height and readings that weren't known were thrown away). (3) the ground
  camera asked for ~1.5 m pieces under the playne at every height (cruise included), a strip up
  to 1.3 km ahead at speed, and its pretend screen grew with the detail target, so it undid the
  frame governor's easing; and a runway whose measuring didn't finish was measured again every
  3 s. All of that loads the finest pieces and crowds the map's loading line.
  *Now:* (a) ground.ts: the ground is always solid at the best height the map has (known or
  not). Touching it is a landing only when landing (lined up low with a runway or wheels down
  with power back, slower than 1.6x approach speed, or a hop within 8 s of lifting off) and the
  ground didn't jump up past the playne; otherwise a strike: a crash with crashes on if the ground
  is known, else a bump up (no crash on a piece that may be metres off, no sinking through it).
  Level flight into a hill is a strike, not a "Safe landing". (b) Runways: until known readings
  come, readings that aren't known yet stand in for them (the runway as drawn), so the "above
  ground" figure and the wheels use the same height. (c) groundIndex.ts follow(): pieces asked
  for by height above the ground (groundTargetErr: 1.5 m under 40 m, height/20 above, 40 m at
  most), the camera at least as high as the playne, ahead only below 300 m (2 s, at most 600 m),
  off above 1,500 m. (d) A runway that couldn't be measured waits a minute before trying again.
  (e) The performance numbers gain a line: "ground known/about, N ft below the wheels; last:
  landing/strike hh:mm ground known/about runway XXX measured off N seen, sink N fpm", for the
  next screenshot. Tests (tests/groundIndex.test.ts, 24): as before plus level flight into a hill
  at 120 and 250 m/s with the coarse pieces above and below the real ground (stops at the
  ground: 0.3 m in with fine pieces, crash; 3.6 m in at most while still coarse, bump), and the
  ground camera loading a fifth as much at 1,000 m up as at 20 m. Not tried on real Google pieces
  or in a browser.
  Deployed 21 Dec: Test2 and /test/ live at 2b4a06c (run 50796361175: tests, type check and
  builds passed). Main game still on `.stable-ref`.
- **21 Dec 2026: one ground system for Google mode in Test2 (src/engine/three/groundIndex.ts,
  src/game/ground.ts), not yet flown on the iPad.** Owner, on 972e888: F-16 low near Tri-Cities,
  free look up: "great landing", the playne held on the ground with the brakes on; then a takeoff
  from another airport started under the map. Wants it solved once and for all.
  *Every place that decided the ground before:* googleWorld3 groundAt (a ray down through
  `tiles.group`, first hit, i.e. whatever pieces were drawn, coarse or fading ones included,
  shared 150 ms); flight.ts groundHeightAt (that reading every 6-60 frames, held when missing,
  over runways the middle of five readings within 40 m of the runway's line); sampleHeights
  (probe cameras, a reading taken once "settled" or still for 1.5 s, coarse or not, used for
  runway heights, the geoid guess and the runway lights); settleGround / seedRunwayOffset /
  checkStartGround (start placement from those readings); the physics, crash, landing, hold and
  height-figure code all took groundHeightAt. They disagreed because each read whatever pieces
  were loaded at that moment: looking up, the fine pieces under the playne left the view and a
  coarse one (tens of metres above the real ground) became "the ground": the physics put the
  playne on it (sink rate ~0, "great landing") and held it there. After a jump to another
  airport the line-up set the height at once from the runway's published height or a coarse
  reading, then waited for three agreeing readings: under the map until then.
  The altimeter's "above ground" figure used the same reading (it only looked right while the
  camera looked ahead).
  *Now:* (1) groundIndex.ts TileGround indexes every map piece that has loaded (load-model /
  dispose-model events), drawn or not, with its 3D Tiles geometric error; a reading is a ray
  against the finest piece covering the spot (pieces sorted finest first). It is KNOWN when that
  piece's error is at most 2 m (FINE_ERR in ground.ts) or it is the finest the map has (no finer
  pieces, or held 2.5 s under a ground camera with the map settled). Hidden pieces keep their
  shapes in ordinary memory (UnloadTilesPlugin only frees the graphics copy), so camera
  direction and graphics resets don't matter. (2) A ground camera (follow) looks straight down
  at a strip from 150 m behind the playne to 3 s ahead (at most 1 km) and 300 m wide, asking for
  ~1.5 m pieces whatever the detail setting (its pretend screen grows with the detail target).
  (3) game/ground.ts: the wheels only touch known ground (GroundContact: unknown in the air =
  nothing to touch; parked = stays put); known ground that appears above a playne in the air is a
  crash with crashes on, else a lift, never a landing; starts (lineUp: runway starts, respawns,
  "fly from nearest", joining a friend on the ground, the flight's first start) wait for known
  ground under a white fade with "Getting the runway ready…", up to 25 s, then start 4 m above
  the best guess, never under. (4) Runway heights (sampleHeights) count only known readings;
  runways get a `measured` flag; runway lights and the geoid guess use known readings only.
  (5) The height figure says "about" while the ground under the playne isn't known; the
  performance line shows "ground known ±N m" or "about". Cesium (/test/) and the offline maps
  take their readings as known, as before. Proved in tests/groundIndex.test.ts: the real
  3d-tiles-renderer (0.5.5, UnloadTilesPlugin) loading a made-up map (quadtree, coarse pieces
  0.8 of their error above the real ground, 0.5-0.8 s downloads): F-16 15 m up at 300 m/s
  looking straight up, the old reading made 63 false landings, the new none; six runs with the
  camera up, down, ahead and sideways from 70 to 350 m/s and 5 to 60 m up: none, known readings
  within 0.3 m (0.8 in the first); a landing with the camera looking up touches down within
  0.6 m of the real runway; a graphics reset changes no reading; where finer pieces fail to load
  the drawn coarse piece counts once settled; runway starts at TRI, LGA, DEN, SLC and Boulder
  (measured ends, and straight after a jump with nothing measured: placed after 7-9 s) within
  0.6 m above the real runway, never under. Not tried in a browser or on real Google pieces (no
  browser here; Google's real piece errors are unknown, which is why "finest there is" also
  counts). Memory: the index holds no graphics memory; the strip asks for more fine pieces at
  jet speed than the old 220 m square (an estimate: a few dozen pieces).
  Deployed 21 Dec: Test2 and /test/ live at 8049fd3 (run 50714272042: tests, type check and
  builds passed). Main game still on `.stable-ref`.
- **20 Dec 2026 (late night): "the game keeps crashing" (0bb9f1a), not yet tried on the
  iPad.** Owner, on 668a688: the map blacks out, reloads very slowly, and the sky stays dark
  after; also the Chinook started in the air once, on the runway the next time.
  *What the crash is (fairly sure):* iPad Safari taking the graphics chip's memory away from the
  page (a WebGL context loss) and handing it back blank. The game goes on (no page reload), so
  three.js re-sends what it still has: the map pieces one by one (the slow reload), the models,
  its buffers. The sky can't come back: since 1f1f9c5 (16 Dec, phone memory) the sky's big
  lookup tables drop their ordinary-memory copies once sent to the graphics chip, so after a
  reset there was nothing to re-send and the sky stayed dark until the page was reloaded. That
  matches the 20 Dec morning report too ("sky black after Boulder, and on every flight after").
  *Why it happens (less sure, an estimate; no iPad here to measure):* graphics memory at Sharper
  (drawing 1475x953): picture buffers ~90 MB (two half-float colour buffers 22 MB, depth 6,
  3D clouds' buffers ~16, SMAA 11, glow 4, playne shadow 4, sky tables ~25); map pieces on
  screen ~150-250 MB; and map pieces off screen kept on the chip up to 60% of the map memory,
  215 MB at Sharper (UnloadTilesPlugin bytesTarget). Up to ~550 MB. What raised it recently:
  c42a6c9 (19 Dec) Sharper no longer eases its detail or resolution; 6284030 (20 Dec 14:02) the
  iPad no longer stays on the low look (3D clouds, glow and SMAA buffers back for the whole
  visit); 3c897e6 (20 Dec 18:40, this chat) the frame governor no longer eases detail at 25-40
  fps, so more and finer pieces stay on screen; a50182d (19:05) the downward ground camera adds a
  few fine pieces (~5-15 MB). Smaller or no memory: 3c2ec9d and 3c897e6 made the clouds' buffers
  smaller; 668a688 prepares two pieces a frame (no lasting memory).
  *Fixes (0bb9f1a):* (1) engine3 rebuildAfterReset(): on webglcontextrestored, load the sky tables
  again and hand them to the sky, sun and sky light, sky reflections (rebuilt) and 3D clouds
  (memory of earlier frames reset). (2) google.ts gpuKeepBytes(): on iPads and phones, pieces off
  screen keep at most 64 MB on the chip (they stay in ordinary memory, so no new download).
  (3) Sharper / Sharpest keep 1.15x / 1.3x map memory on iPads and phones (was 1.4x / 1.8x).
  (4) Each reset is logged in localStorage (playnes.t2.glLost, last 20, 7 days) with what the
  map held, and the performance numbers show "GL lost Nx this visit, Mx in 24 h (last hh:mm:
  pieces, MB, detail, resolution, look)", so the next screenshot proves or disproves this.
  If resets continue: Normal map detail instead of Sharper is the quickest relief; next steps
  would be easing detail when the chip's memory is high, and the 3D clouds off on iPads.
  *Chinook in the air (not sure):* on a slow iPad the fine map under the playne can still be
  arriving when the flight starts (settleGround gave up after 9 s), and the start sits on the
  coarse map, which can be metres to tens of metres off. Now the start waits up to 20 s in
  Google / ion, and the parked ground recheck (checkStartGround, every 3 s) runs 30 s instead of
  16 s, for every playne (the Chinook uses the same start). Not reproduced here.
  Deployed 20 Dec: Test2 and /test/ live at 972e888 (run 50671613136: tests, type check and
  builds passed). Main game still on `.stable-ref`.
- **20 Dec 2026 (night): performance numbers off the screen, and the first "map emptied"
  reading (2647d54), not yet seen on the iPad.** The owner's screenshot (Test2, F-16 at 773 kt and
  800 ft near Allentown, Sharper, look medium) showed the performance line running off the
  iPad's right edge (the new "map emptied" text). It also caught one emptying: "81->16 tiles,
  257/358 MB, loading 4+96, refuse..." (cut off at the edge). So memory had room and only 4
  pieces were downloading: 96 were waiting to be prepared (parsed and sent to the graphics chip),
  which iPads do one a frame. Flying that fast and low, the pieces passed faster than they were
  prepared. Fixes: the overlay (.perf-stats) wraps long lines inside the screen and "map emptied"
  has its own line; google.ts prepares two a frame on iPads and phones while over 24 wait; and
  jet-speed detail gains a fourth step (2.2x, from about 500 kt to full by about 780 kt;
  speedDetailStep, tested). The earlier cause (every runway measured at once) is still fixed;
  this one is the map not keeping up at the F-16's top speed down low.
  Deployed 20 Dec with tonight's other three (free look landing, ceilings, black sky between
  clouds): Test2 and /test/ live at 668a688 (run 50668227095: tests, type check and builds
  passed). Main game still on `.stable-ref`.
- **20 Dec 2026 (night): black sky between the clouds with Day picked (395fcae), not yet seen
  on the iPad.** Owner's screenshot (F-16 on runway 24 near Philadelphia, Day): the runway and
  the playne sunlit with a midday shadow, but the sky between the 3D clouds black on the left
  and blue on the right, clouds with gold edges and dark patches. So the sun was at midday
  (Day did reach the sky: pickTime uses `timeOfDay`, set from settings on every world load and
  on every change); the sky pixels themselves went wrong. takram's atmosphere pass draws a sky
  pixel behind the clouds as sky x (1 - cover) + cloud light (aerialPerspectiveEffect.frag,
  HAS_OVERLAY): a cover of 1 or more with little light makes clear sky black, and the earlier
  guards only caught numbers that aren't finite or are over 1e20, not a cover over 1 or
  negative light. The clouds' memory of earlier frames then keeps it (why it persists).
  Fix: clouds3.ts tCloud() holds the clouds' outputs (current frame, upscale and smoothing
  results, which feed that memory) to light >= 0 and cover 0..1; sky.ts saneCloudOverlay()
  does the same where the atmosphere pass reads the clouds' picture. Cause inferred from the
  picture and the shaders, not seen (no browser). If it comes back, next suspects: the cloud
  shadow maps (dark patches inside clouds) and the half-float buffers overflowing.
- **20 Dec 2026 (night): a service ceiling for every playne (47bd9bd), Test2 and /test/, not yet
  flown.** Owner: no ceiling, the F-16 flew on up to about 70,000 ft. `ceilingFt` in
  src/data/aircraft.ts, the real types' service ceilings: Cessna 172 14,000 ft, PC-12 30,000,
  Phenom 100 41,000, HondaJet 43,000, Phenom 300 / PC-24 / Latitude / Praetor 600 /
  Challenger 3500 45,000, Falcon 8X / G650ER / G700 / Global 8000 51,000, F-16 50,000, Chinook
  20,000 (its own model, CHINOOK_PERF.ceiling, already stopped at 6,100 m). physics.ts step():
  a positive climb is scaled down over the last 5% of the ceiling (at least 1,500 ft) to zero at
  it; above it (a zoom carried past), it sinks back at 1-15 m/s. Test in tests/physics.test.ts
  (every fixed-wing playne: a full climb from 1,500 ft under stays under the ceiling + 3,000 ft
  and settles at or under it). The hangar's "Flies up to" now shows the ceiling (it showed the
  cruising height, so the F-16 said 40,000).
- **20 Dec 2026 (night): free look put the playne down on the ground (5236365), not yet tried on
  the iPad.** Owner: flying low, looked up with free look; the game said "Butter!" and the
  playne was suddenly on the ground, landed. Not reproduced here (no browser). Cause, from the
  code: the ground (googleWorld3 groundAt, a ray down through the map pieces) only sees the
  pieces on screen, and those follow the camera. Looking up, the fine pieces under the playne
  left the view and coarser ones stayed, whose surface can sit tens of metres off the real
  ground. Near an airport, flight.ts groundHeightAt follows readings within 40 m of the runway
  as known (the middle of five, glided), so the runway rose into the low playne: physics put it
  on the ground with almost no sink rate, a butter landing. Fixes: (1) googleWorld3
  followGround(): a second tiles camera (40 degree view, 768 px) looks straight down from 300 m
  above the ground under the playne, moved in updateScenery every frame, so fine pieces stay
  loaded there whatever the main camera does (a few extra pieces). (2) flight.ts: in the air
  over a runway, a reading more than 6 m above the runway's current target isn't taken
  (readings on the ground, and lower ones, as before). (2) is shared with /test/ (Cesium).
- **20 Dec 2026 (late): the "moon" dimmed (e60addc), not yet seen on the iPad.** The owner chose
  to dim it. The game draws no moon in Test2 (the atmosphere pass has moon on, but its
  direction is never set, so nothing is drawn), so the bright disc seen on the first night flight
  is the sun at Sunset (3 degrees up; that flight was at Sunset, since "Now" was daytime in the
  US). The atmosphere pass drew it at full solar radiance (about 46,000 times a sunlit white
  wall), so it blew out to white with a glow. sky.ts dimmableSunDisc() patches that one term of
  takram's shader (uniform playneSunDiscMax; the disc is scaled as a whole, so it stays orange);
  engine3 render() sets the limit: none with the sun 6 degrees up or more, eased (in log steps)
  to 1.5x a sunlit white wall by 3.6 degrees, below the glow's threshold. Only the disc: the
  sunlight on the map and the playne is unchanged. If the patch's text isn't found (a library
  update), it warns and the disc stays as it was. If the owner wants it dimmer or brighter, the
  1.5 in engine3 is the knob. Not tried in a browser (none here). Deployed 20 Dec: Test2 and
  /test/ live at 92e523d (run 50665903819: tests, type check and builds passed).
- **20 Dec 2026 (evening): the owner's flights on 2f35f5c and five new asks, done in Duet
  (29f53d8), not yet tried on the iPad.**
  *Owner's results:* first night flight good: wingtip red and green right (checked on a few
  playnes, not all), runway lights good, the moon's light on the map good. The moon itself
  looks bright to look at: left as it is, an open item for the owner to decide (not changed).
  Speed test on 2f35f5c (iPad, Sharper, drawing 1475x953): LGA runway 40 fps fixed / 41
  automatic, 52 with no 3D clouds, 46 at fewer pixels (x0.8); over New York 36 / 37; FULL 34
  fixed (5 hitches), 30 automatic (33 hitches), 36 at less detail everywhere; processor
  5-6 ms throughout, so the graphics chip is the limit. Tile counts barely matter (FULL 282
  pieces 29 ms a frame, 177 pieces 28 ms); the 3D clouds cost about 6 ms.
  1. *Voice kept talking after leaving a screen* (hangar description). Screens.show() calls
     host.leftScreen() -> Audio.leftScreen(): stops the voice unless a line was asked for in
     the same moment (Audio.say marks a flag cleared on the next microtask), because many
     screens say their line just before they appear (hangar, school, charters, welcome).
     Closing a playne's card (Close, OK, tap outside, Escape) stops its description too.
  2. *Frame rate* (owner: "still isn't great"). On touch devices: the Google map's frame
     governor counts a frame as slow over 40 ms (it was 24: 40 fps counted as struggling, so
     it eased detail all the time, and every ease swaps map pieces: 33 hitches in "FULL:
     automatic" against 5 at fixed detail) and never goes sharper than the setting by itself
     (min 1); jet-speed detail moves in three steps (1, 1.3, 1.6, speedDetailStep in
     governor.ts, tested) instead of on every 5% of speed; the 3D clouds draw at 0.75 of the
     screen's points (CLOUD_POINT_SCALE in engine3; they're soft and rebuilt over frames);
     the light SMAA preset; sky reflections rebuilt every 20 s or 8 km on the medium look (was
     10 s or 3 km; each rebuild is a burst of work). The map's own detail and resolution are
     unchanged. Expect a few fps and far fewer hitches, not 60 fps: most of the frame is the
     haze, glow and edge passes over the whole screen at Sharper's pixel count.
  3. *Google tiles all going black and slowly reloading, mid-flight.* Not seen here (no
     browser). Most likely cause found in the code: every 3 s Free Flight measured all the
     unmeasured runways within 60 km at once (refreshNearbyRunways), each end with a small
     camera that loads the finest map pieces (up to 2,048 px of detail), 24 at a time. Near
     New York that's a dozen airports: the map memory, already full at Sharper (358 of 358 MB
     in the speed test), and the one-piece-a-frame loading line filled with those, so the view
     lost pieces and refilled slowly. Now the nearest airport only, one at a time, and at most
     2 cameras at once while flying (24 still at flight start, behind the loading screen). Also:
     the map's brightness ignores a bad number (it would have painted every piece black), and
     the performance numbers gain "map emptied Nx (last: ...)" (pieces on screen dropping
     under a fifth without a camera jump: memory, loading, refused pieces, measuring cameras,
     detail) and "GL lost Nx" (iPad Safari taking the graphics memory away). If it happens
     again, a screenshot with performance numbers on says which it was.
  4. *Time of day* moved from grown-up settings to the Free Flight screen (Test2 only): Day,
     Sunset and Now buttons beside "Start outside your playne". Still the one saved setting
     (settings.timeOfDay), so charters and lessons fly in the light picked there; it applies
     at once, the menus' map too.
  5. *Hangar paging.* With a playne's card open: round arrows beside the card (wrapping
     round, the hangar's order), a sideways swipe on the card (not on the spinning 3D playne),
     or the arrow keys. Each page says that playne's description.
  Not tried in a browser (none here, no packages installed: the deploy's tests, type check and
  build are the checks). Deployed 20 Dec: Test2 and /test/ live at 3c897e6 (run 50664624782:
  tests, type check and builds passed). Main game still on `.stable-ref`.
- **20 Dec 2026 (afternoon): the owner's four Test2 reports (iPad, version 6284030), fixed in
  Duet (3c2ec9d), not yet tried on the iPad.**
  1. *Always "At Boulder"* (home screen title, the menus' map, Free Flight's "Near you").
     `progress.currentAirport` only changed on a charter or a Free Flight landing the game
     recognised, so after one landing near Boulder it stayed there through flights elsewhere.
     Now startMission() makes a Free Flight's airport where you are (not a resumed flight, not
     the speed test), and endFlight() sets the airport nearest the playne when you leave a
     Free Flight (noteWhereYouAre, nearestAirport() in src/data/airports.ts, tested in
     tests/nearestAirport.test.ts). Why the landings elsewhere didn't count is not known (no
     browser here); this covers it either way.
  2. *Menu background.* New setting `menuStill` (grown-up settings: "Still picture behind the
     menus", on when unset): the menus' map holds one fixed view of the airport
     (MENU_STILL_BEARING = 215 degrees in main.ts) instead of circling. Off brings the circle
     back. The 3D map still draws behind the menus; it just doesn't move.
  3. *Darker daytime sky.* Likely cause (inference, not seen): the iPad had been on the low
     look for part of the day (the slow-frames watch stepped down during this morning's bad
     speed test and remembered it; 6284030 undid that), and the low look has no 3D clouds.
     Back on the full look, the 3D clouds' own haze (takram CloudsEffect `haze`, on by default)
     laid a grey over the lower sky and the map: it absorbs about a third of the light it
     covers (absorption 0.5 against scattering 0.9) and is thickest at the ground. Now
     `fx.haze = false` in clouds3.ts; the atmosphere pass already draws the real haze. The
     black-sky guards (4ac933c) were checked and don't dim anything: they only zero numbers
     that aren't finite or are over 1e20. If the sky is still dark, next suspects: the thin
     high veil (cloud layer 2 at 7,500 m) and the cap pass (uMax).
  4. *Sharper frame rate at LGA.* The owner's speed test at Sharper (drawing 1475x860, 1.25
     pixels per point): 40 fps on the runway, 34 over New York, and only 37 with 25% fewer
     tiles, with 5 ms of processor time per frame. So the graphics chip is the limit, and the
     map tiles are the smaller share: most of each frame goes to the full-screen work (3D
     clouds, haze, glow, edge smoothing), and Sharper gives every one of those 56% more pixels.
     The playne's shadow is one small 1,024 map of the playne alone, a small cost. Fix: the 3D
     clouds draw at one pixel per screen point at most (engine3 resize() sets the clouds'
     resolutionScale to 1/pixel ratio when it's over 1), so the extra pixels go to the map
     only; the map's resolution and detail are unchanged. Speed test v7 adds two runway rows,
     "no 3D clouds" and "fewer pixels (x0.8)", to show where the frames go.
  Not tried in a browser (none in this container, and no packages installed: the deploy
  workflow's tests, type check and build are the checks). Deployed 20 Dec: Test2 and /test/
  live at 2f35f5c (run 50637189623: tests, type check and build passed). Main game still on
  `.stable-ref`.
- **20 Dec 2026 (later): round shadow and no clouds on Test2 (this chat).** Owner: a round
  dark shadow under the F-16 at the start of Free Flight, and no clouds. Cause: the low look.
  The slow-frames watch (TierWatch) counted the slow frames while the map loaded at the start,
  stepped down to low and remembered it for good (localStorage `playnes.t2.tierCap`); low drew
  a round blob for the shadow and has no 3D clouds; and the painted clouds that low uses never
  showed in Test2 at all (they wrote no depth, so the haze pass painted the sky over them).
  Fixes: every look now draws the playne's real shadow from the sun's shadow map (low: a 512
  map, and no shadow of the playne on itself); the blob is gone. A step down is no longer
  remembered between visits (the old key is cleared on start), the watch ignores 20 s after a
  jump of the camera or the return from the menus, and needs 12 s of slow frames (was 8 s).
  The painted clouds write depth, cut out at 0.3 with a short soft edge. Checked here on the
  cartoon map at TRI at low and medium (pictures), tests pass. Waits for the owner's iPad and
  phone.
- **20 Dec 2026: the owner's three Test2 reports (iPad, LaGuardia and Boulder, Sharper
  detail), fixed in Duet, not yet tried on the iPad.** What the owner saw: clouds good, no
  more pulsing (keep that); blotchy "camouflage" shadows all over the F-16 on the ground at
  LGA until just after takeoff; the speed test (pause, menu, speed test) started the F-16 high
  in the air and showed a terrible frame rate; after flying at Boulder the sky was fully
  black, and stayed black on every flight after (LGA too). Night flight not tried yet.
  1. *Blotchy self-shadow* (4ac933c). Cause: the close pass (playne, shadow catcher, sun
     light) was drawn at Earth-centred coordinates, and the shadow test runs on the graphics
     chip in single precision (about half a metre at 6,400 km), so the playne's shadow on
     itself broke up. Only near the ground because PlayneShadow fades out by 120 m. Fix:
     engine3 render() moves nearScene by minus the camera position and puts nearCam at the
     origin. Anything added to nearScene must keep using local matrices (no code reads a
     near object's matrixWorld as Earth-centred today).
  2. *Speed test* (4477525). googleWorld3 benchmark() took the "automatic" phases' sse 0 as
     a detail target of 0 (finest pieces everywhere): now 0 means the game's own detail, as
     in the Cesium world. speedTest.ts now parses Test2's perf line ("Google N tiles, X/Y MB").
     Start height: not reproduced (no browser here). Free Flight line-up in Google / ion now
     re-reads the ground around the playne every 3 s for the first 16 s parked
     (checkStartGround, seedRunwayOffset(p, onlyIfAgreed)) and moves it onto readings when 3
     agree; agreeing start readings may be up to 150 m from the runway line (was 40), and
     groundHeightAt's 40 m spike window is measured from the settled offset.
  3. *Black sky* (4ac933c). Most likely a bad number (NaN) stuck in the 3D clouds' memory of
     earlier frames: the 19 Dec "no rebuild on same-size resize" change stopped the
     accidental clears, and the clouds' shadow maps have a memory that was never cleared at
     all. Now the guards test the number's bits (floatBitsToUint; iPads' Metal may drop an
     `abs(v) < 1e20` test under fast math), the shadow-map passes are guarded too, the cap
     pass uses the bit test, and VolumetricClouds.resetHistory() clears both memories when
     the camera jumps over 5 km or the flying map comes back from behind the menus. If the
     sky still goes black, next suspects: the aerial pass itself at high ground (Boulder is
     1,650 m, inside the cloud layer at 1,500-2,400 m), and the exposure.
  Deployed 20 Dec: Test2 and /test/ live at 18e4665 (run 50632589137: tests, type check and
  build passed). Main game still on `.stable-ref`. Not tried in a browser here (none in the
  container); all three wait for the owner's iPad.
- **19 Dec 2026: playne lights for night, Test2 only (bb4c229), not yet seen on the iPad.**
  The models already had the light spheres (navRed / navGreen at the wingtips, the `strobe`
  and `beacon` nodes), but at a few centimetres they vanish beyond a few metres.
  src/engine/three/playneLights.ts finds them when a model loads (by material and node name;
  nav lights only the outermost pair, so the F-16's red and green cockpit buttons are skipped)
  and adds a glowing dot as a child of each node: red left wingtip, green right, white
  wingtip strobes, red beacon on top and under the belly (the F-16 has its fin-top strobe,
  the Chinook its side lights and beacon). The strobe and beacon blink with PlaneView's
  existing flashing; friends' playnes get them too. One shared material in engine3
  (`playneLights`): on when `nightLights()` > 0.02 (sun under 6 degrees), gain
  4.5 x night / exposure so they stay coloured as the exposure climbs in the dark. The dots
  are pulled 0.25 m toward the camera so their own sphere doesn't hide them. Tests in
  tests/playneLights.test.ts (every model: one red, one green at the tips, a beacon or
  strobe). Not tried in a browser (none in that container). *Owner to check:* Sunset and
  night, chase and cockpit view: colours, size, and whether the blinking looks right.
  Deployed 19 Dec: Test2 and /test/ live at 28b0b98 (run 50433938050); /test/ gains nothing
  new (the change is in Test2's engine only). Main game still on `.stable-ref`.
- **19 Dec 2026: the owner's five Test2 bugs (18 Dec report), fixed in Duet, not yet tried
  on the iPad.** Each is its own commit on this branch. Unit tests (149) and the Test2 build
  pass; nothing was tried in a browser (no Google key or browser in that container), so all five
  wait for the owner's iPad. Deployed at 285a8d0 (19 Dec), and in 28b0b98 since; the main
  game stays on `.stable-ref`.
  1. *Free Flight starting high* (8055ac8). settleGround() now calls seedRunwayOffset(): nine
     readings along and beside the centreline around the playne (precise ground reads), the
     middle offset from the runway line only if 3 agree within 1.5 m (agreedOffset in
     src/game/groundOffset.ts, tested), else the measured runway line, with the middle-of-five
     smoothing primed so one odd reading can't move it. learnGeoid uses that seeded height.
     groundHeightAt's runway lookup moved to runwayUnder(). The 40 m window is unchanged.
  2. *Map detail slider* (c42a6c9). DetailGovernor.setMax(): at Sharper the governor may ease
     at most 1.6x (so no resolution cut), at Sharpest 1.25x (governorMaxFor), in Google and
     cartoon/photo maps. engine3 setResolutionScale used to drop changes asked for within 4 s
     of the last one (resolution could stay low indefinitely); it now keeps them and applies
     them when the 4 s are up. Owner to check: "resolution" in the performance numbers at
     Sharper / Sharpest, and whether frames stay acceptable there.
  3. *Clouds pulsing* (16562b2), two likely causes, unconfirmed: engine3 resize() rebuilt every
     buffer (wiping the clouds' frame history) on any page resize event even when the size was
     the same: now skipped then. The clouds' shadow maps (which also light the clouds) followed
     cam.far, which changes with height every frame: fixed reach `fx.shadow.maxFar = 60_000`
     (cam.far is never below 60 km). If it still pulses, next suspects: the governor's
     resolution changes (each still resets the history) and cam.near/far moving every frame.
  4. *Cloud shadows on the playne* (481d4cc). Off: CLOUD_SHADOWS = false in clouds3.ts (the
     shadow and shadow-length buffers aren't handed to the aerial pass) and lightShafts off.
  5. *Playne's shadow wandering* (5600ff3).
     PlayneShadow worked out where the shadow lands from a fresh raw ground reading each frame:
     with a low sun each half-metre hop moved the spot, the catcher and the shadow camera's far
     plane. Now from the steadied ground at the shadow; target changes under 0.3 m ignored;
     glide 3/s (was 5).
  - *Not done here:* deploying, and any test on a real device.

- **17 Dec 2026, in short.** Map-edge turnaround lets go sooner; recorded voices no longer
  fall back to the device voice (Test2 and before the first tap). Test2 Phase 2: look tiers,
  shadows, sky reflections, 3D clouds, cruise cloud deck, water, time of day, runway lights,
  Google mode and place names (details in "Test2 Phase 2 (17 Dec 2026)").
- **16 Dec 2026, in short.**
  - Google-map fix: the photo-trees change had broken createWorld's if/else chain, so Google
    worlds were overwritten by a cartoon one (globe on the home screen, broken flights, no
    speed-test button). Fixed (1136db5) and promoted to the main game at the owner's request.
  - iPhone speed tests: Test2 60 fps in all 7 phases with 0 hitches; the Cesium game 25-31 fps.
    The owner said "Proceed with Phase 1!".
  - Test2 Phase 1: the real game on the three.js engine (engine layer with Cesium and three
    adapters, cartoon and photo maps, all 15 playnes, every camera, every smoke test passing on
    Test2, `world.debug` for the test tools).
  - Phone memory: the photo map reloaded the page on the owner's iPhone (Safari killing it for
    memory). Test2 now holds ~150-200 MB of graphics memory over LaGuardia, down from ~400
    (Cesium copy ~245), with a picture budget on touch devices.
  - Joystick: steadier (measures from where the finger lands, shorter throw, dead zone, away
    from the screen edge where Safari's swipe-back cancelled left turns). Shared with /test/.
  - Details of all of these: "Done" at the end of the checklist below.
- **Versions.** Main game (`.../Playnes/`) = `.stable-ref` = `1136db5` (promoted 16 Dec 2026 at
  the owner's request: cartoon map behind the menus, the free photo map test (Tri-Cities, New
  York) with lifelike buildings, roof photos and laser-scan trees, the second interior review).
  The main game before it was `de19afe` (promoted 15 Dec: whole-USA Google mode, avatars, doors
  and cabins, multiplayer, Google voices; reachable in the branch's history). Branch
  `good-2026-12-12` = b6af96b. Branch `v1` = `d16eec6` ("initial working
  copy"). Branch `good-2026-11-27` = `cacf95c`, the last Southeast-only version. Test copy
  (`.../Playnes/test/`) = the tip of `claude/awesome-pasteur-jvhruw`, where all work goes.
- **Deploying.** The GitHub MCP tools are retired. Push the branch, then start the workflow:
  `gh api -X POST repos/wordnerd235/Playnes/actions/workflows/deploy.yml/dispatches -f ref=claude/awesome-pasteur-jvhruw`;
  check it with `gh api "repos/wordnerd235/Playnes/actions/workflows/deploy.yml/runs?per_page=1" --jq '.workflow_runs[0]|.status+" "+.conclusion'`.
  Creating refs through the API is refused; a branch the owner asks for can be made with
  `git push origin <sha>:refs/heads/<name>`. Tag pushes are refused.
- **Google mode in the cloud.** The "playnes" cloud environment adds the Google key to
  requests; tools/diag-google.cjs, diag-google-view.cjs and the scratch scripts point the
  browser at the proxy, send the game's site as referrer and strip the placeholder key. Test a
  *built* copy (`npx vite build --outDir <dir>` + `python3 -m http.server`): the Vite dev server
  reloads the page on every edit and kills long tests. Headless drawing is software (1-3 fps):
  never judge smoothness there; the owner's iPad speed test is the measuring tool.
- **The owner.** Plays on an 11" iPad (drawing 1180x688), mostly in Google mode; wants realism
  (said no to a lighter "satellite" map for now), smooth frames, sharp ground near the playne,
  no flicker. Likes plain-language reports with pictures and a checklist at the end. Repo is
  public: never commit keys; callsign PLAYNE123; no personal details.
- **iPad Google-mode performance, as built (src/world/world.ts, governor.ts, device.ts).**
  Frame rate follows tiles on screen (~60 fps up to ~175-210 on the owner's iPad). Tablet
  budget: detail 14, 256 MB tiles (+64), maxTiles 175 (phone 135). Layers, all multiplying:
  height rules (camera height above the nearest airport: far relief +40 at the ground fading
  by 1,500 m, distance-easing density 6e-4 -> 2e-4 by 800 m, whole-view x1 -> x1.6 from 500 to
  2,500 m); TileLimiter (starts at 1.6 on mobile, far relief first up to 160, then the whole
  view up to 2x; steps grow with the excess, every 2 s when 1.5x over; sharpens after 10 s, or
  6 s in bigger steps with lots of room; paused while the speed test forces fixed detail);
  frame governor (counts frames over 32 ms on mobile, 24 on computers); skipLevelOfDetail off
  (flicker); progressive-resolution pass off; neighbour pre-loading off above 95% tile memory;
  ground-height reads every 45 frames while parked. Speed test (grown-up settings, Google
  mode, src/game/speedTest.ts) v6: LGA runway then a loop over Queens/Midtown. Owner's last
  test (version 60557a0): automatic 59-60 fps everywhere; but real flights out of LGA / JFK and
  even the home screen at LGA were still choppy before the height rules (b6af96b), which the
  owner has not tried yet.
- **Cloudflare (set up 12 Dec 2026, for the multiplayer relay).** The owner made an API token
  from the "Edit Cloudflare Workers" template (their account; all zones; no IP filter). It is
  saved as a network secret on the "playnes" cloud environment for api.cloudflare.com: the
  proxy adds it, no variable holds it, so run wrangler with
  `CLOUDFLARE_API_TOKEN=proxy-injected`. Checked: it lists 1 account and can read Workers
  scripts (none yet). The account's workers.dev subdomain is `playnes-relay` (set by the API
  at the owner's request on 12 Dec, replacing an automatic `wordnerd235-ac9` one), so a Worker
  named `x` is served at `x.playnes-relay.workers.dev`. developers.cloudflare.com is on the environment's allowed hosts.
  Cloudflare's agent setup (developers.cloudflare.com/agent-setup/prompt.md) installed the
  `cloudflare@cloudflare` Claude Code plugin (skills + mcp.cloudflare.com) in the container's
  ~/.claude only: it is gone when the container is rebuilt (reinstall with
  `claude plugin marketplace add cloudflare/skills && claude plugin install cloudflare@cloudflare`),
  and its MCP server needs a browser sign-in, so it does not work in the cloud (the token above
  is what we use). The optional `cf` CLI was skipped.
- **Open items (owner-facing checklist; consolidated 21 Dec 2026).** Only open items live
  here; finished ones move to "Done" with their details. The owner gets this list (plain
  words, "You:" for the owner's own checks) at the end of every report, copied from here as it
  stands, same headings and wording (not rewritten from memory: the owner noticed when it
  drifted after a chat summary, 22 Dec 2026). Details for each are in
  the dated entries above.
  *Test3 on the iPad (new models):*
  - [ ] You: the new stunt biplane (Free Flight, pick it in the hangar): take off, pull a loop, roll it, then Stunts > "Show me" for the spin and the others. Does it feel right, and is it easy enough?
  - [ ] You: the biplane on the iPad right after opening the game (smoke on, snap rolls), and the F-16 out of Beckley at Sharpest. Smooth? If not, one photo of the numbers panel: it now names each hitch's cause.
  - [ ] You: sit on the runway for half a minute, and watch the clouds in flight. Both steady?
  - [ ] You: on the iPad: is the blue bar at the bottom gone, and does the little playne on the progress bar stay whole up to the airport?
  - [ ] You: the HondaJet's engine mount with the flaps down, and its galley.
  - [ ] You: the map and the little map round Beckley, or anywhere outside the Southeast: sharp now?
  - [ ] You: pause the game, use another app for a few minutes, come back. Does it always return properly?
  - [ ] You: the black squares on the ground: if you see them again, walk a few steps and turn. Do they stay on the same spot of ground, or move with you?
  - [ ] You: the biplane's smoke in a few colors (Stunts > Smoke), and an airshow over the airport: fun? Long enough, too strict, too easy?
  - [ ] You: the biplane up close: walk round it, climb in and out in third person, look round the cockpit. Anything wrong, or through anything?
  - [ ] You: land a jet in Free Flight with the wheels up (Crashes on): a crash, and the card says why? Then the same with "automatic landing gear" on in Settings: do the wheels come down by themselves?
  - [ ] You: the long flight from Tri-Cities to the Biltmore House on the iPhone again: does it get there? If it stops, does the game come back by itself, with your flight saved?
  - [ ] You: the cockpit screens, dials, clocks and compasses now show your real flight, in all 17: look round a few cockpits (LB / RB or pinch to zoom in). Anything wrong, hard to read, or
        slower than before?
  - [ ] You: the Blackbird with the stick held back at full power: does it keep climbing, and lower its nose when you let go? Does the landing card come every time?
  - [ ] You: the clouds: has the hopping stopped (same spot as in your film)?
  - [ ] You: the Osprey's power lever: does it stay where you put it while the rotors tilt? And do the speed and height boxes at the top hold still?
  - [ ] You, on the iPhone: use the map while flying (also the Blackbird), then steer: does the yoke always work? If it ever goes dead again: which playne, and what did you
        tap last?
  - [ ] You, on the iPhone: the hangar's 3D views (big enough now?), the Blackbird from behind and its landing gear, the Osprey's nose, walking up its ramp, and the
        engine sound when you start outside.
  - [ ] You: the 1 m test area again (buildings, trees off the roads, detail further ahead and stutters fixed since you tried it): Grown-up settings >
        map "Real photos (test)", then Free Flight from Mobile Regional (MOB). Sharp and lifelike enough? Smooth in the Bombardier?
  - [ ] You: two or three charters in Google mode, one far from home: do the landings feel right, are the trips on offer interesting, and is the low
        pass by a landmark sharp and long enough?
  - [ ] You: Flight School's new lessons, 6 (Up and down) and 7 (Go around): clear and fun?
  - [ ] You: the clouds under you while cruising on a charter: do they look like clouds now?
  - [ ] You: on the iPhone: Flight School, the charter cards and the co-pilot's words while flying: all in view, nothing on top of anything?
  - [ ] You: doors, in the Phenom 100, the PC-12, the Cessna and a big jet: open and close them from inside and from outside. Does your pilot always
        stay clear, and do the rails fold without touching anything? (Two things in reach: two buttons; B on the controller is the second one.)
  - [ ] You: the new cockpits, all 15 (each now laid out like the real aircraft), by day and after dark: which look wrong, and can you read the
        screens and switches?
  - [ ] You: up and down a jet's steps in third person: do the arms and hands look natural on the rails now?
  - [ ] You: walk the aisles, narrow (Phenom 100, HondaJet, PC-12) and wide: no holding on any more, a sidestep where it is tight. Natural?
  - [ ] You: from the captain's seat of the Global 8000, Falcon 8X and a Gulfstream, look back at the door and round the windows: nothing through anything?
  - [ ] You: the wheels' place under the wings, and the engine mounts, on a few jets: right now?
  - [ ] You: the iPhone over Tri-Cities, photo map: sharper, and do the hangars look like hangars?
  - [ ] You: first person, sitting: look round as far as it goes. No bit of your own head or hair any more?
  - [ ] You: a walk round the models: wheels, their legs and doors (all; PC-12 first), tails (PC-12, Falcon 8X, Praetor, Latitude), HondaJet engine
        mounts, stairs folded (no bar through the floor), the F-16's canopy edge and wheel doors, the Chinook's side sensors and ceiling panel.
  - [ ] You: climb into and out of the Cessna in third person (new way in, foot on the step): natural?
  - [ ] You: the PC-12's sound and its propeller from the cockpit; the Chinook's ramp, open, shut and moving.
  - [ ] You: the pink path: does it show every time you pick an airport on the small map, go away behind you, and
        get drawn again when you fly off it? (The last two fixed 27 Dec.)
  - [ ] You: the new flight physics: a big jet's takeoff and landing (longer), Denver or Aspen, the F-16's afterburner and hard
        turns, gliding the Cessna at 68 knots. Realistic, and still fun?
  - [ ] You: the new flying options: "Weight in the controls" and "Chinook: rotor air" (Grown-up settings), and Cold / Hot air
        (Free Flight setup). Do they feel right, and should any be stronger or weaker?
  - [ ] You: first person: look down in the cockpit, in the cabin and outside: is your own body right?
  - [ ] You: getting in and out: a jet's steps, the F-16's ladder, the Cessna's door (also the back
        seats), the Chinook's ramp, sitting down and getting up, and jumping (standing and running).
  - [ ] You: the third-person view inside the playnes: your whole pilot in view walking, sitting down
        and on the steps, and walking feels natural with it.
  - [ ] You: the PC-12's new front door and steps; with a friend, the Cessna's right-hand door, and
        seeing each other climb, sit, walk and jump.
  - [ ] You: your pilot's head and feet in the Phenoms, HondaJet and PC-12 (try the tallest pilot):
        walking, the steps, and getting into the pilot's seat.
  - [ ] You: Test3 on the laptop (Edge), low over Kingsport on Google's map again: do the pieces midway ahead blend in quietly now? (Far mountains: steady, owner 28 Dec.)
  - [ ] You: the same on the iPad: Google's map loads at least as fast as before, and flies as smoothly?
  - [ ] You: Test3 on the laptop WITHOUT forcing the fast graphics chip, Sharpest (version 04c0b5a or later): smoother? It will look a little softer than with the fast one. Either way, a photo of the performance numbers after a minute's flying.
  - [ ] You: Test3 (version 04c0b5a or later), F-16 on Sharpest past the mountain by Johnson City again: is the sky clear?
  - [ ] You: Test3 (version 92de288 or later), the Global 8000's entrance from inside: is the grey bar steady and the brown bar gone?
  - [ ] You: Test3, any device: does the playne hold still in flight now (no flicker), and small surfaces while you walk up and in? If very thin edges (wing edges, window frames) still shimmer, is it enough to bother you?
  - [ ] You: Test3 on the iPhone, Google's map near Johnson City: far mountains steady, and no bits of ground in the sky? Then map detail one step below Sharpest: does the stutter ease?
  - [ ] You: Test3 on the iPad, on Wi-Fi: Grown-up settings > "Save for offline play" (about 90 MB). When it says "All set!", close the game, turn on airplane mode with
        Wi-Fi off, open it again: does it start, fly over the cartoon map, and talk?
  *Test2 on the iPad (Google mode unless said):*
  - [ ] You: Grown-up settings > Progress: "Save to a file" (Save to Files), then "Load a save
        file" in the other one (Safari and the Home Screen app keep separate progress): Wings,
        playnes, your pilot and your settings come across (make a new save file first).
  *Other checks:*
  - [ ] You: Cloudflare: set a budget alert at $1 (Manage Account > Billing > Billable Usage > Create budget alert).
  - [ ] You: Fly with friends on two iPads, and across different networks (home Wi-Fi + phone on
        mobile data).
  - [ ] You: photo map test (Tri-Cities, New York): decide whether to grow it.
  *Decisions:*
  - [ ] You: photo map: after trying Mobile, decide how sharp it should be near airports: 2 m, 1 m or 0.5 m photos (about $0.43, $0.55 or $0.62 a month,
        and about 1 to 2 days of building).
  - [ ] You: how to share the game with the Google map (plan: docs/PLAN-sharing-and-google-costs.md),
        then set Google's daily quota and budget alerts.
  - [ ] You: a version to sell: which map it uses, made-up playne names or not, and where it is sold
        (see the private document "Can Playnes be sold?").
  - [ ] You: ask Google about using its map in a flight game, and book a short talk with a games or
        trademark lawyer.
  *To build:*
  - [ ] Test2 Phase 2 remainder: home screen and hangar on the three.js engine, lighter haze over
        the photo map, screenshot set, speed test on the iPad.
  - [ ] Invite codes, daily flight counter, "resting" message (after the sharing decision).
  - [ ] Photo map for all 48 states, with terrain and offline downloads by region (later, on your laptop); then retire the cartoon map as a place to fly.
  - [ ] Pilots inside the playnes, what is left: short touches, mostly the tallest pilot in the tightest
        cabins (usually 5 to 10 cm, at worst 19 cm for a moment).
  - [ ] Housekeeping: split src/game/flight.ts (at the end of Stage 1).
  - [ ] Reword the game for a general audience (after your go-ahead).
  - [ ] Credits and licences page, privacy policy and terms.
  - [ ] Before a public release: a filter, report and block for players' names, and a move off GitHub Pages.
- **Done (moved off the checklist; details kept for reference, oldest first).**
  - Runway lights at sunset, smaller playne files, far-away playnes, library safety update, one command for
        the browser checks (23 Dec 2026); town names on the cartoon and photo maps (were already in Test2 and
        Test3, seen working 23 Dec 2026).
  - Better playnes in Test3, inside and out: all 15 (22 Dec 2026).
  - Walking, doors and steps checked in every cabin; new climbing and jumping (Test3, 22 Dec 2026).
  - "Stand up" also in the Chinook (from 45 m up; the autopilot holds a hover) and while a
        friend flies your playne (no autopilot; they keep flying and keep your instruments; if
        they hand back while you're up, the autopilot flies until you sit). The Get out / Stand
        up button now sits beside the look-around bubble on the left (14 Dec 2026).
  - Recorded voice lines for all 424 airports (13 Dec 2026: ~6,260 new files, a folder
        per airport under public/audio/voice/, `voiceLines()` in src/data/lines.ts gives each
        line's airport; offline download takes only airports on the offline map; "St." is read
        "Saint"). Nobody has listened to most of them: report odd pronunciations, and fix them
        in `speakable()` (the audio id comes from the text, so a pronunciation fix needs the
        file deleted and regenerated).
  - Playne interiors review (owner's list of 14 Dec 2026; done 14 Dec 2026):
        - Cabin heights now match the published ones: a lowered headliner (spec
          `cabin.headroom`, metres over the aisle; jet-kit draws a flat panel with light coves,
          and the walk ceiling follows) in the Latitude 1.83, Falcon 8X 1.88 and PC-12 1.47;
          deeper dropped aisles in the HondaJet (aisleDrop 0.14 -> 1.46), Challenger 3500
          (0.085 -> 1.86) and PC-24 (0.035 -> 1.55). The rest were already within ~5 cm.
        - Seats sit as far out as the hull allows (cushion under the side shelf, a narrower
          0.30 m base clearing the wall at the floor). The Phenom 100's seats nearly met in
          the middle (inner edges 3 cm off the centreline); now 19 cm, with 0.44 m seats in the
          Phenom 100 and HondaJet. All jets' aisles got wider.
        - Narrow aisles (floor area under 0.4 m wide: Phenom 100, HondaJet, PC-12, PC-24): the
          avatar turns side-on and shuffles (walker `crab`), as people do in those cabins.
        - Stooping: on the airstairs the door frame is the ceiling (walker floorAt), stooping
          is quick when the ceiling drops and slow when it rises, and you start already
          stooped when placed in a low spot. Getting up from a seat (the cockpit too) stoops
          as you rise, so the camera no longer pokes through the roof and drifts back.
        - Latitude layout: the standard nine (club of four, two seats behind, a two-place
          divan, belted lav). Others checked against typical layouts and kept: Phenom 100 and
          HondaJet club four; PC-12 club + two; PC-24 "6+2"; Praetor 600 and Challenger 3500
          double club; Falcon 8X, G650ER/G700, Global 8000 multi-zone with divans.
        - The magenta stripe on the centre display (all kit cockpits and the Phenom 300) is
          gone.
        - Avatar size: kept realistic (medium 1.72 m); the cabins were the thing that was off.
        - Follow-up (owner, 14 Dec): the stoop only lowered the head ~2/3 as far as asked
          (a forward lean by angle drops the head by L(1-cos)); pose.ts now solves the lean
          from LEAN_DROP, measured on the built model, knees sink up to 0.38 m, and the
          ceiling height uses the worn hat (headTop: the beanie is 1.92 m). Seat backs are
          fitted per row so the headrest's outer corner keeps 2.5 cm from the curved lining
          (jet-kit fitBack; roomy cabins first move seats inboard, keeping a 0.6 m aisle):
          Phenom 100 backLen 0.56, HondaJet 0.46, PC-24 0.52, PC-12 aft row 0.51,
          Challenger 3500 0.61; Global 8000 moved inboard. `KIT_CABIN=1 FAST=1` prints them.
  - Second review of every playne interior (owner, 16 Dec 2026; done the same day). Every
        cabin and cockpit was pictured from inside (tools/preview-model.cjs with eye=...):
        - Falcon 8X: the white through the floor was the top of the wing (its thick, high root
          crossed the cabin). jet-kit now puts stations where the wing meets the hull and
          pushes every point of the wing inside the hull down under the aisle; the outside is
          unchanged. Same rule for the belly fairing's top (the HondaJet's deep aisle showed it
          as a white strip down the middle).
        - The lav/baggage door at the back was 1.27 m tall everywhere; it now runs to 10 cm
          under the ceiling (the lowered headliner where there is one), up to 1.85 m, as tall as
          the curved wall allows.
        - PC-12 and Phenom 100: a gap between the end of the carpet and the back wall (the belly
          rises there) showed the hull; a narrower strip of carpet now reaches the wall.
        - Others (Challenger, G650ER, G700, Global, Latitude, PC-24, Praetor, Phenom 300,
          Cessna, Chinook) looked right. Walk areas (rigs.ts) didn't change.
  - Test2 Phase 0 built (16 Dec; plan in docs/PLAN-test2-threejs.md, owner said "Proceed").
        Live at .../Playnes/test2/ with a start screen: fly at Tri-Cities (cartoon map), fly at
        LaGuardia (Google 3D), or run the speed test (same route and phases as the Cesium one,
        no clouds). Depth method A/B/C picked on the start screen (default B).
        - Build: `PLAYNES_TEST=2 PLAYNES_ENGINE=three` swaps the page's entry to
          src/engine/three/main3.ts (vite.config.ts, transformIndexHtml order "pre"); the bundle
          has no Cesium (1.3 MB). Storage prefix `playnes-test2.`.
        - Code: src/engine/geo.ts (+ tests/engineGeo.test.ts: matches Cesium within 1 mm);
          src/world/cartoonData.ts (Cesium-free CartoonDataCore; cartoon.ts extends it);
          src/engine/three/{spike,terrain,sky,google,perf}.ts.
        - Sky: @takram/three-atmosphere. Its on-device table generator never finished in the
          cloud browser (software GPU), so the tables are downloaded from
          public/atmosphere/*.bin.gz (11.3 MB, unzipped in the browser). `?sky=gen` generates
          them on the device instead (time shown in the perf overlay).
        - Google: 3d-tiles-renderer + GoogleCloudAuthPlugin, fade 0.3 s, UnloadTilesPlugin, Draco
          from public/draco/. Photos drawn unlit at the sunlight's brightness. The Google logo is
          text for now (Cesium's logo image comes from assets.ion.cesium.com, not reachable here).
          Start height: only raycast hits within 25 m of (published elevation - 33 m) are trusted
          (coarse tiles float ~130 m up at first).
        - Known gaps (later phases): no runway markings or water on the cartoon ground, no clouds,
          no shadows, no reflections, terrain built on the main thread (2 tiles per frame on
          touch devices).
        - Deploy: dist/test/atmosphere and dist/test/draco are deleted (Test2 only).
  - Owner ran both speed tests on the same iPhone (402x874 @3x, drawing 1748x754, detail 16),
        16 Dec 2026. Test2 (depth B): 60 fps in all 7 phases, 0 hitches, 118-192 tiles.
        Cesium (/test/, 7cdec75): 25-31 fps, lows 22-27, 0-3 hitches, 75-332 tiles. Test2 passes
        the 1.5x rule (about 2x). Caveat: Test2 drew fewer tiles in the fixed-detail phases, so
        Phase 1 must confirm the Google detail looks the same up close.
  - Owner: go-ahead for Phase 1 (16 Dec: "Proceed with Phase 1!").
  - Test2 Phase 1 built (16 Dec): Test2 now runs the real game, not the spike.
        - Engine layer: src/engine/types.ts (Engine, EngineModel/Node, points, glow line,
          labels, billboards, extrusions, flat shapes, cloud layer, camera). Game code keeps
          Cesium's *math* types only (Cartesian3, Matrix4, Color, Transforms; ~50 KB gzip in
          Test2); everything drawn goes through `world.engine`.
          Cesium adapter: src/engine/cesium/engine.ts (main game unchanged, smoke tests pass).
          three adapter: src/engine/three/engine3.ts. Models: object matrix = Cesium model
          matrix x GLTF_TO_MODEL (Cesium's X forward/Y left/Z up); node matrices in glTF space.
        - Test2 build swap (vite.config.ts `engineEntry`, enforce "pre"): src/world/world.ts ->
          src/engine/three/world3.ts, src/cesium-base.ts and Cesium's widgets.css -> empty.
          Main chunk 490 KB (was 4.2 MB with Cesium).
        - World3: cartoon map (QuadTerrain + Scenery + AirportBuildings) and photo map (photo
          tiles as a terrain overlay layer with their own UVs, photo heights, buildings and
          bridges via 3d-tiles-renderer drawn at the sky's brightness, laser trees, tall-top
          crash checks). Google/ion worlds fall back to the cartoon map with a note (Phase 2).
          Cesium-free data code: world/types.ts, cartoonData.ts, photoData.ts, cloudPrefs.ts.
        - `world.debug` {camera(), shown(), tilesLoaded()} for the test tools; the smoke tools
          use it (diag-* tools still use `world.widget`, Cesium only).
        - Checked on Test2: smoke-free, smoke-route, smoke-solo, smoke-fieldtakeoff pass; all
          15 playnes on ground/air/look-around/window (gear folds, props and rotors spin).
        - Not yet in Test2: Google 3D, clouds (stub), place names, landmark pins, water,
          shadows; haze looks heavy over the photo map (Phase 2 tuning).
        - Phone memory (16 Dec; owner: photo map reloaded the page on the iPhone at Free
          Flight start = Safari killing the page for memory). Measured with an iPhone-sized
          page, detail governor held off (software GL otherwise coarsens the map), WebGL calls
          counted (scratchpad mem/gpu-hook.js + phone.cjs), LaGuardia photo map:
          before: Test2 ~400 MB graphics + 148 MB JS (+ every photo kept decoded again);
          /test/ (Cesium) ~245 MB + 109 MB. After: Test2 ~234 MB + 77 MB. Fixes:
          photo tiles are 512 px, so a tile with its own photo splits one level later
          (overlay.tileSize); map pictures, terrain and building shapes free their copies in
          ordinary memory once uploaded (uploadOnce, onUpload(freeArray)); sky tables in half
          precision and the two big 3D ones freed after upload (the 2D ones are read on the CPU
          by the sun/sky lights: freeing them turned the world dark blue); photos no drawn tile
          uses for 120 frames are let go; a world asleep for 4 s trims its terrain to the roots.
        - Owner (16 Dec, iPhone, Test2): photo map responsive, but the page reloaded on tapping
          the minimap and after a few minutes around LaGuardia. No leak found (4 simulated
          minutes steady ~300 MB); just too close to Safari's limit. Added a picture budget on
          touch devices (terrain.pictureBudgetMB 110; the map eases its detail, memScale up to
          6x, while over it), 1 Draco worker on phones, 3D-tiles cache 40 MB each on phones.
          Now ~150-160 MB graphics over LaGuardia, map open included. Note: Playwright's
          iPhone emulation reports maxTouchPoints 1, so the tools fake 5 to get phone settings.
        - Joystick (owner: "jumpy"; F-16 in cockpit view wouldn't turn left until fiddling):
          the pad sat 18 px from the left edge and full deflection needed 54 px of travel, so
          pushing left reached the screen edge, where Safari's swipe-back cancels the touch and
          the stick snapped to centre (best guess; left turns work in the emulator). Now: the
          stick measures from where the finger lands (centre follows the finger up to half the
          throw), full turn at 0.3 x pad width, 6% dead zone, other fingers' pointerup ignored,
          lostpointercapture handled, pad 30 px from the edge. Shared code: /test/ gets it too.
  - Seated heads and hangar stall speeds (15 Dec 2026).
        Hangar details show the stall speed (vstall, flaps down; the Chinook "hovers").
        - Seated heads (owner, 15 Dec): only the Cessna's seats had a headroom, so the Phenom
        300E pilot's cap poked ~1 cm through the cockpit roof. Every kit and Phenom 300E seat
        now records `headroom` (roofOver: crown 6 cm and hat brim 13 cm either side of the
        head inside the lining, head 10 cm behind the hip), and seatFit uses the worn hat
        (headTop) and shrinks down to 0.6 (was 0.72) so no head ever pokes out. Test: every
        seat x every hat x every size stays under its headroom.
        - Tests: every walk-in cabin, cockpit to each seat with the head under the ceiling
        all the way; stooping under the door frame on six airstairs.
  - (done 14 Dec 2026: all 6,638 lines regenerated with Google Cloud Text-to-Speech, Chirp 3 HD,
        co-pilot Aoede, tower Charon; 17 lines reworded for grammar; "Rotate!" now explains itself.)
        Voice lines sounded unnatural in their phrasing (owner, 14 Dec 2026). Today: Kokoro TTS,
        the *quantized* ONNX model (scripts/voice/generate.py; co-pilot af_heart 0.95x, tower
        am_michael 1.05x with a radio filter), lines from src/data/lines.ts via
        scripts/voice/collect-lines.mjs (6,000+ files). Ideas: the full-precision Kokoro
        model; rewrite the line text for speech (commas for breath pauses, numbers and
        runway/frequency words spelled the way pilots say them, shorter sentences); try other
        voices/speeds per role; compare against another free open TTS; listen-test a sample
        set with the owner before regenerating everything.
        Tried 14 Dec 2026: full-precision Kokoro (from the kokoro-onnx GitHub release), text
        rewritten for speech, faster speeds, other voices: owner didn't like any. Decision:
        Google Cloud Text-to-Speech, Chirp 3 HD voices (352k characters for all 6,638 lines,
        inside the 1M/month free allowance). Waiting on the owner: a key for
        texttospeech.googleapis.com saved as a network secret (header X-Goog-Api-Key) in the
        environment settings, from a computer (the mobile app wouldn't save it, and
        request_credential can't save an X-Goog-Api-Key secret). Then: samples first.
  - Multiplayer M2 and M3: quick messages, watch a friend, engine sounds, riding along
        in a friend's Cessna or Phenom (see below). Owner to try on iPads.
  - First night flight in Test2 (owner confirmed 20 Dec 2026, on 2f35f5c): playne lights
        (19 Dec, bb4c229: red left wingtip and green right, checked on a few playnes),
        runway lights, and the moon's light on the map all good. The moon itself looks
        bright to look at: an open item for the owner to decide.
  - Daytime flights in Test2: the sky between the clouds stays blue, never black, no dark
        patches in the clouds (20 Dec, 395fcae). Owner confirmed 21 Dec.
  - Ceilings (F-16 ~50,000 ft, Cessna 14,000; hangar "Flies up to") confirmed 22 Dec 2026.
  - Owner's iPad checks of 21 Dec 2026 (Test2, Google mode): runways at Concord and other
        airports (on the runway, takeoffs register); free look low causes no false landings;
        crashes register; no map blackouts; shadows right (no blotches, playne-shaped);
        clouds don't pulse; Day and Sunset look good; menus good (home screen, Near you, Time
        of day, hangar paging, voice stopping); recorded voices and 3D clouds good.
  - Ticked by the owner, 2 Jan 2027: the new Osprey (flying, cabin, cockpit); the Moon at "Night" and "Now"; the big map without flicker; no smear or streaks
        under the clouds; the strip at the top of the Home Screen app ("corrected, but only because of an iOS update that fixed it. It's possible older iPads
        could still see it"); UI touch-up. Note on the jets' steps (still open): "Shaking by the door is gone."
- **Multiplayer M1 (12 Dec 2026): "Fly with friends".**
  - *Relay* (`worker/`, Cloudflare Worker `relay` + Durable Object `Room` per code, SQLite
    class, free plan): https://relay.playnes-relay.workers.dev. `/room/<CODE>?mode=host|join
    &name=&v=` upgrades to a WebSocket. It introduces players (WebRTC offers / answers /
    candidates as `signal`) and passes `relay` messages for pairs that can't connect
    directly. Max 4 players, 16 KB messages, 60 messages/s per player, Origin allowlist
    (wordnerd235.github.io, localhost, 127.0.0.1), codes `WORD-WORD-NN`, version check
    (`NET_VERSION` in src/net/session.ts; bump it when the messages change). Errors: taken,
    nobody, full, version. Host leaves: the longest-present player becomes host. Keep-alive
    pings are auto-answered (the room can sleep). Nothing is stored. Deploy:
    `cd worker && npm install && CLOUDFLARE_API_TOKEN=proxy-injected
    CLOUDFLARE_ACCOUNT_ID=<id from GET /accounts> WRANGLER_SEND_METRICS=false npx wrangler deploy`.
    Local: `npx wrangler dev --port 8787` and set localStorage `playnes.relay` to
    `ws://127.0.0.1:8787`. relay.playnes-relay.workers.dev is on the environment's allowed
    hosts (browsers in tests go through the proxy; Node's own WebSocket does not).
  - *Client* (`src/net/session.ts` NetSession, one per app, kept between flights):
    newcomers call everyone already there (no glare); two negotiated data channels per pair
    ("fast": unordered, no resends, positions 15/s; "sure": hello with name + avatar look,
    "where" = the airport you're flying from). Falls back to the relay per pair if the
    direct line isn't open after 8 s (or there's no WebRTC). Received states are checked
    (`readState`), looks go through `cleanLook`. Friends are drawn 150 ms in the past,
    interpolated (`stateOf`), extrapolated up to 0.5 s.
  - *In the world* (`src/net/friends.ts` FriendsView, per Free Flight): a `PlaneView` per
    friend (their playne, moving parts, door, their own avatar in the seat), a name tag
    (Cesium label, seen to 60 km), their avatar walking about when they get out. Minimap
    and big map show purple playnes with names (`MapState.friends`).
  - *UI* (`src/ui/group.ts` GroupPanel): "Fly with friends" on the Free Flight picker and a
    purple "Friends" HUD button (left of Names): Start a group (shows the code), Join a group
    (type the code; "blue tiger 42" works), list with distance and "Fly to" (joins up 120 m
    behind, 40 m right, 10 m above in the air; on the ground: starts at their airport),
    Leave group. Guests waiting in the menus start where the host is flying from
    (`onWhere`); each player lines up 110 m further along the runway (`spawnSlot`).
    Free Flight only. No collisions between players.
  - *Tests.* tests/net.test.ts; tools/smoke-multi.cjs (two browsers; `RELAY=ws://127.0.0.1:8787`
    for a local relay, `FORCE_RELAY=1` to test the relay fallback). Headless: direct WebRTC
    connects on one machine; real two-iPad testing is the owner's.
- **Multiplayer M2 and M3 (12 Dec 2026): quick messages, watching, engine sounds, riding along.**
  `NET_VERSION` is now "2" (players on M1 are told to reload).
  - *Quick messages* (`SAYINGS` in src/net/session.ts, `src/ui/chat.ts`): a fixed list of 10
    phrases sent by number (nothing typed, so nothing unkind); at most one a second per friend.
    Green "Say" button left of "Friends" on the HUD, "Say" on the walking controls, "Say" in
    the group panel. Shown at the top of the screen for 5 s and under the sender's name tag.
  - *Watch* (group panel "Watch"; `FlightSession.watchFriend`): camera behind and above the
    friend's playne, "Watching Ava / Stop" banner. Only while your playne is stopped on the
    ground or you're walking outside (walking input is frozen); stops if your playne moves,
    you go inside, or the friend leaves.
  - *Engines* (`Audio.remoteEngine`): each friend's engine (same synth as yours) heard from
    your camera, level 0.9 / (1 + (d/70 m)^2), silent past 4 km or while they're out walking.
  - *Riding along* (the Cessna 172 and the Phenom 300E, the playnes with cabins): walking near
    a friend's stopped playne (its door within 12 m, nearer than yours), the walker is
    retargeted to it (`Walker.retarget`, `FlightSession.friendPlaynes`, `friendLink` with
    `guest: true`). "Open door" asks the owner (`askDoor` -> `onDoor`; their game opens it if
    their playne is stopped; it shuts by itself when they roll). Phenom: up the steps, walk the
    cabin, "Sit" in any free passenger seat (never the pilot's, nor one another friend is in).
    Cessna: "Climb in" goes to the right-hand seat (then the back); "Get out" from the seat
    asks for the door and climbs out when it's open. The passenger sends `rd` (owner id,
    playne-frame position, seat number, walking speed); every game draws them in that playne
    (the owner's own frame or the friend's interpolated one), so they ride steadily. Friends'
    parked playnes are solid to walkers (`Walker.solids`).
    Getting out somewhere else (more than 1.5 km from your own playne): your playne is parked
    14 m behind theirs. The owner leaves / changes playne while you're inside: after 2 s you're
    back in your own playne where theirs was (flying, if it was in the air).
  - *Tests.* tests/avatar.test.ts (passenger seats, Cessna in and out), tests/net.test.ts
    (`rd` checks and blending, SAYINGS); tools/smoke-board.cjs (two browsers: message,
    watch, open a friend's door, up the steps, sit, owner sees the passenger, door shuts when
    rolling, ride along in flight, owner leaves -> back in your own playne flying).
- **Multiplayer polish (13 Dec 2026): rejoining, passengers' gauges, outside view, sharing the controls.**
  `NET_VERSION` is now "3".
  - *Rejoining* (`RejoinInfo`, `Screens.rejoinBox / updateRejoin`, `Game.rejoin / resumeWithFriends`):
    in a group, in the menus, the home screen and the Free Flight picker show "Back to flying with
    friends": **Start at <the group's airport>** (`NetSession.groupAirport` = the airport the
    leader last picked) and **Next to <friend>** for each friend in a flight (starts at the airport
    nearest them, then `joinFriend`: beside them in the air, or on their runway). Joining a friend
    doesn't change the group's airport (`FlightDeps.announceWhere: false`) and ignores "start outside".
    Guests waiting in the menus are pulled into the leader's flight the first time only
    (`Game.groupFlown`). Leaving a flight sends `off` (friends drop your playne at once), and
    `stateOf` returns null after 3 s without updates. The group itself never depended on the
    leader being in a flight: the leader can go to the hangar and come back.
  - *Riding along* (`FlightSession.updateRiding`): the owner sends their instruments (`hud`,
    10/s, `NetHud`) to friends whose `rd` says they're in their playne. The passenger sees the HUD
    in "rider" mode (`Hud.setRider`: no yoke, lever, buttons, look bubble, help/pause) with the
    minimap following the friend's playne; walk pad "Gauges" hides / shows it (its top buttons
    move below the minimap, `WalkPad.setRiding`).
  - *Outside view while seated* (`Walker.orbiting / orbitCamera`): "View" in any passenger or
    co-pilot seat circles the whole playne (1.9 × its length away, at least 11 m), level horizon,
    drag to go round it and up / down (`orbit.yaw / pitch`, separate from the eyes' look).
  - *Sharing the controls* (`ctl` messages: ask / give / pilot / take / back; `in` 20/s; `btn`):
    a friend in your co-pilot seat (`CabinSeat.kind === "copilot"`) has "Ask to fly" on their walk
    pad; your HUD shows "Let <name> fly" (pulsing when they asked). You tap it -> their game says
    "pilot" with their settings (`PilotSettings`: crashes, assist level, auto speed, landing
    help, real controls, real stalls, realistic details) -> your game keeps simulating your playne
    but with their stick / lever / brakes / rudder (`copilot.input` over `Controls.state` in
    `simulate`) and their buttons (gear, flaps, speedbrake), and `Object.assign(this.d, set)`
    (your own settings saved in `copilot.own`, put back after). Your HUD goes to rider mode with
    "Take controls"; your own buttons say "<name> is flying". Their game: full HUD from your
    `hud` messages, lever from their own `Controls`, "Give back" on the Get out button, walk pad
    hidden. Ends when: you tap Take controls, they tap Give back, they leave the co-pilot seat,
    their controls stop for 8 s (after 1 s the stick centres), or either leaves the flight / group. Only one pilot at a time:
    the owner's game is the only one that simulates the playne.
  - *Tests.* tests/net.test.ts (ctl / in / hud checks, quiet friends not drawn);
    tools/smoke-share.cjs (two browsers: co-pilot seat, rider HUD and Gauges, outside view,
    ask / let fly / bank / gear / owner's buttons wait / settings swap / take back / give back,
    owner leaves -> gone from the friend's world, rejoin next to a friend in the air, guest not
    pulled in again, rejoin at the group's airport).
- **Owner's decisions (12 Dec 2026) on the plan.** Multiplayer = separate devices on the same
  Wi-Fi (iPads first; computers too if easy). Joining by room code with a small Cloudflare
  relay (the owner will make the free account when multiplayer starts). Toy-figure avatars
  (changeable later). Walk-around start optional (today's quick start stays). Walking must work
  anywhere, not just at airports. Avatars first, then multiplayer.
- **Avatars (A1, 12 Dec 2026).** `src/avatar/`: `look.ts` (choices, saved as
  `playnes.avatar.v1`, `cleanLook` sanitises anything loaded or received), `rig.ts` (joint
  positions and eye height, no three.js), `build.ts` (three.js toy figure built in the browser;
  one vertex-coloured mesh per joint: avatar > hips > torso > head / armL > foreL / armR >
  foreR, hips > legL > shinL / legR > shinR; glTF +Y up, facing +Z, left +X, origin at the
  feet; exported to glb for Cesium with GLTFExporter, loaded from a blob URL), `walker.ts`
  (walking: ground following, steps up to 0.55 m, higher = a wall, falling, jumping, the parked
  playne as a solid tube, door distance, first / third person camera, limb swing),
  `footprint.ts` (fuselage nose/tail from the glb's "body" accessor bounds; door beside the
  cockpit on the left, Chinook's rear ramp). `src/ui/walkPad.ts`: floating thumb stick on the
  left, drag elsewhere to look, Jump, contextual action ("Climb in"), View, Pause; keyboard and
  gamepad via `Controls.walkInput`. "My pilot" screen (home top bar pill) uses the hangar's
  spinner (`mountPlaneSpinner` now takes a three.js object too). Free Flight: "Get out" button
  when stopped on the ground (`FlightSession.getOut / climbIn / updateWalking`); the simulation
  pauses while walking, engine off, pilot figure hidden (`PlaneView.setPilotAway`).
  "Start outside your playne" switch on the Free Flight picker (`settings.walkStart`).
  **Google-mode ground for walking:** the quick `groundHeight` (sampleHeight) can read a coarser
  version of the 3D tiles, about 1 m below what is drawn up close (seen at CLT: avatar sunk to
  the knees). Walking uses `world.groundHeightDetailed` (sampleHeightMostDetailed, in the
  background, one at a time, every 0.3 m or 1.5 s, reading ~0.45 s ahead); answers arrive
  late, so too-high readings become remembered "walls" (6 s). The offline map reads every
  frame, and trees / houses (obstacleTop) count as walls. Tests: tests/avatar.test.ts,
  tools/smoke-walk.cjs (GOOGLE=1 for Google mode; prints the ground-read rate).
- **Avatars A2 (12 Dec 2026): doors, seats, the cabin.**
  - *Model data.* Rigs (`src/data/rigs.ts`, generated; types in `src/data/rigTypes.ts`) gain
    `seat` (pilot's hip point, recline, hands on the controls, feet on the pedals; every
    playne) and `cabin` (C172 and Phenom only): door (`kind` car | airstair, the nodes that
    move and by how much, standing spot outside / inside, and for a car door a path of feet
    positions from outside to the seat with a 0..1 "sitting" amount), seats (kind, hip,
    facing 0 / 180, recline, headroom, standing spot), walkable `floors` as boxes
    `[x0,x1,z0,z1,floorY,ceilY]` in the playne frame (glTF: x left, y up, z nose; Phenom
    values include its LIFT), and the airstair's `stairs` profile.
  - *Models.* C172: the left door is its own node `door` (skin, window `doorGlass`, trim,
    handles) hinged at its front edge, opens -75 deg about y. Phenom: the airstair door is
    hinged at its bottom edge (-160 deg about z, `DOOR_OPEN`), with four folding steps
    `doorStep1..4` and a handrail `doorRail` (rest folded +90 deg, opens -90 deg about y).
    `tools/preview-model.html?rot=name:deg:axis` previews a moving node.
  - *Runtime.* `PlaneView.setDoor / door / doorTarget` (car 0.9 s, airstair 2.4 s,
    smoothstep). `PlaneView.loadPilot(look)`: your avatar sits in the pilot's seat instead of
    the built-in figure (all playnes with `rig.seat`); a tall avatar sits smaller under a low
    roof (`seatFit`, min 0.72). `src/avatar/pose.ts`: stand / walk / duck pose, two-bone
    reach (hands and feet onto the controls), sit pose, blending. `actor.ts`: the avatar's
    model (cached glb in localStorage `playnes.avatar.glb.v1`). `cabin.ts`: playne frame to
    Cesium model frame (`toModel`: [z, x, y]), seat matrices and eye points.
  - *Walker modes.* "ground" (A1, world lat/lon), "cabin" (feet in the playne frame; walls are
    the edges of the floor boxes; ducks under low ceilings; the steps are a slope from the
    sill to the ground once the door is fully open), "seat", and "move" (scripted path that
    blends walking into sitting). Inside, the playne's model matrix carries the avatar and
    the camera each frame, so the cabin is steady at any speed or bank. Actions
    (`actionLabel / act`): Open / Close door, Climb in (car door), Sit, Fly (pilot's seat:
    hands the controls back), Stand up. Events to the flight: `{type:"door"}`, `{type:"fly"}`.
  - *Flight.* Get out from the C172: the door opens, you climb out along the path. From the
    Phenom: you stand up by the cockpit and walk to the door. "Stand up" in flight (Phenom,
    Free Flight, 150 m+ above the ground, bank under 35 deg): the map autopilot holds
    heading, height and speed while you're up (`walkAutopilot`), physics keeps running, and
    sitting in the pilot's seat hands back the controls. A crash while you're up ends
    walking. Other playnes keep the A1 behaviour (appear by the door, Climb in).
  - *Tests.* tests/avatar.test.ts (cabin floors, steps down and up, seats), tools/
    smoke-cabin.cjs (Phenom: out of the seat, door, steps, back in, in-flight walk and
    passenger seat; C172: out and in). tools/smoke-walk.cjs waits for the C172 climb-out.
  - *Next (A3).* Done, see below.
- **Avatars A3 (12 Dec 2026): doors for every playne.** All 15 playnes now have `rig.cabin`.
  - *Jet kit (11 playnes: phenom100, hondajet, pc24, pc12, latitude, praetor600,
    challenger3500, falcon8x, g650er, g700, global8000).* `scripts/jet-kit.mjs` cuts the
    spec's `door` {z0,z1,y0,y1,r} out of the skin like a window (kind "door": seam ring, no
    glass, lining-coloured reveal), splits the cheat-line ribbons across it, and builds a
    Phenom-style airstair: node `door` hinged at the bottom edge (open angle found so the top
    reaches the ground), `doorStep1..n` (3-7 by the drop), `doorRail`. The cabin rig is
    derived: aisle, the area inside the door, between the pilots, the doorway (with a mid
    step when the sill is high), passenger seats from `CB.rows` (facing 0/180), pilot and
    co-pilot. The left bulkhead partition is left out where it would block the door. The
    door must sit above the fuselage's lowest line at that station, or its hinge lands on the
    belly centreline (PC-12 needed y0 1.22).
  - *F-16.* `canopy` hinged at its rear (-30 deg about x). New `ladder` node (yellow, hooked
    on the cockpit sill, left side). DoorPart `grow: true`: the node scales up from 0 as the
    door opens and is hidden while shut, so the ladder only shows on the ground. Car-style
    `path` up the ladder into the seat. No passenger seat, so no riding along; no standing
    up in flight (no floors).
  - *Chinook.* The rear of the skin and lining is split by zones into `ramp` (hinged at the
    hold floor's end, lowered until it touches the ground) and `rampDoor` (the upper door,
    swings up 75 deg). Door kind "ramp" (3.2 s), `cabin.ramp {x, top, foot}`: the walker
    treats it as a slope from the hold's floor to its foot, and the solid body's rounded tail
    is ignored over the open ramp (`pushOutOfPlayne`). ~32 sideways troop seats (facing +-90:
    `inAvatar`/`seatedEye` handle any facing), pilot (right) and co-pilot. No standing up in
    flight (helicopter). The ramp's lip is 0.35 m up (the ramp's belly hangs below its floor).
  - *Runtime.* PlaneView moves whatever nodes `cabin.door.parts` lists; door times: car 0.9 s,
    airstair 2.4 s, ramp 3.2 s.
  - *Tests.* tests/avatar.test.ts "doors for every playne" (all 15: seats and door on a
    floor; Latitude stairs up and down; Chinook ramp, troop seat, back out; F-16 ladder).
    tools/smoke-doors.cjs (run with `node --experimental-strip-types`): Latitude airstair,
    Chinook ramp and troop seat, F-16 ladder, in the real game.

## Where things stand

- **Two published copies.** The stable game is at `.../Playnes/` and is built from the commit
  named in `.stable-ref` (currently `1136db5`, promoted 2026-12-16 with the Google-map fix; before it `c09ee97`, and before that `de19afe`; earlier main games are saved as branches `good-2026-12-12` = b6af96b and `v1` = d16eec6). Everything newer is published as the **test
  copy** at `.../Playnes/test/`. All work goes on branch `claude/awesome-pasteur-jvhruw`; the
  deploy workflow (`.github/workflows/deploy.yml`, run by hand with the GitHub tool) builds
  both. **Never change `.stable-ref` unless the owner says to promote the test copy.**
- The test copy keeps its own saved progress (`src/testCopy.ts` renames every `playnes.*`
  storage key to `playnes-test.*`) and has a service worker that caches nothing.
- **Done in the test copy:** the F-16 rebuilt from its real dimensions with a modelled cockpit,
  moving gear, wheels, speedbrakes, afterburner, HUD figures; soft shadows baked into the
  model; 1.5x drawing resolution in the cartoon world on phones and tablets; two Mmo
  corrections from the audit.
- **Also done in the test copy:** the audit's physics items 1 to 3 (turns now cost energy,
  stall speed rises in a turn, g limits; `src/sim/physics.ts`, with tests), and the cartoon
  map's trees and buildings (see "Trees and buildings" below).
- **Also done in the test copy:** the Cessna 172 (`scripts/model-c172.mjs`), built from its
  real dimensions: fuselage with see-through cabin glass, strut-braced high wing with flaps and
  ailerons, fixed gear with teardrop wheel covers, a steering nose wheel and turning wheels, a
  full cabin (panel with six dials, radios, two yokes, pedals, two front seats and a rear
  bench, a pilot). The airspeed, altimeter and attitude dials move with the flight. The
  propeller becomes a faint blur disc once it is turning fast, and from the pilot's seat only
  the disc shows. The passenger-window view sits on the rear bench (`rig.windowEye`) instead of
  the drawn porthole. "Meet your playne" and the hangar picture were re-rendered.
- **Also done in the test copy:** the Phenom 300E (`scripts/model-phenom300.mjs`), the first
  passenger cabin. Real window openings: the skin is a grid over (station, angle) with every
  window's edges on grid lines, so each window is a clean rectangular hole; a frame patch (the
  rectangle minus the rounded window, laid onto the curved skin) fills the corners; glass sits
  just inside; a reveal tube joins the skin to a cabin lining that has the same holes. The
  windshield uses free-form outlines inside one big cut-out (`polys`). `refine()` splits long
  triangle edges so flat shapes laid onto the skin follow its curve. Cabin: club four with
  tables, two forward-facing seats, refreshment centre, aft lavatory wall, dropped aisle.
  Cockpit: three big screens, glareshield, pedestal, control wheels, pilot. `rig.eyePitch`
  tilts the cockpit view down a little so the screens show.
- **Now detailed:** every playne (the jet kit covers the business jets and the PC-12; the
  Cessna, F-16, Phenom 300E and Chinook are hand-built).
- **The Chinook** (`scripts/model-ch47.mjs`): measured on side photos (overlay checked; heights
  taken from the level photos, not the one shot from below, which stretches them). Boxy
  superellipse sections `[z, half width, top, waist, bottom, top/bottom squareness]` with the
  waist fixed, so the belly can sweep up into the ramp without bulging the sides. Round bubble
  windows: square cut in the (station, angle) grid, a square-minus-circle plate on the skin and
  on the lining, rubber rings, a reveal, a domed glass. Pods are a lofted profile whose inner
  edge sits between the skin and the lining. Pylons and the roof tunnel follow the roof just
  under the skin (`roofY`), so they never show inside. Rotor nodes keep their names and hub
  positions (the game spins them); blades have a real airfoil, twist and the leading edge on
  the side each rotor turns toward. Cockpit: five screens (attBall/attBall2 live), console,
  overhead panel, armoured seats, cyclic/collective/pedals, a helmeted pilot in the right-hand
  seat (helicopter captains sit right; `rig.eye` x is negative). Cabin: red troop seats on tube
  frames along both walls, frames, floor treadways, closed ramp. The window view sits on the
  right-hand troop seats looking across the cabin and out of the windows opposite.
- **"Real controls"** (grown-up setting, Free Flight only; `REAL_CONTROLS` level in
  `src/sim/assist.ts`, tests in `tests/realControls.test.ts`): the stick sets roll and pitch
  rates; let go and the playne stays banked / keeps its climb (as if trimmed); a steep bank
  without back pressure lets the nose drop; no extra push on the takeoff roll; engines take
  their real time to wind up (`spoolRate`: a jet about 4 s from idle). Easy stays the default. The co-pilot's landing help
  still flies the glide path while the stick is centred (`Guidance.glidePath`).
- **Reversers** only where real (`AircraftDef.reverser`): none on the Phenoms, HondaJet and
  PC-24; a third of the effect on the Falcon 8X (centre engine only).
- **F-16 automatic flaps:** no flap lever (`hud.setAutoFlaps`); the flaperons droop with the
  wheels down below 240 kt (`Flight.autoFlapStep`).
- **Chinook water landings:** gently (under 600 fpm and 25 kt) it sets down and floats; harder
  it bounces back up (or crashes, with crashes on). Cartoon world only (Google mode has no
  water map, so water there is just ground).
- **"Real stalls"** (grown-up setting, Free Flight; `StepEnv.realStall`, `FlightState.stalled`):
  below the stall speed (raised by flaps up and by turning) the wing lets go: a wing drops, the
  nose falls and it sinks; held back it stays stalled near the stall speed, sinking about 14 m/s;
  nose down to 1.2 x the stall speed recovers. Warning, "STALL!" and recovery lines. Fly-by-wire
  types (`AircraftDef.flyByWire`: F-16, Praetor 600, Falcon 8X, G650ER, G700, Global 8000) stay
  protected. Ground Buddy doesn't pull while stalled.
- **Speedbrakes you can see:** `wingSpoilers()` in the kit (spoiler panels ahead of the flaps,
  node `spoilerL/R`, raised 45 degrees by `PlaneView` with the speedbrakes and as ground
  spoilers on the landing roll); the HondaJet's are tail-cone petals (`speedbrake: "tail"`,
  nodes `brakeLU/RU`), as on the real one.
- **Gear folds checked:** `GEAR_CHECK=1 node scripts/build-models.mjs` folds every detailed
  model's gear in steps and lists any point with nothing above it (poking out of the wing or the
  body). The kit chooses each fold (inward, down, forward) to hide the wheels.
- **Wind** (grown-up setting, Free Flight in the playnes; `src/sim/wind.ts`, tests in
  `tests/wind.test.ts`): off / light (6 to 11 kt) / strong and gusty (14 to 22 kt), mostly
  westerly, new each flight. The flight model stays in the air (airspeed, heading);
  `Flight.blowWind` moves the playne over the ground with the wind and adds gusts (fading out in
  the last 30 m). The HUD shows ground speed with the wind and "wind 15 kt from SW". The
  co-pilot's landing help crabs into a crosswind. Not on the Chinook yet.
- **"Realistic details"** (grown-up setting, Free Flight; `StepEnv.realism`, tests in
  `tests/realism.test.ts`): rudder (`Commands.rudder` from `controls.state.slide`: on-screen
  Rudder buttons, Q / E, a controller's right stick) yaws and gently rolls; propellers pull left
  at full power (`Perf.propSwing`; strongest for the PC-12 on the takeoff run); ground effect
  within half a wingspan (the sink eases, extra speed floats it); bounces on arrivals between
  450 and 1,500 fpm; the F-16 rolls at 240 deg/s and aerobrakes (stick back at idle after
  touchdown: nose 13 degrees up, air braking); the Chinook taxis on its wheels (`HeliEnv.taxi`).
  With "real stalls", the PC-12's stick pusher shoves the nose down instead of stalling
  (`Perf.stickPusher`), and the stall warning shakes the view. Wind now blows the Chinook too.
  Slats on the Falcon 8X and Global 8000 (`slatL/R`, droop with the flaps) are on whatever the
  setting.
- The owner has seen the F-16 exterior pictures and the first cockpit; they have **not yet
  reported on the test copy on an iPad or in Google mode**. Ask before assuming it is fine.

## What the owner asked for, and how they like to work

- Graphics that are "truly excellent": sharper models, animations (wheels, gear), realistic
  cockpits, full and accurate passenger and crew interiors, and a better cartoon map, with **no
  significant cost in performance**, all in the test copy first.
- Realism matters to them now (see the audit), but the player is a five-year-old: keep the
  easy controls as the default and add realism as grown-up settings. No weapons on the models
  (the F-16 has wingtip rails but no missiles).
- Clean look with a light touch of realism: accurate shapes, real materials, panel lines and
  markings, **no weathering**.
- Plain-language replies. Check things in the headless browser and send pictures. Commit and
  push every step. Never commit map keys. Callsign is always `PLAYNE123`.
- For reference photos they said "search online". Web search works here; the cloud machine's
  own network is locked down (it can reach Google's tile server with the saved key and the
  package registries, not much else, and not `github.io`).

## The technique (what carried over from the "gaussian splat" idea, and what didn't)

The idea the owner brought: describe each object in code as simple shapes, and bake the
lighting in. **That half is used.** The splat *rendering* half is not: splats are soft blobs
(wrong for crisp aircraft) and costly to draw on an iPad that is already at its limit in
Google mode. So models stay ordinary glTF meshes, and the gains come from:

1. **Shapes written as data.** A fuselage is a table of stations
   `[z, half-width, top, bottom, roundness]` run through a smooth curve and lofted. Wings and
   fins are lofted aerofoils. Everything is in metres from the real aircraft's dimensions.
2. **Baked soft shadows ("ambient occlusion").** After the model is assembled, every vertex
   casts 40 rays over its half of the sky; the more that hit nearby surfaces, the darker its
   colour. Creases, wheel wells, the cockpit tub and the places parts meet look solid, at no
   cost while flying. Overlapping solids are fine (no need for clean joins): the shadow in the
   join reads as a fillet.
3. **Shared corners.** Models are written with indexed geometry and a colour per vertex, which
   is why the new F-16 with a whole cockpit is about the size of the old plain one.

## The builder (`scripts/build-models.mjs` and `scripts/model-f16.mjs`)

`node scripts/build-models.mjs [id]` builds one model (or all). An aircraft listed in
`DETAILED` gets its own builder file (`scripts/model-<id>.mjs`, exporting
`build<Name>(ac, kit)` that returns `{ nodes, extraMaterials, rig }`); the rest still use the
old generic `buildAircraft`. The build also writes `src/data/rigs.ts` (do not edit by hand).

**Conventions:** +Y up, nose toward +Z, left wing toward +X, origin on the ground between the
main wheels. Colours from `C("#hex")` are already in the linear space glTF wants.

**The kit** (helpers passed to a model file):

| Helper | What it does |
|---|---|
| `curve(keys)` | smooth function through rows `[z, a, b, ...]`; returns `f(z) -> [a, b, ...]` |
| `loft(rings, {capStart, capEnd})` | skin through closed rings (same point count each) |
| `sheet(rows)` | open sheet through rows of points (glass, thin strips) |
| `surface({...})` | a wing, fin or tailplane: aerofoil sections with `cut` to leave room for a control surface |
| `controlSurface(a, b, chordA, chordB, thickness)` | a hinged wedge; returns geometry plus node translation and rotation |
| `lathe(profile, segments, matrix)` | turned shapes along Z (nozzles, cones) |
| `cylinderBetween(p0, p1, r)` | struts, legs, probes |
| `part(geo, material, colour, opts)` | **every piece goes through this**: shared corners, a colour per vertex; `colour` may be a function `(position, normal)` |
| `faceted(geo)` | flat-shaded copy (nozzle petals) |
| `asNode(parts, pivot, xAxis, yAxis, extra)` | turn parts *built in model space* into a node with its own pivot and axes |
| `registration(text, side, xAt, y, zMid, height)` | the PLAYNE123 letters; `xAt(z, y)` must give the fuselage half-width at that spot |

**Flags on a part** (`opts`): `noAO` keeps its colour (lights, glass, glowing screens);
`noOcclude` stops it casting shadow (glass, the flame, thin decals).
**Flags on a node:** `moving: true` for gear, wheels and doors (they receive shadow but don't
shade the body, so there is no ghost shadow when they're folded away); `parent: "name"` makes
it move with another node.

**Node names the game animates** (`src/game/planeView.ts`, `updateRig`):
`gearL gearR gearN` (turn about their own X by `rig.retractDeg`), `wheelL wheelR wheelN`
(children of the legs; spin about their own X; `rig.wheelRadius`), `gearDoors` (shown while the
gear is out), `ailL ailR elevL elevR rudder flapL flapR` (hinges: for surfaces whose hinge points
toward +X, negative = trailing edge down; rudder positive = trailing edge right),
`brakeLU brakeLD brakeRU brakeRD`, `burner` (shown above 93% power), `strobe`, `beacon`,
`prop`, `pilot` and `canopy` (hidden in the cockpit view), and on the Cessna `needleIas`,
`needleAlt`, `attBall` (panel dials, turned about local Z) and `propDisc` (the blur disc). Old models keep the single `gear`
node that is just shown or hidden.

**The 3D cockpit:** if a rig has `eye` (the pilot's eye in model coordinates) the cockpit view
looks out from there with the model shown, instead of hiding the model and drawing the flat
panel (`flight.ts`, `updateCockpit`). If it has `hud` (the glass's centre and half-height),
`PlaneView.hudOnScreen()` projects it to the screen each frame and `src/ui/hudGlass.ts` draws
green figures over it, with a pitch ladder scaled so its horizon lines up with the real one.
Model coordinates `(x, y, z)` become Cesium model-frame `(z, x, y)` (forward, left, up).

## Recipe for the next aircraft

1. Gather its real dimensions: length, span, height, wheelbase and track, wing position and
   sweep, tail layout, cabin cross-section, window count and positions, door position.
2. Copy `scripts/model-f16.mjs` to `scripts/model-<id>.mjs`, register it in `DETAILED`.
3. Fuselage stations first, then wings, tail, engines. Look at it early and often:
   `node tools/preview-model.cjs <id> out.png "dir=-1,0.4,0.9;dir=-1,0.05,0;dir=0.001,1,0"`
   (views are separated by `;`; each takes `dir`, `zoom`, `look`, `hide`, `rot=node:deg`, or
   `eye=x,y,z&at=x,y,z&fov=60` for a view from inside).
4. Gear: put the wheel where it really touches the ground; choose where it should end up when
   folded (inside the body); the hinge axis is the cross product of the two directions and the
   angle between them goes in `rig.retractDeg`. Check the folded pose with
   `rot=gearL:<deg>,...&hide=gearDoors` from underneath: nothing should poke out.
5. Interior: cut the cabin or cockpit into the fuselage rings (see `tubRing`), then seats,
   panels, people. **Check clearances against the outer skin with numbers, not by eye**: at the
   seat's top corners, work out the canopy or cabin height at that exact x and z.
6. In the game: `node tools/shot-plane.cjs http://127.0.0.1:<port>/?nooit <dir> <id>` takes
   pictures parked, on the takeoff roll, gear up, cruising and from the cockpit.
7. Hangar picture: render `tools/render-plane.html?id=<id>&view=hero` at 640x400 and save it as
   `public/models/thumbs/<id>.webp`. Then unit tests, commit, deploy, and tell the owner what
   was and wasn't tested.

**Interior lighting:** a closed cabin bakes almost black with the full shadow strength. Give
interior parts `aoStrength` (the Cessna uses 0.42); `bakeAO` reads it per part.

**For passenger cabins** (the Cessna's rear bench and `rig.windowEye` prove the window view;
a jet cabin is not started): the same trick as the cockpit tub should work. Cut the
cabin into the fuselage rings, cut real window openings (or use a see-through material for the
window band), put seats and a floor inside, and add `rig.windowEye` for the passenger-window
view so it looks out from a real seat. Draw the interior only when the camera is close or
inside (a node shown by distance) if the triangle count gets large.

## Trees and buildings (done)

They are still flat camera-facing pictures (one billboard collection, same cost as before),
but the pictures are now renders of small 3D models: `tools/bake-props.html` builds four
trees, three houses and four blocks in three.js, lights them once, and renders each from four
looking-down angles (8, 40, 65 and 85 degrees) into one sheet, `public/sprites/props.webp`,
with sizes in the generated `src/data/propSprites.ts`. Run `node tools/bake-props.cjs`, then
convert the PNG it writes to WebP. In `src/world/scenery.ts`, `buildProps` picks, for every
tree and building, the picture whose angle matches how steeply the playne is looking down at
it, and rebuilds when the playne has moved 450 m or changed height by a fifth.
`node tools/shot-props.cjs <url> <dir> [airport]` takes pictures from several heights.

Two things to know. The side-on picture stands on its bottom edge; the other three are centred
on the spot the thing stands on, and a centred picture would be cut off by the ground in
front of it, so those get an `eyeOffset` toward the camera of about the footprint's depth.
And Cesium only lets a billboard be anchored at its bottom, centre or top (its `pixelOffset`
stays in pixels even when the size is in metres), which is why the frames are laid out that way.

## The jet kit (scripts/jet-kit.mjs)

Every business jet after the Phenom 300E is built by one shared builder from a measured spec
(`scripts/spec-<id>.mjs`, registered in `KIT` in `build-models.mjs`). A spec gives the fuselage
cross-sections, floor height, windows, cockpit windows and windshield outline, cabin layout
(rows facing forward or aft, tables, a divan, galley, lavatory wall, the window-seat station),
door and exits, wing (sweep, dihedral, chords, flaps, ailerons, winglet), wing-body fairing,
fin, dorsal, strakes, tailplane (T-tail, cruciform or low: decided by its height), engines
(rear-mounted on pylons, `mount: "wing"` for the HondaJet, `centreEngine` for the Falcon 8X's
S-duct third engine, `prop` for a nose propeller), registration (on a nacelle or the
fuselage), cheatline, antennas, pitot, gear (single or twin wheels), and optional cockpit
details (`sidestick`, `extraScreens`, `floorDrop`, `seatWidth`, `backLen`).
`spec-phenom300.mjs` rebuilds the Phenom through the kit as a check (`KIT_CHECK=1 node
scripts/build-models.mjs phenom300`); the hand-built Phenom stays the live model.

**How each jet was checked** (do the same for any new one):
1. Measure a side-on photo on a pixel grid (`$S/grid.py`-style), scaled by the published
   length (or by a height when the photo is a wide-angle shot that stretches lengthways).
2. Build, render a near-flat side view (`eye=±100,y,0&at=0,y,0&fov=10`), and overlay its
   outline on the photo. Fix what doesn't line up (this found a backwards fin, a fin half a
   metre too tall, a too-thin tailcone, a backwards intake, a too-low nose).
3. The build prints any interior part that pokes through the skin; fix them all.
4. Render the pilot's view, the cabin and the window seat; then in the game at phone size:
   from behind, in the cockpit and at the window (the window seat must face a window).

| Jet | Measured from | Notes |
|---|---|---|
| PC-24 | side photo | blunt tailcone; cockpit floor a step below the cabin |
| Praetor 600 | side photo | side-sticks; twin nose wheels |
| Citation Latitude | side photo (by height) | cruciform tail (data corrected) |
| Challenger 3500 | wide-angle side photo | nose rises steeply (the first try gave a slot windshield) |
| Phenom 100 | side photo | small cockpit seats |
| Falcon 8X | side photo | S-duct third engine, twin main wheels, divan |
| HondaJet | published dimensions + photos | over-wing engines; T-tail (data corrected); low cabin |
| Global 8000 | Bombardier side drawing | the drawing's 8.2 m height confirms the scale |
| PC-12 NGX | side photo | turboprop: `prop` (five blades, blur disc), rear cargo door |
| G650ER | side photo | big oval windows, side-sticks, twin wheels |
| G700 | built from the G650ER spec | cabin 3.07 m longer, ten windows a side, bigger wing and engines |

**Keeping them light:** window frames are rings between the window outline and its cut-out
(sampled in the same directions), not split-up flat patches; the windshield's cut-out hugs the
panes; rows along the straight cabin tube are 28 cm apart (nose rows 8 cm, so the cheatline
follows the curve without blotches); window edges at nearly the same height share grid
columns. `KIT_STATS=<id> node scripts/build-models.mjs <id>` prints the vertex count of each
section (and any single part over 3,000) and stops. The kit jets now range from 33,000
(Phenom 100) to 88,000 vertices (Global 8000); the first Global was 204,000 and 11 MB.

## Ground handling and suspension (test copy)

- **Shock absorbers** (`PlaneView.update`): on the ground a sudden step in the ground height
  is taken up by the legs: the body keeps its height and settles on a damped spring (8 cm of
  stroke), the wheel nodes move the other way so they stay on the ground, and on touchdown the
  legs take the sink rate. The spring is stepped implicitly so it cannot ring on slow frames
  (an explicit version did, at one frame a second in headless tests).
- **Google / ion runways** (`Flight.groundHeightAt`): the playne rides the runway's surveyed
  slope plus the scan's offset from it, taken as the middle of the last five readings and
  followed briskly. Measured at TRI in Google mode: raw readings jump by up to 0.5 m between
  frames, and the scan drifts 1.3 m from the published slope along the runway.
- **Clouds, trees and buildings** are billboards with `alignedAxis` set to the local up, so
  they tilt with the horizon when the playne banks (they used to stay level with the screen).

## Stunt biplane (`s2b`, Test3, Jan 2027)

Modelled on the Pitts S-2B flown alone from the rear seat, with open cockpits and a color scheme of our own (no maker's or team's marks).

- **Files**: model `scripts/next/s2b.mjs` and its painter; rig `src/next/rig-s2b.ts`; flying `src/sim/biplane.ts` (its own model: real angles of attack, stall, spin, 3 directions instead of heading/pitch/bank, `axes.ts`);
  the co-pilot's demonstrations `src/sim/figures.ts`; recognising and scoring stunts, and the airshow `src/game/stunts.ts`; the game's side `src/game/stuntFlight.ts`; smoke `src/game/smoke.ts` + `src/engine/three/smoke.ts`; the list `src/ui/stuntPanel.ts`;
  live dials `src/next/screens/s2b.ts`.
- **Mind the angles**: the model stands nose-up on its tail wheel (SIT, 11.5 degrees), so level flight is a model pitch of about -11.5. Show `noseOf(s)` (its real nose) and `trackOf(s)` (the way it goes), never `s.pitch` / `s.heading`.
- **Real figures used**: span 6.10 m (lower wing 5.79), length 5.71, propeller 1.93, wheelbase 4.14; empty 1,175 lb, most 1,700; 260 hp; stall 53 kt, cruise 140, never above 184, climb 2,700 ft a minute, +6/-3 g; takeoff run 554 ft at full weight; roll 240
  degrees a second; approach 100/90/85 mph. Measured here (one pilot, light): takeoff run 319 ft, climb 2,390, top speed level 162 kt, stall 53 by design. From: aviataircraft.com, all-aero.com, skytamer.com, skybrary.aero (2757.pdf), two AOPA pilot reports,
  the AAIB's G-ODDS report, planeandpilotmag.com.
- **Easy controls**: half stick is an ordinary turn or climb, the whole stick rolls or loops; let go and it levels itself; it pulls out of any dive at the ground unless the nose is pushed down with Crashes on; it rounds out by itself for landing. **Real controls**: nothing is
  done for the pilot; a spin needs opposite pedal. Keyboard: arrows are half stick, X with them the whole stick (`controls.ctx.gentle`).
- **Checks**: `tests/biplane.test.ts`, `firstTries`, `liveScreens`; `tools/smoke-biplane.cjs` (`SIZE=phone`, `VIEW=cockpit`), `tools/smoke-biplaneways.cjs` (keyboard, controller, map opened upside down, crash).
- `loops` from below 95 kt (110 kt when low) only climb: it would fall out of the top. No spins started below 200 m with easy controls.

## Pitfalls already hit (so you don't hit them again)

- **Wheels all appeared at one spot under the belly.** `asNode` assumes its parts were built
  in model space and moves them back by the pivot. Wheel parts are built around their own
  centre, so give them `translation` directly instead of `asNode`.
- **Letters sunk into the fuselage.** The body narrows toward the top; `xAt` must use the
  letter's own height (`xAt(z, y)`), not one height for the whole line.
- **Seat through the canopy.** The first seat was sized by eye. See recipe step 5.
- **A body panel looked grey from outside.** `sheet()` faces its triangles by the order of the
  points: rows running nose to tail with each ring going right-to-left gives inward faces, and
  the shadow bake then "sees" the cabin interior and darkens the skin. Run the ring the other
  way (the Cessna's `uRing` returns its points reversed).
- **A still frame of a propeller is a frozen blade.** Fast props need a blur disc (`propDisc`).
- **Seat views felt like a camera floating outside** (owner's report on the Cessna). The game
  camera's usual 60-degree view crops a roomy cabin down to sky and nose. A rig can set `fov`
  (degrees across the longer side of the screen); the Cessna uses 85 from both seats, which
  shows the panel, yoke, windshield posts, roof edge and wing as a person in the seat sees
  them. The F-16 keeps 60. `PlaneView.updateCamera` applies it and puts 60 back otherwise.
- **A window's lining opening must stay inside its cut-out.** The lining's opening is drawn a
  little bigger than the window; on the long cockpit windows 12% bigger was past the cut-out's
  margin, the shape turned inside out and covered the glass. It is now capped to the margin.
- **A rectangle in (station, angle) is a poor windshield** on a tapering nose: its lower edge
  climbs steeply rearward and blocks the pilot's view. Use outlines (`polys`) with a level
  lower edge.
- **Compare with real photos, side by side, before calling a model done** (the owner asked for
  this explicitly: "no strange bits"). Wikimedia Commons is allowed on the "playnes" cloud
  environment (commons.wikimedia.org for the search API, upload.wikimedia.org for images; the
  API hands out thumb.wikimedia.org links, rewrite them to upload.wikimedia.org). Measure a
  side-on photo against the real length (grid overlay) for ride height, nose, wing sweep,
  engine and fin positions and window spacing. The Phenom was 34 cm too low and its engines
  and fin 1.5 m and 0.35 m too far back before this check.
- **Outline overlay against a side-on photo** is the quickest way to catch proportion errors:
  render a near-orthographic side view (`eye=80,1.5,-1.3&at=0,1.3,-1.3&fov=7.5`), scale it to
  the photo by overall length, align the wheels, and draw its outline over the photo. It showed
  the Cessna's belly, cowling and tailcone 20 cm too high and its fin too tall and too far back.
- **Joining differently shaped sections:** where a round section (the Cessna's cowling) meets
  a boxy one (its cabin), blend the last stretch of one into the other's exact cross-section;
  butting them together left a gap with sky showing through underneath.
- **One side photo is not enough.** A side-on overlay checks lengths and the top and bottom
  lines, but not the underside: the owner spotted the Latitude's belly (a short pod under the
  wing) from memory of photos. Every kit jet then got a second check against photos from below
  and at low three-quarter angles: belly fairings are long keels from behind the nose wheel into
  the tail cone, and where the belly sweeps up their tail end must follow it (fairing keys take an
  optional top: `[z, half width, bottom, top]`). Check the gear's track and wheelbase against the
  maker's figures too (the Latitude's were 0.45 m off).
- **Fit to photos from every angle, and measure.** Eyeballing one or two photos missed real
  errors that a measurement found at once: the HondaJet's fin far too far back and its body 0.6 m
  long, the Global 8000 4.7 m long, the Falcon 8X and PC-12 spans 1 m and 0.7 m short, most fins
  too far forward. `tools/photofit/` (see its README) cuts the playne out of many Commons photos,
  finds each photo's camera angle, colours where the outlines disagree, and for kit jets tunes
  the spec until the photos agree, keeping to the published dimensions. The corrections sit in a
  spec's `photoFit` list. `node tools/photofit/dims.cjs <ids>` checks span, length and height.
- **Look from straight behind, too.** Even with keel fairings, the owner could still see the
  Latitude's wing trailing edge running across under the belly from behind; on the real jets the
  wing goes into the side of the fairing. The kit now fits the fairing itself (`fairSec` in
  `jet-kit.mjs`): the spec's keys give its rough shape, then over the wing root it is made as
  wide as the fuselage and deep enough that the wing's underside sits inside it; behind the wing
  its depth closes up in step with its width (a smooth sweep up, never a flat wall). The build
  warns `the wing shows under the belly at N points` if any part of the wing hangs below the body
  outside the fairing; `FAIR_DEBUG=<id>` prints the fitted sections.
- **Check in the game, from behind, at phone size, not just in the preview tool.** The owner
  found the Cessna's square cabin frame not meeting the round tailcone, seen from the default
  chase view; the preview's soft lighting hid it. `tailRing()` now blends the tailcone's first
  70 cm from the cabin's exact rear shape into its own.
- **Screens use an unlit material** (`KHR_materials_unlit`, supported by `build-models.mjs`):
  lit with a grey glow they washed out to blank grey squares in the game.
- **Registration letters** are paint-thin solid blocks; thick blocks with gaps between them
  turned into black speckle when seen at an angle.
- **Automatic interior check:** `model-phenom300.mjs` ends by testing every interior part's
  corners against the fuselage cross-section and prints any that poke through the skin. Keep
  it (and copy it into the next cabin model); it found four that renders had missed.
- **Vertex-colour stripes on a coarse grid look saw-toothed.** Draw cheatlines as thin
  ribbons laid on the skin (`ribbon()` in the Phenom builder).
- **All base materials are two-sided.** A loft's end cap is a solid wall from inside (the
  Cessna's tailcone cap was a white wall behind the rear seat). Leave caps off where a cabin
  continues, line the inside, and cut real openings for windows you should see out of.
- **Seat backs leaned forward.** In these models a positive turn about x tips the top toward
  the nose; reclining backs need a negative angle. Check seats from the side before trusting
  the eye position. The owner still found boxes-for-seats odd (and a floating headrest), so the
  Cessna's front seats are now extruded from a side profile (`profileSlab` in
  `model-c172.mjs`): a 17-degree recline, a small lumbar bulge and a headrest that is part of
  the same upholstery. Seat the person against it and put `rig.eye` in their head.
- **Paint looks darker in the game than in the preview tool.** The game's lighting is harsher
  than the preview's. Judge colours from `tools/shot-plane.cjs`, not the preview.
- **The game hid the whole model in cockpit view** (the old flat-panel approach). Anything with
  a `rig.eye` must keep the model shown.
- **`build-models.mjs <id>` still has to write every detailed model's rig**, or
  `src/data/rigs.ts` loses the others. It does; keep it that way when adding models.
- **The local test web server stops** whenever the cloud environment changes (and sometimes
  between long commands). If a tool says "connection refused", start it again:
  `cd <built folder> && setsid nohup python3 -m http.server <port> &`.
- **Headless drawing is slow** (about 1 to 10 frames a second, in software). Use it to check
  that things are right, never to judge smoothness. Wait on conditions, not fixed times.
- **Google mode in the cloud browser** needs the key that is saved on the "playnes" cloud
  environment (added to requests by the network), the browser pointed at the network proxy,
  and the game's website given as the referrer for the whole browser context. All of that is
  already in `tools/diag-google.cjs`; copy from there.

## Test2 Phase 2 (17 Dec 2026)

What's in (all Test2 only; the main game and /test/ are unchanged except where noted):

- **Look tiers** (src/engine/three/look.ts): low on phones, medium on touch tablets, high on
  computers; `?tier=low|medium|high` forces one (and turns off the automatic step-down, which
  drops a tier after 4 x 2 s windows averaging over 45 ms and remembers it in
  `playnes.t2.tierCap`). Medium and high: playne shadow map, sky reflections, bloom, SMAA, 3D
  clouds, water ripples. Low: a blob shadow, painted clouds, no bloom.
- **3D clouds** (src/engine/three/clouds3.ts, @takram/three-clouds 0.7.6, textures in
  public/clouds/, stripped from /test/ by deploy.yml): fair-weather cumulus at ~1,500-2,400 m
  plus a thin veil at 7,500 m; replace the painted clouds while drawing (Scenery
  `setPaintedClouds`). Two traps, both fixed:
  - The clouds' own pass must keep `skipRendering = true`: the haze pass composites them
    (`aerial.overlay/shadow/shadowLength`). With it false they were drawn twice.
  - On the photo map the library's ray march returns NaN for some sky pixels; the clouds'
    history spread them and bloom spread them over the screen (a black picture). The march
    and resolve shaders are patched at load (`guardAgainstNaN`): non-finite outputs become 0.
    Check with `readRenderTargetPixels` on `effect.cloudsPass.currentRenderTarget` (0 NaN).
- **Cruise cloud deck** (CloudDeck3): a 2,000 km sheet at cloud-top height under the camera on
  charter cruises (every tier), lit at 0.62 x ground white so it doesn't blow out.
- **Water** (src/engine/three/terrain.ts, `QuadTerrain.water`): where the cartoon tile shows
  its water colours (also under the photo map), the ground gets Fresnel sky reflection (from
  the sky light probe), a sun glint and, on medium/high, ripples (sines with whole waves per
  1,024 m; the camera's position modulo 1,024 m comes in from world3 so they stay steady).
- **Glow**: threshold 3 x the brightness of white paint facing the sun (min 0.3), and a cap
  pass before it at 5 x (min 1.5). Before, a low winter sun made the whole playne glow.
- **Time of day** (setting `timeOfDay`: midday / sunset / now; shown only when
  `__ENGINE__ === "three"`): engine3 `pickTime`; sunset = today's evening time with the sun 3
  degrees up where the camera is (worked out again every minute or 50 km).
- **Runway lights** (src/game/flight.ts `addRunwayLights`, shared code; only engines with
  `nightLights()`, i.e. Test2): edge lights every 60 m, green across the ends, approach line
  and crossbar; shown when the sun is under 6 degrees. Charters: departure and arrival;
  Free Flight: runways within 40 km, built when dark.
- **Google mode, place names and landmark stars** on every Test2 map (85cb2db).
- **Fixes after the owner's phone test (17 Dec, Google mode at LaGuardia):**
  - *Night was all black.* Moonlight floor (engine3 `MOON`) added to the light on Google's
    photos and the cloud deck, and auto exposure (5.5 up to 5x more in the dark, eased, with
    NaN guards). Night now reads as a moonlit city with glowing runway lights.
  - *Started above the runway / below sea level.* A phone eases the map's detail, so the ground
    it draws can be several metres from the runway heights measured while loading.
    `settleGround()` (behind the loading screen, max 9 s) now also waits until the drawn ground
    under the playne can be read, then sets the playne right on it. googleWorld3
    `sampleHeights` asks for fine pieces while measuring (`measuring`, detail <= 4), accepts a
    reading once loading settles or it holds still 1.5 s, gives up after 15 s.
  - *Runway lights floating in a hump.* `settleRunwayLights()` every 2 s (sets within 15 km):
    reads the drawn ground at about a dozen lights, shifts the set by the middle offset; lights
    within 1.2 km sit on the ground under each. What's left is the coarse drawn ground itself.
  - *Whole-screen black flashes* (not reproduced here in 500+ frames): two guards. The cap
    pass blanks any non-finite pixel before bloom can spread it, and canvas resizes now
    wait until just before the next draw (`resizeWanted`), so a frame is never shown blank
    between a resize and its draw. Needs a check on the phone.
  - "High (computer)" quality on a phone forces the high look (3D clouds and more), which
    pushes Google's detail far down. Automatic is the right setting on phones.
- **After the owner's iPad test (17 Dec, 55 fps walking in Manhattan):**
  - *Map detail slider* (Grown-up settings, Test2 only; setting `mapDetail` 1..5, default 3;
    `World.setMapDetail`). Google: tile detail x [1.5, 1.2, 1, 0.75, 0.55], memory allowance
    x [1, 1, 1, 1.4, 1.8] (`GoogleTiles.setCacheMB`). All Test2 maps: pixels drawn
    (`ThreeEngine.setSharpness`): 1 = at most 0.85 per screen point, 4 = up to 1.25, 5 = up to
    1.5 (normal on phones and iPads is 1, so an iPad drew half its real pixels). The frame-rate
    governor still eases detail and resolution on top.
  - *Sky pulsing while the map loads*: every resolution change resizes the picture buffers,
    which wipes the 3D clouds' frame-to-frame memory, and the governor changed it every
    1.5 s. Now in steps of 0.1 and at most every 4 s; the count shows in the performance
    numbers ("resolution 1.00x (changed N)").
  - *Shadow hopping*: the shadow catcher read the ground once per frame at one spot (a car or a
    kerb in Google's map). Now five spots every 0.25 s, the middle one, eased (look.ts
    `PlayneShadow`).
  - *F-16 camera glitches after takeoff* (phone): the chase camera lifted itself onto each
    rooftop under it in one frame. Now it rises quickly and settles slowly, and never climbs
    onto anything taller than the playne (planeView `camLift`). Not reproduced here on a
    takeoff, so the cause is a best guess.
- **Heights and voices (17 Dec, owner: "starting from different airports often puts me
  underground", "crashes despite not visually colliding", "the device voice in the hangar and
  on charters"):**
  - *Cartoon and photo maps (Test2):* the game used the exact elevation, but the terrain is
    drawn from pieces that are coarse far away (17 to 25 m off on Tri-Cities and Asheville hills),
    so the playne hit hills that weren't drawn and sat under drawn ground. Now
    `QuadTerrain.drawnHeight` (the drawn piece's own grid, split the way its triangles run) is
    the world's `groundHeight` and `drawnGround`. Also fixed a terrain bug: the four smaller
    pieces under a big one were queued by the distance to their middles and the unshown ones
    were forgotten after 10 s, so a 60 km piece (zoom 9) stayed under the playne at Asheville
    forever. Now they share their parent's place in the queue and are kept while wanted,
    pieces under the camera are built first (up to 8 a frame), and pieces within 3 km of the
    camera are at least zoom 14. Asheville: drawn = real ground within 1.2 m out to 8 km.
    `world.debug.terrainZoom(lat, lon)` for test tools.
  - *Google mode:* a runway that couldn't be measured used its published height plus an
    eastern-US sea-level offset (-32 m), about 15 m low in the West (Denver: the playne 14 m
    under the drawn runway), and the runway follow-the-ground correction ignored anything over
    12 m. Now: the offset comes from the nearest measured airport within 400 km
    (`learnGeoid`, also from the ground under the playne at the start), one measured end gives
    the other, and the correction reaches 40 m (spikes are still thrown out by the middle of
    five readings). Airports measured at the start: within 30 km (was 80; each loads map pieces).
  - *Measuring flooded the map:* last session's measuring lowered the detail setting for every
    camera, including the main view (hundreds of pieces queued; nothing drawn for seconds,
    every time the playne neared unmeasured airports). Now only the little measuring cameras
    ask for fine pieces (they claim a bigger screen, `probeRes`).
  - *Device voice:* the service worker served the recordings list stale-while-revalidate, so
    the first launch after lines were reworded used the old list, and every reworded line had
    no recording. Now the list is network-first (sw.js) and fetched with no-store; a line
    missing from it re-fetches the list once before speaking; a slow file gets 10 s (was 6).
    The performance numbers show "device voice Nx, last: why: text" if it still happens.

Test tools used (scratch, not in the repo): Playwright with swiftshader at `?tier=high`,
`window.playnes.startMission({kind:"sandbox", airport})`, settings written to
`playnes.settings.v1` before load (Test2 copies them on first run).

## Photo map (test, 16 Dec 2026)

A map built only from free public data, so it needs no key and costs nothing per flight:
real aerial photos (USDA NAIP, public domain, ~0.6 m, via the USGS National Map image service),
terrain (AWS Terrain Tiles = USGS 3DEP) and 3D buildings (Overture Maps = OpenStreetMap and
others, ODbL; real footprints and heights where known, roof colour from the photo). Two test
patches: Tri-Cities (Kingsport, Bristol, Johnson City; 170k buildings) and New York City
(Manhattan, Brooklyn, Queens, LGA, JFK; 1.16M buildings). Outside the patches the offline
cartoon map carries on; the photos fade into it over 700 m.

- Map source "photo" (`WorldKind` "photo", `createPhotoWorld` in src/world/world.ts,
  src/world/photo.ts). Runways aren't drawn on the patches (the photos show the real ones);
  the ground is flattened under runways with the same code as the offline map
  (src/world/runwayPads.ts). Tall buildings (15 m+) count for crashes.
- Several playable areas: `setPlayableArea(bounds, extraBoxes, extraAirports)`; `areaAt()`
  picks the area for edge warnings and the big map; charters only go to the same area.
- Build, in this order (patches are defined at the top of photo_patches.py):
  1. `python scripts/world/photo_patches.py <out> [TRI NYC]`: photos + terrain (~1 tile/s from
     the USGS server, about 1 hour per patch; resumable). NAIP has no pictures over some open
     water (black): filled with water colour. Bridge towers left in the elevation data are
     knocked down (`despike`).
  2. `python scripts/world/photo_textures.py <out>`: the 5 wall textures (tex/*.jpg).
  3. `python scripts/world/photo_buildings.py <out>`: buildings (TRI ~2 min, NYC ~10 min).
  4. `python scripts/world/photo_trees.py <out>`: tree canopy from the photos (~2 min each).
  5. `python scripts/world/photo_bridges.py <out>`: raised bridge decks (seconds).
  6. Optional, where USGS has a laser scan: `python scripts/world/photo_lidar.py <out> NYC
     NY_NewYorkCity 6` replaces the photo tree squares with laser-scan trees and their real
     heights (treeh.bin.gz). Needs laspy + lazrs; NYC took ~3 min.
  Needs pyarrow, shapely, DracoPy, mapbox_earcut, pillow, numpy, scipy.
- Host: Cloudflare Worker `maps` (https://maps.playnes-relay.workers.dev/, code in maps-host/)
  serving files out of Workers KV bundles (one bundle per photo column / building column;
  ~450 bundles, 550 MB). Upload: `CF_ACCOUNT=<id> python scripts/world/photo_upload.py <out>`
  (sends only changed bundles; free plan = 1,000 KV writes a day, 100,000 reads a day, 1 GB).
  Cloudflare's normal static-asset upload fails through the cloud environment's proxy (401),
  hence KV. Edge copies refresh within an hour of an upload.
- Testing: `node tools/shot-photo.cjs <game-url> <out> name=lat,lon,altM,heading[,airport]`
  (WORLD=photo|google; PHOTOMAPS=<local folder server> to test before uploading). The game also
  takes `?photomaps=<url>`.
- Lifelike buildings (16 Dec 2026, done; scripts/world/photo_shapes.py, photo_textures.py,
  photo_landmarks.py):
  - Real shapes: buildings OSM maps in parts (setbacks, towers, spires: Empire State, Chrysler,
    the Statue of Liberty's pedestal, ~20,000 parts in NYC) are drawn part by part. Mapped roof
    shapes (gabled, hipped, pyramid, dome) are built; detached small houses get a gabled or
    hipped roof when nothing is mapped; rowhouses that share walls keep flat roofs.
  - Walls: 5 made-up repeating textures (glass, office, brick, house siding, industrial), one
    glTF primitive each, picked by type/height/material and tinted by the mapped facade colour
    or a palette (`style()` in photo_shapes.py). Textures are served from tex/ and shared by all
    tiles (Cesium caches them by URL). Roofs keep the photo colour. Buildings take ~2x the data
    they did (NYC 149 MB, TRI 33 MB).
  - Hand-built: the Statue of Liberty's copper figure on the mapped pedestal
    (photo_landmarks.py). The Brooklyn Bridge's stone towers come from the map data.
  - Bridges: every mapped bridge 150 m or longer becomes a raised deck (over water rising with
    length up to 45 m; over land 7 m). Not counted for crashes, so you can fly under them (and,
    unrealistically, through them).
  - Trees: photo_trees.py marks 12 m squares of tree canopy from the photos (rough dark
    texture for leaf-off woods, dark green for summer canopy; no trees on buildings). The game
    stands its baked 3D tree pictures there near the playne (Scenery.propsAt, up to 4 per 46 m
    cell, nearest first within the prop budget); they count for crashes like cartoon trees.
- Roof photos and laser-scan trees (16 Dec 2026):
  - Roofs of buildings under 40 m show the aerial photo itself (the glb points at the photo
    tile, ../img/z/x/y.webp, through EXT_texture_webp; UVs are Web Mercator tile positions, so
    roofs line up with the ground photo). Taller buildings lean in the photos, so their roofs
    keep one colour. Where the photo at a house shows tree tops (greenish), the roof gets a
    plain grey or brown instead of a green picture.
  - Trees in NYC come from the USGS 2017 laser scan (EPT NY_NewYorkCity, read to depth 6:
    points that bounce several times, 2.5 m+ above the ground, outside buildings). Each 12 m
    square stores its tree height (90th percentile, 3-40 m) and the game sizes its trees to it.
    Where the scan has no data, the photo guess stays.
- Cartoon home screen (16 Dec 2026, iPad option 1 below, done): with the Google or photo map
  chosen, the menus, hangar and home screen show a light cartoon world in its own layer; the
  chosen map only draws while flying (its render loop is paused otherwise). Grown-up settings
  "Cartoon map behind the menus" turns it off. tools/smoke-homemap.cjs tests the switching.
- Next if it's a keeper: more patches (each ~200-260 MB of photos), lower-resolution photos for
  the whole country.

Better pictures: what public data can and can't do (owner asked, 16 Dec 2026):
- Google, Apple and Microsoft get real walls from oblique photos (planes photographing
  buildings from an angle) turned into a textured 3D mesh. No free US-wide source of oblique
  photos or textured meshes exists. Counties that buy obliques (EagleView/Pictometry) can't
  share them. Nearmap and Vexcel sell textured 3D meshes and 3D Tiles to businesses and
  governments (enterprise contracts, no public prices; not realistic for a family game).
  Apple's 3D cities only appear inside Apple's own map views and can't be put into our 3D
  world. So Google's tiles stay the only affordable photo-real option.
- Things that would get the free map closer (still "game buildings" up close):
  - Sharper photos: many states and cities publish 6-inch (15 cm) aerial photos free (New
    York State's program covers NYC; Tennessee's needs checking). Sharper roofs and ground.
  - Real roofs: put the aerial photo on each roof instead of one colour.
  - Real roof shapes: NYC's own 3D building model (every building, real roofs) and laser scans
    (USGS 3DEP covers most of the US; NYC's 2017 survey is very dense).
  - Real trees: positions and heights from the same laser scans.
- Tools people suggest (Cesium OSM Buildings, Blosm for Blender, OSM2World, Cityweft, NYC's
  planning-department massing model) all start from the same OpenStreetMap footprints and
  heights the photo map already uses, so they look like what it already does, without wall
  photos.

Discussion with the owner (16 Dec 2026):
- Storage: the finished map lives in the Cloudflare account (Workers KV, ~550 MB). The scripts
  and notes are in the repo. The downloaded source photos (`_raw`, ~1.1 GB) only existed on the
  temporary cloud machine: changing the map means downloading them again (1-2 h, free).
- Quality: about 0.5 m per pixel around the runways, about 1 m in the city cores, about 2 m
  elsewhere (NAIP itself is 0.6 m). WebP quality 76. Buildings are quantised to a few cm;
  terrain is a 15 m grid. Full 0.5-1 m everywhere would make the map 3-4 times bigger.
- Engine: the photo map is drawn by CesiumJS (free, open source; not Cesium ion), but the
  data is standard (Web Mercator tiles, 3D Tiles / glTF, a height grid). three.js +
  3DTilesRendererJS could draw it (and Google's tiles) and might run better on iPads, at the
  cost of a big rewrite. MapLibre is smooth but can't tilt to a level horizon. Stay with Cesium
  for now; three.js is a checklist item for later.
- Making the buildings look real (answered, then done the same day: see "Lifelike buildings"
  above). No free source has real wall photos,
  so fully photo-real buildings like Google's aren't possible from public data. Steps that
  would get close to Microsoft Flight Simulator's generic cities:
  1. Real shapes: use Overture/OSM "building parts" (stepped towers, setbacks, spires, with
     min/max heights) and roof shapes (gabled, hipped, domes), plus NYC's free 3D building
     model (real roof shapes for every building in the city).
  2. Walls with windows: a small set of made-up wall textures (glass office tower, brick
     rowhouse, warehouse, house siding, ...) picked by building type, height and age, tinted
     with OSM colour and material tags where present. Shared textures, so little extra data.
  3. Famous landmarks hand-built like the playnes (Empire State, Chrysler, One World Trade,
     Statue of Liberty, Brooklyn Bridge).
  4. Trees from the free USGS laser scans and land cover; it softens a city a lot.
  Still clearly "game" buildings up close, but much more lifelike from a plane.

## iPad performance options (all of them, 16 Dec 2026)

Why it's hard: the game runs in a web browser (CesiumJS on WebGL), and Google's photo-real 3D
cities are one of the heaviest datasets there is. iPad flight simulators (Infinite Flight,
X-Plane Mobile, Aerofly FS) are native apps with light scenery (satellite photos on terrain,
simple buildings); none stream a scanned 3D city everywhere.

Done already:
- Tile and memory budgets per device; the detail governor (trades distant detail for frame
  rate in busy areas); the tile limiter.
- Detail by height (b6af96b): low down, far tiles get much less detail; high up over big
  cities, everything eases.
- Detail eases with speed (from ~230 kt); trimming of tile branches Cesium keeps; fresh
  copy of the 3D world after a very long trip; fewer ground-height checks when high.
- Graphics quality "Low (older iPad)" in grown-up settings.

Not done (best first; the owner wants to keep realism, so 2 is on hold):
1. DONE 16 Dec 2026 (see "Cartoon home screen" above). Cartoon (or photo-map) home screen and hangar instead of Google's 3D city. The home screen
   circling LaGuardia in Google 3D was choppy on its own; a lighter map there saves the iPad
   while it isn't flying and saves Google charges (each app open and reload counts; see
   docs/PLAN-sharing-and-google-costs.md). Cost: a less impressive home screen. Small job.
2. Satellite map mode: satellite photos on real terrain (Google key or the photo map), flat or
   simple buildings. Much lighter; could be picked automatically on iPads near big cities.
3. Distance cut-off on iPads: stop drawing the 3D city past ~15-20 km and hide the edge in
   haze. Quick, a big saving; low over Manhattan may still not be smooth.
4. Lower drawing resolution when the frame rate drops in Google mode (the cartoon map already
   switches between 1.5x and 1x on tablets, `resolutionScale` in createBasicWorld).
5. The free photo map (public data) as the iPad's default map. Lighter than Google's mesh in
   theory; needs measuring now that its buildings have textures (NYC has 1.16M buildings).
6. three.js instead of CesiumJS (with NASA's 3DTilesRendererJS, which reads Google's tiles
   and ours). Might be smoother; a big rewrite of everything that draws.
7. A native iPad app (how the other simulators get their speed). A rewrite from scratch plus
   the App Store and its yearly fee. Not recommended.

## Google-mode stability (background you need before touching `src/world/`)

Long jet flights used to slow to a crawl. The causes, all inside the map library (Cesium),
and the fixes, all in `src/world/governor.ts`, `tilePruner.ts` and the Google part of
`world.ts`: a per-texture table copied several times a frame (now shared); a ground-height
lookup under the camera every frame (switched off); detail see-sawing near the memory limit
(steadied); and the library never freeing its index of map tiles (now trimmed continuously:
branches unused for 20 seconds and over 20 km away are reset). The owner's own readings after
the fixes: 98 frames a second after 13 minutes on a PC, and an iPhone that used to reload ran
11 minutes and 236 km. **These fixes depend on Cesium 1.146's private internals.** Do not
upgrade Cesium casually, and re-run `tools/diag-google.cjs` if you do.

## Suggested next steps, in order

1. Get the owner's verdict on the F-16 in the test copy (iPad, and Google mode).
2. (Done: the audit's physics items 1 to 3.)
3. (Done: the Cessna 172 and the Phenom 300E.) Next, roll the pattern out to the rest. The
   Phenom's fuselage code (lattice, windows, lining, `refine`, `onSkin`) is the part to lift
   into a shared helper before the second cabin jet; the PC-24 and Citation Latitude are the
   closest relatives.
   `node tools/render-planes.cjs <id>` re-renders just one hangar picture (and always the
   "Meet your playne" picture and its tap spots).
4. Per-type truth from the audit (reversers only where real, F-16 automatic flaps, Chinook
   water landings), then "real stalls" as a grown-up setting. (Done: "Real controls".)
5. (Done: cartoon-map trees and buildings.)
6. When the owner is happy: put the test copy's commit in `.stable-ref` and deploy.


## To-do (updated 18 Nov 2026)

Done (21 Nov): the Falcon 8X, HondaJet, Citation Latitude and PC-24 are fitted to the makers'
dimensioned drawings (outline match: Falcon 0.66 -> 0.80, HondaJet 0.78 -> 0.86, Latitude
0.64 -> 0.84, PC-24 side 0.85 -> 0.89), keeping to the published length and span. The corrections
are each spec's photoFit list. No public three-views were found for the PC-12 NGX (Pilatus's
render is too faint; the 2024 "Just The Facts" line drawing is small), Phenom 100/300E, Praetor
600, Challenger 3500, Global 8000 and G650ER/G700; airport planning manuals are customer-only.
If the owner can supply any of those drawings, add them to tools/photofit/drawings/specs.json.
- PC-24 wingtips done (raked tips, no winglets). Short/unpaved strips dropped: the maps have no
  such strips, and any playne can already land on flat open ground.
- Small fixes done: Falcon 8X tailplane enlarged to the drawing (drawing match 0.81); Challenger
  3500 fin-top fairing enlarged and raised (tailplane.bullet r/len/fwd/dy in jet-kit), checked on
  tail photos. Phenom 300E height left as is: the model's top is 4.92 m against 5.10 m published,
  but a 0.18 m taller tail scored worse on the straight side photos (b000, b006, b009), so the
  photos say the tail is right; the published figure probably includes more strut extension.
- Latitude tailplane: the drawing showed it slightly short, not long. A tuning pass on the
  tailplane alone moved the root 0.2 m aft and grew each side 0.3 m (top-view match 0.904 to
  0.916, overall 0.841 to 0.845), in line with the earlier photo note that it looked short.
- Reset-view stutter: the reset button used to jump the view up to 180 degrees in one frame,
  so the world had to draw a whole new set of tiles at once. It now swings back over 0.3-0.65 s
  (PlaneView.resetLook(true); a slow frame advances the swing at most 1/20 s, so it slows down
  rather than jumps). A blur was not used: it costs GPU time and would make the drop worse on
  iPads. tools/diag-lookreset.cjs measures it (headless has no GPU, so only the swing itself
  can be checked there; frame times need a real device).
- iPad choppiness in Google mode at ~1,500 m (owner's overlay: 35 fps, governor pinned at
  2.6, tile memory 299/300 MB, almost nothing loading): the device was struggling to draw the
  view out to a far horizon. On iPads and phones the governor may now go to 4x coarser and far
  tiles are relaxed more (dynamicScreenSpaceErrorFactor 40 instead of 24). The overlay now
  shows the lowest frame rate and hitches (>50 ms) over the last 10 s, uncapped frame times
  (the old "slowest" was the 95th percentile and capped at 100 ms), processor time per frame
  (much less than the frame time = graphics-chip bound), tiles/triangles/draws drawn and the
  tile-trim time.
- Measured in Google mode in the cloud browser with an iPad-sized view at 1,490 m
  (tools/diag-google-view.cjs): the view itself is light (detail 14: 233 tiles/draws; at the
  governor's old limit, detail 36: 79). But the tile-index trim walked the whole tree in one go
  every 3 s: 27 ms on this fast machine with a 52k tree, so a regular stutter on an iPad with a
  177k tree (which also kept the governor pinned at its coarsest). The trim is now spread over
  frames (TreeTrimmer, at most ~2 ms per frame); a 50 km fast flight showed the tree staying
  at ~6k entries and no step over 5 ms. Next step: the owner's new overlay from the same kind
  of spot.

- Owner feedback (iPad, Google mode): still slow on long flights and in cities, and detail took
  too long to sharpen. Done:
  - Reverted the iPad-only 4x governor limit and stronger far-tile blur (they made it blurrier).
  - Found why detail came back so slowly: (1) steadyTileDetail only sharpened quickly with the
    tile cache under 85% full, but the cache is meant to be full, so on any long flight lost
    detail took 80+ s or never returned; it now waits for ~150 calm frames and then sharpens
    at ~4%/s regardless of fill. (2) setSseKeepingMemoryRelief kept the old level as a floor,
    so every governor sharpening waited on that slow easing; it now keeps the memory relief
    as a ratio. (3) The governor sharpens faster (/1.1 every 2 calm windows after 8 s).
    Confirmed in the speed test: before the fix, "Normal" drew half the tiles it should have.
  - Speed test (grown-up settings, Google mode only; src/game/speedTest.ts): flies a fixed
    loop over Charlotte and measures fps, low fps, hitches, frame and CPU ms, tiles and MB with
    Normal / 80% resolution / 1.5x and 2.5x less detail / no clouds / no FXAA / Normal again.
    The owner's screenshot of the results is the input for tuning the iPad budgets. Headless
    software-drawing numbers (tools/diag-google-view.cjs, Charlotte at 470 m): 80% resolution
    -34% drawing work, FXAA off -20%, detail 21 -24% (28: no further gain), clouds off -4%.
  - Also: place-name labels (Names button, Google mode; public/world/places.json from GeoNames
    via scripts/world/build-places.mjs, credited in settings); Free Flight trip bar hidden with
    no destination, else filling with distance to it; co-pilot captions can no longer stick
    (timeout on each voice line, skip a line cut off while loading); no co-pilot line on the
    sonic boom; crash pop-up with "Start again here" (450 m above the crash site, Chinook 150 m
    in a hover) or the nearest airport.

- Continental US, step 1 (Google / Cesium ion maps). Known-good version before it: branch
  `good-2026-11-27` (commit cacf95c).
  - Airports: src/data/usAirports.json, 424 airline airports in the lower 48 (large, or medium
    with scheduled service, paved runway of 4,500 ft or more; longest runway used), built by
    scripts/world/build-airports.mjs from OurAirports CSVs (public domain). Spoken names: an
    override table for the big ones, else the town (state added where towns clash). The 12
    hand-made airports (CORE_AIRPORTS) win over imported ones with the same code and keep the
    recorded voice lines; the rest use the device's voice for their names.
  - `AIRPORTS` is now the playable set, updated in place by setPlayableArea(): all of them in
    Google / Cesium ion, only those inside the offline map in the cartoon / basic worlds (adds
    AGS, FAY, FLO, LYH, PDK, USA there). `ALL_AIRPORTS` has everything; airportByCode searches
    both. A saved Free Flight outside the offline map is hidden (not deleted) in that mode.
  - Free Flight start measures runway heights only within 80 km in Google / ion (measuring all
    424 would load the 3D map at every airport); refreshNearbyRunways() measures the others as
    the playne comes within 60 km. groundHeightAt skips far runways cheaply.
  - The edge turn-back uses the offline map's box, or (3D map) the lower 48 plus a few degrees.
  - Free Flight picker: with more than 30 airports, the 15 nearest, a search box and a state list.
    Charters: two home-region airports in turn plus one more from the rest of the country.
  - Big map: pans (drag), zooms (+/−, pinch, wheel), opens on the playne (~700 km across) in the
    3D map or on the whole offline area; zoomed out it shows only the big airports.
  - Map pictures: public/world/tiles z4-8 for the whole lower 48 (scripts/world/build_conus_tiles.py,
    ~1,450 tiles, ~15 MB; drier West, plains farmland, mountain forests; the Southeast's own
    tiles untouched). The minimap and big map draw the nearest coarser tile, enlarged, wherever
    a detailed one doesn't exist. Not part of "Save for offline" (that stays the Southeast).
  - Town names: public/world/places.json now covers the lower 48 (16,078 places, ~270 KB gzip).
- Continental US, step 2 (not started): the offline cartoon world for the whole country (terrain
  in ~1 degree chunks loaded as you fly, lower detail away from home, offline download of a home
  region only). Later: recorded voice lines for the new airport names, buildings at more airports.

- iPad speed test 1 (owner, version a9f22b0, 11" iPad, drawing 1180x688): 57-60 fps with any
  setting while tile memory was under its limit; once it reached 300 MB (test 5 onward),
  38-44 fps with hitches whatever the setting ("Normal again" 44 vs 58 at the start). cpu 3-5 ms
  per frame throughout. Changes: pre-loading neighbour tiles (loadSiblings) is now off while
  tile memory is over 95% full (back on under 85%): at the limit Cesium unloads every tile not
  drawn this frame, so pre-loaded neighbours were being loaded and thrown out over and over.
  iPad tile budget 300 -> 256 MB (+64 overflow). Speed test v2 fills the memory first and
  compares settings with it full, including the old pre-loading and a 200 MB budget.

- iPad speed test 2 (version d426dfd): the frame rate follows the number of tiles on screen,
  not memory: 158 tiles 60 fps, 193-210 56-58, 270 46-49, 309 41-45 (memory was already full
  in the first, smooth, test). Pre-loading off helped a little (46 vs 41). The frame governor
  never acted (it waits for 24 ms+ frames; these were 20-25 ms). New: TileLimiter
  (governor.ts) eases detail when more than DetailBudget.maxTiles are drawn (tablet 230, phone
  170, low quality 150, computers off) and sharpens back with room; overlay shows "tiles×".
  Speed test v3 compares fixed detail with the automatic detail, memory full.

- iPad speed test 3 (version 925d4ca): automatic 60 fps (176 tiles) vs fixed 48 (213) and 43
  (271), but the owner saw lots of flicker, and "FULL: automatic" dropped to 87 tiles (both the
  tile limit and the frame governor easing at once), then back to 205. Fixed detail at 213 tiles
  ran 48 fps here vs 58 before (device varies run to run). Now: tile limit adjusts at most every
  4 s in 6% steps, sharpens only after 10 s of room (4% steps), budget 200 (tablet) / 150
  (phone) / 130 (low); with a tile limit the frame governor only counts frames over 32 ms.

- iPad speed test 4 (version 8088622, calmer tile limit): automatic 49-59 fps at 182-215 tiles
  vs fixed 43 at 272; the owner still saw lots of flicker and sudden snaps to better detail
  while tiles loaded. Now: Cesium's skipLevelOfDetail off (it jumped blurry -> sharp and drew
  parent and child levels mixed while children loaded) and progressiveResolutionHeightFraction
  0 (no quick low-res pass that gets swapped again); tablet tile budget 175 (60 fps at 176-182),
  phone 135. Speed test v4 has a phase with the old skipping back on, to compare by eye.

- iPad speed test 5 (version 0ba5816, skipping off): no major flicker seen. Owner asked to keep
  the tiles nearest the playne detailed (sharper tiles popping in close by are distracting, far
  ones much less). The tile limit now raises only the far relief (dynamicScreenSpaceErrorFactor
  24 -> up to 160; near detail stays at the base level). Over Charlotte: far 24 -> 60 halved
  the tiles (148 -> 77), detail 14 -> 21 everywhere only got to 93 and softened the near ground.
  Overlay shows "far N". Speed test v5 compares it.

- iPad speed test 6 (version 064643f, far-only easing): automatic 60 fps at 132 tiles before the
  memory filled, but with it full only 212 tiles / 45 fps (looking across downtown most tiles
  are near), and the limiter took ~50 s to reach full far relief. Now: far steps of 15% (full
  far relief in ~20 s), then, only if still over budget, the whole view eases up to 1.5x in 6%
  steps (TileLimiter scale 2-3 -> nearRelief). Overlay shows "far N  near×K".

- Owner: Free Flight out of LaGuardia was very slow; taxiing the F-16 and turning registered a
  crash. Crash cause: the rough-ground check (rolling >20 kt off the runway) used the offline
  map's data, which reports water everywhere outside its area, so any roll off a runway in the
  rest of the country was a crash (and taxiways in the Southeast could trip the slope test).
  Now: fieldOk uses that data only inside its area; airportGrounds() (within ~900 m of a runway
  end / 1.3 km to the side) is never rough ground; a gentle landing on an airport's other runway
  or a taxiway counts as a landing there (only the longest runway is modelled). Checked: F-16
  rolling and turning at ~30 kt, 300 m off the LGA runway, 25 s, no crash.
- Speed test v6 starts on the LGA runway (fixed and automatic) and then loops over Queens and
  Midtown. Headless: ~350 tiles and 313 MB on the LGA runway at fixed detail (vs ~210 over
  Charlotte), which is why LaGuardia was slow.

- Owner: a charter out of JFK was very slow. The cruise above the clouds hides the ground, so it
  is takeoff and climb-out over New York (as at LaGuardia): ~2x the tile budget at ground level,
  and the tile limit only went to 1.5x less detail and took about a minute to get there. Now:
  steps grow with the excess (far relief 8-30% a step, then whole view 5-15%), and the last
  resort goes to 2x less detail (TileLimiter max 4).

- iPad speed test 7 (LGA, version 60557a0): automatic 59-60 fps everywhere (LGA runway 170 tiles,
  over New York 70, memory full 103) vs fixed 48-55 (229-358 tiles). Over New York automatic
  was too coarse (70 tiles): the limit had kept easing during the fixed-detail phases, and it
  sharpens slowly. Now the limit pauses while the speed test forces a fixed detail, and with
  lots of room (under half the budget) it sharpens after 6 s in 12% steps (else 10 s, 4%).
  iPad tuning is essentially done.

- Owner: real flights out of LaGuardia and JFK->LGA were very slow even though speed test 7
  showed 60 fps. The test flattered it: its automatic phases started already eased (the limit
  had worked during the fixed phases), while a real flight starts at full detail and took ~30 s
  to ease down in New York (and takeoff streams sharp near tiles fast). Now: iPads/phones start
  each Google flight with far tiles eased (TileLimiter start 1.6; sharpens within seconds with
  room); far over budget (1.5x+) it acts every 2 s (full far relief in ~8 s); ground-height
  reads (each a pick render plus a GPU sync) drop to every 45 frames while parked or barely
  moving, for the physics and the camera. Overlay adds "ground reads N/s". Note: the tileset's
  _statistics holds the LAST pass (a ground read is a pass), so the overlay can show a pick
  pass's tiny count; the limiter reads in postRender, after the render pass, so it is fine.

- Owner asked not to give up realism (no satellite mode yet) and to use altitude: less far
  detail when low, ease dense areas as you climb. Found: Cesium's dynamic screen-space error
  measures height against the tileset's bounding volume, the Earth for Google's map, so it was
  the same at 30 m and 3,000 m. Now on iPads/phones (Google mode) the camera's height above the
  nearest airport drives: far relief +40 at the ground fading to 0 by 1,500 m, distance-easing
  density 6e-4 at the ground fading to 2e-4 by 800 m (starts ~1 km out instead of ~4), and the
  whole-view detail x1 below 500 m rising to x1.6 by 2,500 m; the tile limit stays on top.
  Overlay shows "height N m×K". Checked headless: runway far 64, 600 m far 48 ×1.03, 2,000 m
  far 24 ×1.45; home-screen orbit included.

Still to do: see the checklist under "Start here" at the top.
