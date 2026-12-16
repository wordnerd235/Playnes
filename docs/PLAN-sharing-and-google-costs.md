# Plan: sharing Playnes with the Google 3D map built in, and capping Google's costs

Written 15 Dec 2026. A plan only: nothing here is built yet.

## Where things stand

- The public site has **no Google key built in**. Each device pastes a key under grown-up
  settings (Map source). Without one, the game uses the offline cartoon map, which covers only
  the Southeast.
- The site can already build a key in: the deploy workflow passes the GitHub secret
  `GOOGLE_MAPS_API_KEY` to the build as `VITE_GOOGLE_MAPS_API_KEY` (src/game/settings.ts
  `googleKey()`). The secret isn't set today.
- If Google refuses (bad key, quota used up), the game falls back to the cartoon map and shows
  Google's reason in grown-up settings (src/main.ts `loadWorld()`).

## What Google charges for

Google bills Photorealistic 3D Tiles per **root tileset request**. Each root request opens a
session of up to 3 hours, and the tiles loaded during that session are not billed separately.
(Google's pricing table and two independent guides agreed on this in Dec 2026. Check the live
pricing page before relying on it, because Google changes prices.)

- The first **1,000 root requests a month are free**. After that it's **$6 per 1,000**, so about
  half a cent each, getting cheaper at much higher volumes.
- In Playnes, a root request happens:
  - each time the app opens or reloads (the home screen already shows the Google map);
  - each time you switch map source;
  - on long flights, about every 400 km on an iPad or phone (600 km on a computer), when the
    map starts fresh to free memory.

  Each device counts separately, so a 4-player group flight is 4 requests.

| Who plays | Opens per month (rough) | Cost per month |
|---|---|---|
| Our family | 100-300 | $0 (inside the free 1,000) |
| 10 families, a few opens a day each | 1,000-3,000 | $0-12 |
| 100 players, twice a day | ~6,000 | ~$30 |
| A link that spreads, or a stolen key used elsewhere | unlimited | **unlimited, unless capped** |

The risk isn't normal play; it's a key that anyone can take and use without limit. So the plan
has two halves: decide who can use the key, and put a hard ceiling on it that no amount of use
can get past.

## Part 1: who gets the Google map

### Option A: build the key into the site (simplest)
Set the GitHub secret. Everyone who opens the site gets the Google map with no setup.
- The key restriction to our website stops other websites from using it. It doesn't stop
  someone who copies the key out of the page and uses it from a script that pretends to be our
  site.
- Anyone the link reaches uses our allowance.
- Fine for a short test with a few people, **only with Part 2's hard ceiling in place**.

### Option B: the relay hands out the key, with invite codes (recommended)
The key is not in the site at all. The Cloudflare relay we already run for multiplayer keeps it
as a Worker secret.
1. Grown-up settings get an "Invite code" box, e.g. `SMITH-FAMILY-7Q`. One code per family; it
   is stored on the device.
2. When the game wants the Google map, it asks the relay with that code. The relay checks the
   code is on our list and that today's and this month's counts are under our limits.
3. If so, it hands the key back for this launch and counts one session (per code and in
   total). If not, it answers "resting", and the game uses the cartoon map with a friendly
   note: "The 3D map is resting until tomorrow. Flying the cartoon map today!"

Why this helps:
- Random visitors and anyone who finds the link never see the key.
- We can turn off one family's code without affecting the others.
- We get usage numbers per family.
- The relay's limit kicks in before Google's, so players see a friendly message instead of an
  error.

Limits of this option:
- A family that has a code could still copy the key out of their browser. Part 2's ceiling
  still covers that.
- About a day of work: relay endpoint and counters, settings box, game wiring, tests.

### Option C: send every map tile through our relay (not recommended)
The key would never leave Cloudflare. But a single flight loads thousands of tiles, which would
outgrow Cloudflare's free plan quickly. Google's terms on proxying and caching its tiles would
also need checking. That's a lot of cost and risk for a little more protection than B.

## Part 2: hard ceilings (do these whatever we pick)

1. **A dedicated Google Cloud project for Playnes** (if the key isn't already in its own), so
   any shutoff only affects Playnes.
2. **Daily quota on root tileset requests.** In Google Cloud console: Google Maps Platform →
   Quotas → Map Tiles API → the daily root tileset limit.
   - This is the real hard stop: past it, Google refuses and the game falls back to the
     cartoon map.
   - Example: 60 a day is at most about 1,800 a month, about $5 over the free 1,000. With 33 a
     day, it never leaves the free allowance.
3. **Quota alerts** at 50% and 80% of that daily limit, and **billing budget alerts** at $1, $5
   and $10. Note that alerts only send an email; they don't stop anything.
4. **Optional automatic billing shutoff:** budget → Pub/Sub → a small Cloud Function that
   disables billing on the project when the budget is reached. This is Google's documented way
   to cap spending; it stops every paid API in that project.
5. **Keep the key restrictions:** websites `https://wordnerd235.github.io/*`, API = Map Tiles
   API only. If we use Option B, make a new key and remove the old one from devices.

## Part 3: game changes that stretch the free allowance

- **Reuse the Google session on long flights.** Keep the 3-hour session when the map starts
  fresh every 400-600 km, instead of asking for a new root.
- **Friendly "resting" message** when Google refuses because of quota, instead of the
  technical note.
- **Maybe: cartoon home screen.** Show the cartoon map on the home screen and switch to Google
  only when a flight starts. That saves a request every time the app is opened just to browse
  the hangar, at the cost of a less impressive home screen.
- **Offline cartoon map for the whole country** (already on the checklist). It becomes more
  important here: when Google is resting, players outside the Southeast currently have no
  fallback map.

## Part 4: Google's terms (not legal advice)

- **Children.** Google Maps Platform Terms §3.2.1(c)(vi): Google's maps may not be used in an
  app "directed to children" under COPPA. That's arguable for a private, non-commercial family
  game. It's harder to argue once the game is shared widely or publicly with the key built in.
  This is the biggest question before sharing more broadly. The safe alternatives are:
  - each family uses its own key (today's setup);
  - use Cesium ion (satellite imagery on 3D terrain) for shared players.
- **Attribution.** Google's logo and credits must stay visible. They do, in the bottom-left
  corner.
- **No caching.** Google tiles must not be saved for offline use. We don't: the offline
  download takes the cartoon map only.

## Recommendation

1. Now, before sharing: Part 2 steps 1-3 (about 15 minutes in Google Cloud console; the owner
   does it).
2. Build Option B (invite codes through the relay) and the friendly "resting" message.
3. Share with a few families first and watch the counts for a couple of weeks. Then pick the
   daily limits.
4. Decide on the children's-terms question before anything public. If the game goes public,
   keep Google for invited families and make the cartoon map (whole country) the default.

## Decisions for the owner

- Option A or B? (Recommended: B.)
- The daily ceiling: 33 a day (never pay) or higher (a few dollars a month at most)?
- Who gets invite codes, and should a family be able to share theirs?
- How to handle the children's-terms question before sharing beyond friends and family.

## Follow-up answers (15 Dec 2026)

- **Other 3D maps.** No one else offers a worldwide photoreal 3D mesh for the web. The closest
  is Cesium ion, which the game already supports (grown-up settings → Map source: Cesium ion):
  satellite photos on real 3D terrain with plain grey buildings.
  - Its free Community plan is for personal, non-commercial projects. The pricing page listed
    150 GB of streaming a month (check it).
  - Cesium calls its limits "soft": going over means Cesium gets in touch, not a surprise bill.
  - Its token is visible in the browser too.
- **Why Google bans children's apps.** Google doesn't say. The likely reason is COPPA: it covers
  personal information from under-13s, and that includes device identifiers and IP addresses.
  Google's map servers receive these from every player, so a children's app would make Google
  responsible for collecting it without parental consent.
- **Hiding the key completely.** This is only possible if every map tile goes through our
  Cloudflare server (Option C). Option B hides the key from casual players but not from someone
  who opens the browser's developer tools. Option C:
  - probably needs Cloudflare's $5/month plan;
  - should be checked against Google's terms on proxying.
  Measure how many tile requests a flight makes before deciding.
- **Limiting by flights.** One Google session lasts up to 3 hours, so "one Google session" is
  close to "one flight". To make that work:
  1. Show the cartoon map on the home screen and in the hangar, so only flights count.
  2. Count Google flights per invite code (or per device) per day, e.g. 3-5 a day.
  3. Keep a total for the whole game per day, with Google's own daily quota as the backstop.
  Limits per device can be dodged by clearing website data; limits per invite code can't.

## Update: a free public-data map (16 Dec 2026)

A test map built only from free public data (government aerial photos, USGS terrain,
OpenStreetMap buildings) now covers Tri-Cities and New York City, hosted on our own Cloudflare
account at no cost. No Google key, no per-flight charge, no children's-terms question, and
offline saving would be allowed. See "Photo map (test)" in docs/HANDOFF.md.
