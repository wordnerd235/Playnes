# Plan: Test2, Playnes on a three.js engine

Status: final plan, 16 Dec 2026. **Waiting for the owner's go-ahead.** The owner will hand the
work to another model; this file is written so that model can follow it step by step.

Owner's answers (16 Dec 2026): Phase 0 first, then decide; same branch with a shared engine
layer; Cesium ion mode left out of Test2. Owner's priorities, in order: **responsive and smooth
on iPads and phones**, then **as much realism as possible**. "Make sure this new engine wows me."

---------------------------------------------------------------------------------------------

## 0. Rules for whoever implements this

- Work only on branch `claude/awesome-pasteur-jvhruw`. Never edit `.stable-ref` (that's the
  main game). The main game and the test copy (`/test/`) keep running on Cesium throughout.
- Don't change flight physics (`src/sim/`), game rules, voices or menus for Test2's sake. Test2
  reuses them as they are. If a shared file must change, every existing test must still pass.
- Public repo: never commit API keys, the Cloudflare account ID or personal details. The Google
  key reaches the browser as today (`VITE_GOOGLE_MAPS_API_KEY` at build time, or the player's
  own key in grown-up settings).
- Before every commit: `npx tsc --noEmit -p .` and `npx vitest run` pass, and for anything
  touching the Cesium side, `node tools/smoke-free.cjs`, `tools/smoke-cabin.cjs` and
  `tools/smoke-homemap.cjs` pass against `npx vite preview` (see docs/HANDOFF.md for usage).
- Commit trailer and deploy commands: as in docs/HANDOFF.md ("Deploying").
- **Frame rates measured in this cloud container mean nothing** (it draws with a software GPU).
  Use the container for correctness, screenshots and CPU timings only. Real speed is measured
  by the owner on the iPad (Phase 0 makes that a one-tap test). Don't claim "faster" without
  the owner's numbers.
- Pin exact library versions (below). Self-host every runtime file (decoders, atmosphere and
  cloud textures): nothing may load from GitHub or other CDNs at runtime.
- Keep `window.playnes` working the same way in Test2 (the test tools drive the game through
  it). Where a tool reaches into Cesium (`world.widget...`), give it an engine-neutral hook
  instead (section 3.4).

## 1. What "done" looks like

Speed (measured by the owner on the iPad, Test2 against today's test copy, same device, same
routes):
- Cartoon map, Tri-Cities: steady 60 fps while flying; no frame over 50 ms after the first 5 s.
- Google map, the speed-test loop (LaGuardia, Queens, Manhattan): at least 1.5x today's average
  frame rate, or the same frame rate with clearly fewer hitches (frames over 50 ms). This is the
  Phase 0 decision rule.
- Controls answer in the next frame; turning the camera never stutters.
- No page reloads from memory pressure on the iPad (Safari silently reloads a page that uses
  too much memory).

Realism ("wow"), Test2 should show, by the end:
- A real atmosphere: sky colour from the sun's position, blue haze that thickens with distance
  (aerial perspective), orange sunsets, a sun disc, stars at night.
- Map tiles that fade in instead of popping, with the ground under the playne loaded first.
- Playnes lit by the sun and the sky, with reflections of the sky in paint and glass, a soft
  shadow on themselves and on the ground under them.
- Water that shines in the sun and reflects the sky (cartoon and photo maps).
- Volumetric clouds on devices fast enough for them; good-looking simple clouds elsewhere.
- Runway and approach lights that glow at dusk, and a sun glare.
- Optional time of day (midday as today, sunset, or "now"), new in Test2.

## 2. Libraries (exact versions; all checked on npm 16 Dec 2026)

| Package | Version | Licence | Used for |
|---|---|---|---|
| three | 0.186.1 (already installed) | MIT | the engine |
| 3d-tiles-renderer | 0.5.5 | Apache-2.0 | Google 3D tiles; photo-map buildings and bridges |
| @takram/three-atmosphere | 0.19.1 | MIT | sky, aerial perspective, sun and sky light, stars |
| @takram/three-clouds | 0.7.6 | MIT | volumetric clouds (fast devices only) |
| postprocessing | 6.39.6 | Zlib | effect chain (needs three < 0.188: don't upgrade three past 0.187) |
| three-mesh-bvh | 0.10.1 | MIT | fast ray casts for ground height on Google tiles (only if needed) |

Use the vanilla (non-React) entry points of the @takram packages. Their React peer
dependencies are optional.

Checked in the packages:
- 3d-tiles-renderer has `GoogleCloudAuthPlugin`, `TilesFadePlugin`, `GLTFExtensionsPlugin`,
  `UnloadTilesPlugin`, `QuantizedMeshPlugin`, `ImageOverlayPlugin` and `TerrariumMeshPlugin`.
- The atmosphere's lookup textures are about 25 MB as .bin files (5.9 MB gzipped for the
  biggest), or they can be computed on the device with `PrecomputedTexturesGenerator`.
- The clouds' textures are about 2.9 MB (shape.bin 2 MB, local_weather.png 0.7 MB).
- Both packages load their textures from media.githubusercontent.com by default. Copy them into
  `public/atmosphere/` and `public/clouds/` and pass our URLs instead.
- takram's own iPad figures for the clouds: 60 fps at "medium" on an iPad Pro M4; 30 fps at
  "low" on a first-generation iPad Pro. So clouds are tiered (section 5.4).

Free nationwide data checked from here:
- AWS Terrain Tiles (Terrarium PNG, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`)
  answers with `Access-Control-Allow-Origin: *`, so the browser can use it. That gives real
  terrain for the whole country outside our own maps.
- USGS aerial photo tiles (`basemap.nationalmap.gov`, USGSImageryOnly) could give a free
  nationwide photo ground. They aren't reachable from this container, so they're unverified:
  the owner must allow the host before anyone can test them. Optional, Phase 4.

## 3. Architecture

### 3.1 One codebase, two engines

```
src/engine/            engine-neutral: types.ts (the Engine interface), geo.ts (WGS84 maths
                       on three's Vector3/Matrix4/Quaternion, float64), tiers.ts
src/engine/cesium/     the Cesium adapter: today's Cesium code moved behind the interface
src/engine/three/      the new engine: renderer.ts, camera.ts, terrain/, google.ts, photo.ts,
                       sky.ts, clouds.ts, water.ts, models.ts, lights.ts, labels.ts,
                       sprites.ts, post.ts, governor hooks
```

- The build picks the engine with `PLAYNES_ENGINE=three|cesium` (vite `define` →
  `__ENGINE__`). Load it with a dynamic `import()`, so the Test2 bundle contains no Cesium and
  the main game contains no three.js world code. three.js itself is already in the main bundle
  for the hangar preview; that stays.
- **Third published copy.** The deploy workflow builds `PLAYNES_TEST=2 PLAYNES_ENGINE=three`
  into `dist-test2`, moved to `dist/test2` (next to `dist/test`).
- `src/testCopy.ts` gets a second prefix: storage keys `playnes-test2.*`, so its saved progress
  is separate.
- Test2 uses the same no-cache service worker as the test copy.
- A small "Test2" badge in the corner, like the test copy's.

### 3.2 Coordinates

- World positions are ECEF metres (WGS84), held in three's `Vector3`/`Matrix4` (float64 in JS).
  three computes model-view matrices on the CPU in float64, so large ECEF numbers are fine as
  long as every mesh's own vertices are small. That means meshes are built relative to their
  tile or model centre; never put raw ECEF numbers into a vertex buffer.
- Google tiles and the atmosphere library both work in ECEF, which is why this choice fits.
- `src/engine/geo.ts` ports the frame maths now done with Cesium: `ecefFromLLH`,
  `llhFromEcef`, `enuFrame(lat, lon)`, and `frameMatrix(lat, lon, alt, heading, pitch, bank,
  scale)` from planeView.ts.
- glTF axes are +Y up, nose +Z, left wing +X (see scripts/build-models.mjs). Cesium converts
  axes when it loads a glTF; three doesn't. So the port must put model points in the same place,
  not just produce the same matrix.
- **Golden test** (vitest, Cesium is installed): for 50 random poses, the nose point (0, 0, 10),
  the left wingtip (5, 0, 0) and the top (0, 3, 0), in glTF coordinates, land at the same ECEF
  spot (within 1 mm) under the old Cesium frame and the new three frame. Same for the avatar
  and cabin frames (`src/avatar/cabin.ts`).

### 3.3 The Engine interface (what the game is allowed to ask for)

Kept small on purpose. Every Cesium call in the game is replaced by one of these.

```ts
interface Engine {
  kind: "cesium" | "three";
  canvas: HTMLCanvasElement;
  onFrame(cb: (dt: number) => void): () => void;      // before drawing (was scene.preUpdate)
  onAfterRender(cb: () => void): () => void;          // was scene.postRender
  setRendering(on: boolean): void;                    // was widget.useDefaultRenderLoop
  camera: {
    set(eyeEcef: Vector3, dir: Vector3, up: Vector3): void;
    setFov(deg: number): void;
    project(ecef: Vector3): { x: number; y: number } | null; // HUD markers
    position(): { lat: number; lon: number; height: number };
  };
  loadModel(url: string, o?: { tint?: string; castShadow?: boolean }): Promise<ModelHandle>;
  lines(): LineSet;             // sky guide
  points(): PointSet;           // PAPI and other lights (glow, size)
  labels(): LabelSet;           // place names, friends' names (an HTML layer in three)
  sprites(atlas): SpriteSet;    // trees, puffy clouds (instanced quads)
  groundPolygons(): PolySet;    // runway pads and markings
}
interface ModelHandle {
  setMatrix(m: Matrix4): void;  // model -> ECEF
  node(name: string): { setMatrix(local: Matrix4): void; show: boolean } | null;
  show: boolean;
  destroy(): void;
}
```

- `World` (src/world/world.ts) keeps its shape, but `widget: CesiumWidget` becomes
  `engine: Engine`.
- Ground-height functions stay as they are: `groundHeight`, `groundHeightDetailed`,
  `sampleHeights`, `groundReady`, `obstacleTop`, plus the photo-map extras.
- Model node semantics: Cesium's `ModelNode.matrix` replaces the node's local transform. The
  three side does the same (`node.matrix = m; node.matrixAutoUpdate = false`).
- Animated node names are listed at the top of scripts/jet-kit.mjs (flapL, gearL, door,
  pilot, canopy, and so on).

### 3.4 Test tools

Add `window.playnes.world.debug`:
- `tilesLoaded(): boolean`
- `camera(): { lat, lon, height, heading, pitch }`
- `setCamera(...)`
- `pendingTiles(): number`

Implement it in both adapters, then change the 22 tool lines that use `world.widget` to use it.
After that, the same tools test both engines (run them with the Test2 build).

### 3.5 The frame loop (where responsiveness is won or lost)

One `requestAnimationFrame` loop, owned by the engine, in this order:
1. read input
2. fixed 1/60 s physics steps (as today)
3. game update (co-pilot, HUD)
4. scenery and labels
5. camera
6. `tiles.update()` for each tileset
7. render

Rules:
- **No allocations in per-frame code.** Keep vectors and matrices in module-level scratch
  variables. Garbage collection pauses are the commonest stutter on iPads.
- **Warm the shaders before the first frame.** While the loading screen is up, add every
  material to the scene and call `renderer.compileAsync(scene, camera)`: the playne, terrain,
  water, sky, lights and post effects. Safari compiles shaders slowly; doing it mid-flight
  causes hitches.
- **Spread tile work across frames.** On phones and iPads, the tile parse queue does at most 1
  job per frame and the download queue 6 jobs (desktop 3 and 10). Let GPU memory of hidden
  tiles go quickly (`UnloadTilesPlugin`). Cap the tile cache's size from `src/world/device.ts`
  (`detailBudget`: tilesCacheMB for phone, tablet and desktop).
- **Ground under the playne first.** Load the tiles under and just ahead of the playne before
  far ones. Use 3d-tiles-renderer's distance-based priority; its API.md lists the options. The
  owner asked for this ("keep the tiles closest to the playne detailed").
- **Fade, don't pop:** `TilesFadePlugin`, 0.3 s.
- **Resolution governor.** Reuse `src/world/governor.ts`. It moves a single scale that drives:
  the pixel ratio (0.6x to full, full capped at 2), then tile detail (`errorTarget` between 0.85x
  and 2.6x of the budget), then cloud quality. Change in steps, with the same calm periods as
  today, and never in the first 5 s after loading.
- **Menus.** While menus are open, draw at most 30 fps and skip the clouds. Don't draw the
  flying world behind the menus. That's the same idea as today's cartoon home screen; in Test2
  the home screen can simply be the same engine showing the cartoon map.
- **The perf overlay** (grown-up setting) shows the same numbers as today (fps, lowest fps,
  hitches), plus pixel ratio, tile counts, GPU memory, the shader warm-up time, and the time
  per frame spent in tiles, physics and drawing.

### 3.6 Depth (near playne and far horizon in one view)

The view goes from 5 cm (cockpit glass) to 150+ km (the horizon from altitude). Use the first
that works, and decide in Phase 0 by measuring on the owner's iPad:
- **A. Reversed depth.** `new WebGLRenderer({ reversedDepthBuffer: true })` when
  `renderer.capabilities.reversedDepthBuffer` is true (it needs EXT_clip_control). This is the
  best quality and has no speed cost.
- **B. Two passes.** Draw the world with near = 0.5 m, then clear the depth buffer and draw the
  player's own playne (and cabin) with near = 0.03 m. Cheap, and flight sims commonly do it.
  The downside: nothing in the world can hide the player's own playne, which is fine in practice.
- **C. Logarithmic depth** (`logarithmicDepthBuffer: true`). Works everywhere, but it writes
  depth from the fragment shader, which switches off the iPad GPU's hidden-surface removal.
  Measure it before choosing it.

The takram atmosphere supports logarithmic and reversed depth; check its docs for the flag.

## 4. Maps in Test2

### 4.1 Terrain engine (`src/engine/three/terrain/`)

Write our own quadtree terrain, not a plugin. The drawn ground must match the physics' ground
exactly, including the flattened runway pads (`RunwayPads` inside `CartoonData.terrainHeight`).
Our own terrain can call the same height function.

- Tiles follow Web Mercator z/x/y, the same scheme as our map pictures.
- Each tile is a 33x33 grid (65x65 for the 4 nearest tiles), with vertices relative to the
  tile's centre in ECEF, skirts against cracks, and normals from the heights.
- Detail by screen-space error, with a tile budget per device class. Build meshes in a Web
  Worker from height arrays: heights in, Float32Array vertices out, never on the main thread.
- One shared material: the map picture, a water mask channel, and slope-based shading so
  hills read even under flat light.
- Height functions:
  - Cartoon map: `CartoonData.terrainHeight` (move CartoonData's Cesium-free parts into
    `src/world/cartoonData.ts` so Test2 can import them without Cesium).
  - Photo map: `PhotoPatches` heights (same split, `photoData.ts`).
  - Outside both: AWS Terrarium tiles, decoded once per tile into a height array (cached), with
    our cartoon "basic" map pictures. Offline the same rule as today applies: only the bundled
    cartoon area.
- Map pictures:
  - Cartoon: `public/world/tiles/{z}/{x}/{y}` at z4 to z15. Check XYZ against TMS and the file
    extension in `CartoonData.imageryProvider()`.
  - Photo map: `https://maps.playnes-relay.workers.dev/<CODE>/img/{z}/{x}/{y}.webp`.
  - Out of area: the Natural Earth pictures Cesium ships (copy
    `node_modules/cesium/Build/Cesium/Assets/Textures/NaturalEarthII` into `public/`).

### 4.2 Photo map extras

- Buildings and bridges: their `tileset.json` (with `?v=`) loaded with 3d-tiles-renderer plus
  `GLTFExtensionsPlugin` (Draco; copy three's Draco decoder to `public/draco/`). three's
  GLTFLoader reads `EXT_texture_webp`, which the roof photos need.
- Trees: the same tree squares and heights (`treeAt`), drawn as instanced, camera-facing quads
  using the baked tree pictures (`src/data/propSprites.ts`). Lit by sky light, fading out with
  distance, same budget rules as `Scenery`.

### 4.3 Google

- `TilesRenderer` with plugins:
  - `GoogleCloudAuthPlugin({ apiToken, autoRefreshToken: true, useRecommendedSettings: true })`
  - `TilesFadePlugin`
  - `GLTFExtensionsPlugin` (Draco)
  - `UnloadTilesPlugin`
- Tile detail and cache from `detailBudget()`; the governor as in 3.5.
- **Attribution is required by Google's terms:**
  - Show the Google logo bottom-left. Use the image Cesium uses for these tiles, copied from
    `node_modules/cesium/Build/Cesium/Assets/Images/`; check which one
    `createGooglePhotorealistic3DTileset` credits.
  - Show the data credits from `tiles.getAttributions()`, updated as you fly.
  - Never save tiles (no offline Google, same as today).
- Ground height:
  - First choice: a ray straight down through the loaded tiles (3d-tiles-renderer supports
    three's `Raycaster`, with `firstHitOnly`).
  - If one ray costs over 1 ms on the iPad, build `three-mesh-bvh` bounds trees, but only for
    tiles within 2 km of the playne, when they load.
  - Keep today's rules for walking (`groundHeightDetailed`) and the safety fallbacks
    (`src/world/safety.ts`).
- Lighting: Google tiles have the sun baked into their photos. Use the atmosphere's
  post-process mode with the albedo adjustment its README describes. Haze and sky colour then
  match the rest of the scene without lighting the photos twice.
- Place names (Google mode today, all maps in Test2): `src/world/places.ts` data, drawn by the
  HTML label layer.

## 5. Making it look real (and keeping it fast)

### 5.1 Quality tiers

Pick a tier from the device class (`deviceClass()`), then correct it from the measured frame
times in the first 20 s of the first flight. Remember the result per device in localStorage,
and let grown-up settings override it. Tiers can only step down automatically, not up.

| | Low (phones, older iPads) | Medium (recent iPads) | High (M-series iPads, computers) |
|---|---|---|---|
| Sky + aerial perspective | yes, half-res | yes | yes |
| Playne shadow | blob under the playne | 1024 shadow map around the playne | 2048, soft |
| Sky reflections (env map) | rebuilt every 30 s | every 10 s | every 5 s |
| Clouds | simple layer + puffy sprites | volumetric "low", temporal upscaling | volumetric "medium" |
| Water | sky colour + sun glint | + animated ripples | + ripples and Fresnel |
| Post | tone mapping + FXAA | + SMAA, light bloom | + SMAA, bloom, sun glare |
| Pixel ratio cap | 1.0 | 1.5 | 2.0 |

### 5.2 Sky, sun and light (`sky.ts`)

- `@takram/three-atmosphere`:
  - `SkyMaterial` for the sky.
  - `AerialPerspectiveEffect` for haze and post-process lighting of the maps.
  - `SunDirectionalLight` + `SkyLightProbe` for lit objects (playnes, avatars, runway
    furniture).
  - `StarsMaterial` at night.
- Lookup textures: try `PrecomputedTexturesGenerator` on the device first (no download). Time
  it in Phase 0. If it's over 1.5 s on the iPad, ship the .bin files gzipped in
  `public/atmosphere/` and load them with `PrecomputedTexturesLoader`.
- Sun position:
  - Default: today's look (17:00 UTC on today's date, "a pleasant midday sun over the eastern
    US", src/world/world.ts).
  - New grown-up setting in Test2: "Time of day: Midday / Sunset / Now". "Now" uses the device
    clock and the playne's position.
  - Night needs runway lights (5.6) to be playable; keep night behind the setting until those
    exist.
- Environment map: render the sky into a small cube map, prefilter it with PMREM, and use it as
  `scene.environment`, so paint and glass reflect the sky. Rebuild it per tier (table above), or
  when the sun moves more than 2 degrees.
- Tone mapping: AgX (postprocessing's ToneMappingEffect), exposure tuned so midday matches
  today's brightness.

### 5.3 Playnes and avatars

- Load the GLBs as they are (they're three.js-made glTF files). Keep the baked shadows
  (`aoStrength`) the models already have.
- Materials stay `MeshStandardMaterial`. Raise `envMapIntensity` on paint (0.6) and glass (1.0)
  so reflections show. Check that the cockpit display textures stay unlit (emissive).
- Shadow: one directional shadow map fitted tightly around the player's playne (and avatar),
  following it, so the playne shadows itself and the ground under it (cartoon and photo
  terrain). Low tier: a soft blob texture on the ground under the playne. That's cheap, and it
  helps a lot when judging height while landing.
- Moving parts, doors, the pilot and the cabin: same node names, same code paths via
  `ModelHandle.node()`.

### 5.4 Clouds (`clouds.ts`)

- High and medium tiers: `@takram/three-clouds` `CloudsEffect`, with:
  - quality preset per tier, temporal upscaling on
  - coverage from today's cloud settings
  - layers at today's heights (the cruise layer as in `src/world/clouds.ts`)
- If frame times stay over budget for 3 s, the governor steps clouds down a preset, then to the
  simple clouds.
- Low tier and fallback: a scrolling cloud layer (a textured shell at the cruise layer's height)
  plus the puffy sprite clouds of today's `Scenery`, lit by the sun's colour.
- Flying through a cloud: a short white fade, as today.

### 5.5 Water (`water.ts`)

- Cartoon and photo maps: the terrain material's water mask drives water shading:
  - the sky's reflection colour (from the env map) with Fresnel
  - a sun glint (specular from the sun direction)
  - ripples on medium and high: two scrolling normal maps
- Google: none (water is baked into the photos).

### 5.6 Lights and glow (`lights.ts`)

- Runway edge lights, approach lights and PAPI as instanced point sprites. Brightness follows
  the sun's height: invisible at midday, glowing at dusk.
- The playne's beacon, strobes and nav lights, the same way.
- Bloom (medium and high) only on these lights and on the sun's glint.

### 5.7 Labels and sprites

- Place names and friends' names: one absolutely positioned HTML layer over the canvas. Each
  frame, project the label points, hide those behind the horizon or too far away, and reuse DOM
  nodes (no creating or removing during flight).
- Trees, puffy clouds and other billboards: `InstancedMesh` of quads with one texture atlas
  per kind. Instance buffers are updated only when the set changes.

## 6. Phases

### Phase 0: the measuring test (decision point)

Status (16 Dec 2026): built and deployed; waiting for the owner's iPad numbers. Details and
known gaps in docs/HANDOFF.md (Test2 Phase 0 entry).

Goal: real iPad numbers for three.js against today's game, with as little work as possible.
Nothing in the main game changes.

1. Build plumbing:
   - `PLAYNES_ENGINE` and `PLAYNES_TEST=2` in vite.config.ts and src/testCopy.ts
   - the `test2/` build in `.github/workflows/deploy.yml`
   - the Test2 badge
   - in Test2, `main.ts` loads `src/engine/three/spike.ts` instead of the game
2. Split the Cesium-free parts of `CartoonData` into `src/world/cartoonData.ts`.
   `cartoon.ts` keeps the Cesium providers and re-exports the rest. The main game must behave
   the same; run the smoke tests.
3. `src/engine/geo.ts` and the golden test from 3.2.
4. `spike.ts`:
   - WebGLRenderer with depth option A, B or C (a `?depth=A|B|C` URL switch)
   - the Cessna from `public/models/c172.glb`
   - physics from `src/sim/physics.ts` with today's keyboard/touch controls (`src/input/`)
   - chase and cockpit cameras (port `PlaneView.updateCamera`)
   - the minimal HUD (speed, height) and the perf overlay (3.5)
   - three scenes, picked with `?map=`:
     a. `cartoon`: the quadtree terrain (4.1) at Tri-Cities, cartoon pictures
     b. `google-lga`: Google tiles at LaGuardia (4.3), with fade and attribution
     c. `speedtest`: today's speed-test loop (`src/game/speedTest.ts` route and phases), flown
        automatically, ending with the same results card, so the owner can run it in both
        copies and compare
   - sky and aerial perspective at medium tier, the shader warm-up, no clouds yet
5. Container checks: no console errors; screenshots of each scene; CPU time per frame for
   tiles, physics and terrain building (Chrome performance API).
6. **Owner:** on the iPad, run the speed test in `/test/` and in `/test2/` (same settings), and
   fly a minute at Tri-Cities in each. Send the results cards and screenshots of the perf
   overlay.
7. **Stop and report**, with the numbers against section 1's rule. The owner decides whether to
   continue, and which depth option to keep.

### Phase 1: engine layer and free flight on cartoon and photo maps

**Status: done 16 Dec 2026** (all five steps; see docs/HANDOFF.md → "Done" → "Test2 Phase 1").
Added on top of the plan after the owner's iPhone test: a picture memory budget on touch
devices and the other phone memory cuts (same place in the handoff).

1. `src/engine/types.ts` (3.3). Implement the Cesium adapter by moving today's code behind it:
   - planeView, flight (hoops, PAPI, runway pads), skyGuide, scenery, clouds, places,
     landmarks, buildings, friends, walker, actor, cabin, main.ts's orbit camera
   - after each file: tsc, vitest, smoke tests
   - the main game must look and behave exactly as before; compare screenshots from
     `tools/shot-plane.cjs` and `tools/shot-photo.cjs` before and after
2. `window.playnes.world.debug` (3.4) and the tool changes.
3. The three adapter for the same interface: models, nodes, lines, points, sprites, labels,
   ground polygons.
4. Test2 runs the real game (not the spike):
   - free flight on the cartoon map and the photo map (with buildings, bridges, trees)
   - all 15 playnes and their moving parts
   - chase, cockpit, window and look-around cameras
   - runways, takeoff, landing and crashes
5. Check: `tools/smoke-free.cjs`, `smoke-route.cjs`, `smoke-solo.cjs` and `smoke-fieldtakeoff.cjs`
   pass on Test2.

### Phase 2: the wow

1. Done (17 Dec 2026): quality tiers (5.1) with automatic step-down.
2. Done: sky reflections, the playne's shadow, SMAA and bloom (5.2, 5.3). Tone mapping ended
   up ACES at exposure 5.5 plus a little saturation (AgX looked washed out next to the game).
3. Done: water (5.5), runway lights (5.6; the playne's own beacon and nav lights not yet),
   time-of-day setting (5.2).
4. Done: clouds (5.4), both kinds (see docs/HANDOFF.md, "Test2 Phase 2", for two traps).
5. Done: Google mode in the full game (4.3), with place names on every map.
6. Home screen and hangar on the three engine (the cartoon map, at 30 fps).
7. Check: screenshot set (each map, each tier, midday and sunset, cockpit and chase) for the
   owner, and the speed test again on the iPad.

### Phase 3: everything else

1. Avatars, cabins, doors and stairs, walking on every map (`smoke-cabin`, `smoke-walk`,
   `smoke-doors`, `smoke-board`, `smoke-standup`).
2. Fly with friends (`smoke-multi`, `smoke-share`).
3. Flight School, missions, charters, the tour (`smoke-lessons`, `smoke-tour`, `smoke-route`).
4. Offline download (cartoon only), settings, the speed test card, helicopter and F-16
   specifics (`smoke-heli`, `smoke-spin`).

### Phase 4: comparison and the owner's call

1. Run every tool in `tools/smoke-*.cjs` against Test2; fix what fails.
2. Side-by-side on the iPad: the owner flies the same routes in `/test/` and `/test2/`.
3. Optional extras if the owner wants them:
   - nationwide free photo ground from USGS tiles (needs the host allowed and its terms
     checked)
   - contrails at altitude
   - heat shimmer behind jets (high tier)
   - an experimental WebGPU renderer (three's WebGPURenderer; takram has a WebGPU build)
4. The owner decides: Test2 replaces Cesium in the test copy (and later the main game), or
   stays an experiment. Once one engine is chosen, delete the other adapter.

## 7. Risks and what to do about them

- **Google mode only a little faster** (the tiles themselves are the limit). Phase 0 finds out
  before the big work. Levers if it's close: lower `errorTarget` near the ground only, a hard
  draw distance with haze, fewer parse jobs, pixel ratio 1.0 while turning fast.
- **Atmosphere or clouds too heavy on older iPads.** That's what the tiers are for. Low tier
  must still look good without volumetric clouds.
- **Shader compile hitches in Safari.** The warm-up step (3.5). Keep the number of distinct
  materials small: one terrain material, one water, shared sprite materials.
- **Memory reloads on iOS.** Cache caps from `detailBudget`, `UnloadTilesPlugin`, textures
  released on unload, and the perf overlay's GPU memory figure watched during the speed test.
- **Two engines to maintain.** New features during Phases 1-3 go through the Engine interface,
  so both copies get them. Keep the phases short; decide at Phase 4.
- **Google's terms.** Logo and credits on screen, no saving tiles, the key handled as today.

## 8. Rough size

- Phase 0: about one working session.
- Phase 1: the biggest (moving ~9,300 lines of Cesium code behind the interface without
  breaking the main game, plus the new adapter).
- Phases 2 and 3: each about the size of the avatars work.
- Phase 4: a short session, plus the owner's testing.
