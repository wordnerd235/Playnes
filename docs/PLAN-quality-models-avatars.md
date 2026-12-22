# Quality check, playne models and avatars (22 December 2026)

> 22 Dec 2026: samples approved. The new Cessna 172 and pilot are in Test3 (docs/HANDOFF.md, "Test3").

A read-only review of Test2 at 4c90ebf. Since then (22 Dec, morning): problems 1 to 3 below are
fixed, the rest are on the checklist in `docs/HANDOFF.md`, and the owner asked for the better
playnes and avatars to be started as samples outside the game. The owner added: include the
interiors, and make sure avatars move and sit inside without anything poking through a surface.

## 1. Quality check

Healthy: strict typecheck clean, 207 tests pass, no circular imports, no page errors in 6 flights
in a row, listeners and page nodes flat from flight to flight, messages from friends are checked
field by field (`src/net/session.ts`), no keys found by the patterns searched.

Problems, in the order to fix them:

1. **Memory leak.** Graphics shapes held after flights 1 to 6: 176, 253, 268, 334, 349, 364. A
   repeat flight in the same playne adds about 15 (new playne types add more, on purpose: they are
   cached). Likely cause, from reading: `removeModel` in `engine3.ts` never frees a one-off avatar
   (11 shapes). About 4 of the 15 are not traced. Free only `blob:` models: playnes share theirs.
2. **Lighter clouds show a dot pattern** for the first frames after the view starts. Clean again
   after 60 frames with the camera still. Not measured while turning, or on a real device.
3. **Tail lettering breaks up into specks** seen from behind (Cessna, default camera).
4. **Models are not compressed.** Meshopt trial: c172 1.22 to 0.27 MB, g700 3.94 to 0.83,
   global8000 4.39 to 0.92, ch47 2.74 to 0.54. Not yet compared by eye or tried in the game.
5. **dompurify advisory (high)**, through Cesium. Its code is absent from the Test2 build and
   present in the Cesium build (main game and /test/). Whether the game reaches it is not checked.
6. **No automatic test of the biggest files:** flight.ts (4,104 lines), engine3.ts, screens.ts,
   main.ts, hud.ts. The 22 `tools/smoke*.cjs` browser checks are run by hand only.
7. **flight.ts is too big** (160 methods, about 182 fields). Split after 6, one piece at a time:
   friends and riding along, walking and doors, helicopter, landing and scoring, ground height.
8. **Small tidying:** no linter; tests are not typechecked (4 errors if they are); a few unused
   names (`TIERS`, `destinationLL`, `charterKey`); repeated `clamp` / `DEG` / `el` helpers; the
   Phase 0 test page (`spike.ts`) still ships.

## 2. Playne models

Basis: renders of all 15; real exterior photos were obtained for only three (Cessna, PC-12,
PC-24). The other photo downloads failed. Compare each type with real photos before changing it.

Answer: yes, a lot closer. Overall shapes are recognisable (many were fitted to drawings or
photos); the gap is mostly surface and detail. No model has a texture. Draw parts 27 to 56, triangles 34k to 163k.

Shared work, helps every playne:
- Paint as a texture: real lettering, smooth stripes, a different scheme for each type (no real
  operator's logo). Fixes the broken lettering and stripe ends.
- Fine surface: panel lines, rivets, doors and hatches from a normal map; bare-metal leading
  edges and engine lips; glossier paint; darker tinted glass.
- Shading faults: grey patch around the HondaJet lettering, hard grey bands on fins.
- Parts: landing gear (links, doors, wells), engine fans and exhausts, blended wing and fin
  joins, thinner window frames, smaller beacons and antennas.

Then per type, for example: Cessna window and windshield posts, HondaJet engine and lettering
overlap, F-16 nozzle facets, Chinook skin and window colour.

Paying for it: compress the files, merge parts by material (aim for about 20 to 25), and use a
simple version for far-away friends and the inside when it can't be seen.

Order: one playne first as a sample (side-by-side pictures and a device speed test), owner
approves, then the shared work on all, then type by type. Keep collision, door, seat and eye
positions exactly as they are (`src/data/rigs.ts`).

## 3. Avatars

Now: 11 separate rigid pieces, 11.3k triangles, 11 draws, no textures. Joints are balls and
tubes, the head is enlarged (HEAD_K 1.15), hands are mitts and the face never moves.

Target: one smooth skinned body, 1 to 3 draws, at most 10k triangles near and about 2.5k far, one
shared picture of 1024 px or less. Fewer draws than now; the real cost must be measured.

- **A. Body.** One skinned mesh with natural proportions, neck, two-part spine, hands and feet.
  Start from an openly licensed base body (check the licence first) or model our own. Shapes for
  the existing sizes.
- **B. Face, hair, clothes.** Eyes with lids, brows, nose, lips, skin tone; hair as shaped locks;
  cloth folds, collar, tie and seams from the picture. Every present choice keeps working.
- **C. Movement.** Blended walk, run, stop, turn, sit; feet planted; blinking, breathing, head
  and eyes looking around; hands that grip the yoke.
- **D. Speed.** Near and far versions, face movement only close up, simple version on low
  quality. Four avatars in one place is the test case.

Rules: Test2 only (the Cesium copies keep the present avatar); the look sent to friends stays
readable by older copies; re-measure eye height, hat heights and seat fit in all cabins; free the
memory when an avatar goes (section 1, item 1). Do not store pictures in localStorage.

Order: a still sample in "My pilot" first for the owner to approve the style, then A to D.
