# Review of the lessons and charters (26 Dec 2026, Test3 build 6e0a4ce)

**All ten bugs and the ideas were done the same day** (owner: "Let's address the issues and improvements"): see "What was done"
at the end. What follows first is the review as it was written.

A review only: nothing was changed. Asked for by the owner: "review all the tutorial and charter flights for function,
possible bugs, and improvement suggestions. Test in cartoon and google modes."

**How it was tested.** (1) The game's own `FlightSession` flown without drawing: 1,272 hands-off charters from all 424 airports
(Cessna, Phenom 100, G700) over real ground heights, runway ends measured as the Google map does; all playnes on seven routes; the cartoon map's 18
airports, every lesson; pretend pilots (solo, no input, wrong turns, off the runway). (2) Real flights in the browser, both maps,
with a picture at each stage: cartoon l2-l5 and five charters (one at Night) from start to finish, one solo charter up to its go-around; Google l2-l5 and five charters.
Night is easy to see (rings, runway lights). No page errors. Not tested on a real iPad.

**Result.** Lessons: all complete, both maps. Charters: 1,227 of 1,272 (96.5 %) end properly on the runway; 45 don't.

## Bugs, worst first
1. **Floating off a downhill runway** (`flight.ts` "approach", `assist.ts` flare). The flare sinks at 0.55 m/s at least, a runway going down 1 % falls
   away as fast. Past the aiming point the co-pilot holds the height of the runway's START, so if the far end is lower it levels off and flies on for miles (LAS 8L: 23 km), or for ever.
   16 touched down past the end, 15 rolled off it, 8 never landed. Of runways dropping more than 15 m, 21 of 69 landings went wrong (46 of 848 runway ends). Cartoon map: TRI to USA in the G700.
   The go-around rule needs 30 m of height, so it never fires here. With co-pilot level 1 (the default) up and down on the stick do nothing, so the player can't save it.
2. **Any touchdown on approach counts as the landing** (`onTouchdown`): hillside, houses past the end, 60 m beside the runway; wheels up too. Stars, wings and the passport stamp are paid.
3. **Approaches through mountains** (`startApproach`: always 3 degrees, straight in, nearest end): EGE 7, ASE 33, TKF 29 (jets), SMN 35 (G700). At Eagle the approach starts inside the mountain.
4. **Google map, runway not measured within 15 s** (`start()`): falls back to `GEOID_GUESS` (-32 m, right for the East). Free Flight was cured of this (`fallbackHeight`, measuring again on the way);
   lessons and charters were not. The jets then hit the runway at 600-750 ft/min at its very start (browser: LAS 707, simulation of the same 708; PVU 742; Denver in the simulation only).
   How often the measuring is too late on a real iPad isn't known: the test computer draws slowly.
5. **Big jets, short runways**: the G700 needs more than the runway at 60 airports and runs on over the grass; the charter board offers those trips (57 of 1,272 cards).
6. **No way back when you wander off**: circling in the climb, on the approach or in the turning lesson never ends the flight, never brings you back.
7. **Gear and flaps prompts too short**: their 9 s starts when the approach starts, not when the line is spoken. "Gear down!" is heard about 4 s before the co-pilot does it, partly behind the white screen.
   On Google the approach is already being flown while the screen stays white for the map (up to 5 s).
8. **Lesson 1**: the keyboard can't find the parts (touch, mouse and controller can); leaving right after the last part still pops up its result card.
9. **Charter board**: a card tapped earlier starts with one tap later (only its highlight is cleared); 6-seat playnes (Phenom 100, HondaJet) always show the same passengers twice;
   far from the Southeast, two of the three trips always go back there (Los Angeles, Denver, Seattle).
10. **"Fly again"** opens the board or the school, not the same flight.

## Looks and feel
- The cruise clouds are a flat beige sheet in Test3. Landmark moments show a blur: 10 s, straight down, from up to 45,000 ft (the G700 climbs to FL450 for 79 miles). Only the Southeast has landmarks.
- The climb turn starts about 10 s after lift-off, 130 ft up in the Cessna. The first rings stand partly in the ground (every G700, most others).
- The co-pilot's words cover the "above ground" figure. Lessons show "TRI to TRI" progress.
- Nose up/down marks on the stick, though it only steers left and right on guided flights. Hints say "tap" and "tilt" whatever is used to fly.

## What was done (26 Dec 2026)
Shared by every copy, but the cloud sea is Test3 only.
1. *Landings* follow the ground really under the wheels (runways that slope, dip or hump), and the flare sinks relative to it (`Guidance.groundVs`).
2. *Only a touch on the runway with the wheels down is a landing*; anything else bounces into a go-around.
3. *Hills*: `src/data/hills.ts` (made by `scripts/world/hills.py`, 137 airports, loaded when a flight starts) and `src/game/flightPlan.ts`: the clearer end, a shorter
   or steeper approach (up to 5.5 degrees; the lights beside the runway follow it), a climb planned round the hills with no turn below 400 ft.
4. *Sea level* on the streamed maps is worked out for each place (`src/data/geoid.ts`), and the runway is measured again on the way.
5. *Runway length*: `runwayNeeded`; the board offers only runways that fit, and lends another playne if the airport you're at is too short.
6. *Lost players*: off to the side, too far along, away too long: around again; the third time the co-pilot lands it. Lost in the climb: on to the cruise. Turning lesson: put back.
7. *Prompts* count from the end of the spoken line; the approach waits behind the white screen.
8-10. Lesson 1 by keyboard, no late card; board: near / middle / far, different passengers, only the last tapped card is armed; "Fly again" is the same flight, "Next flight" the board.
*Ideas*: 77 landmarks across the country with a low fly-by (`startFlyby`), passengers (14 kinds), cruise height by length of trip, a sea of clouds with depth (`cloudSea.ts`), lessons 6 (climbing and
descending) and 7 (going around; extra, not needed for the wings), clearer screen, phone layout.
Tests: `tests/guidedFlights.test.ts` flies whole lessons and charters without drawing (players who do nothing, or turn left all the way); `tests/flightPlan.test.ts`.

## Tools
The simulator is now `tests/guidedFlights.test.ts`, over made-up ground; the big run used the public elevation tiles.
