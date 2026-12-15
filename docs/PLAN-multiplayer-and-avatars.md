# Plan: local multiplayer and first-person avatars (12 Dec 2026)

Owner's request (12 Dec 2026), test copy only, planning first:

1. **Local multiplayer.** Later, private sessions for people on different networks
   (back burner).
2. **First-person avatar mode.** Create and customise an avatar that can walk around in any
   map mode, with an action control to interact (open a playne door, sit in a seat, ...).
   Realistic, dynamic entry for each playne. Later, one player can board a playne another
   player is flying. Avatars must stay stable and contained inside playnes during flight.

Status: the owner's decisions are in HANDOFF.md ("Owner's decisions"). Avatars first. A1
(avatar creator + walking anywhere + get out / climb back in) was built on 12 Dec 2026; the
details are in HANDOFF.md ("Avatars"). A2 (doors, entry, seats and walking in the cabin in
flight, for the Cessna 172 and Phenom 300E) was built the same day ("Avatars A2"). Multiplayer
M1 (relay on Cloudflare, groups by code, see each other fly, join up) followed the same day
("Multiplayer M1" in HANDOFF.md), then M2 and M3 (quick messages, watching, engine sounds,
riding in a friend's playne) and A3 (doors and entry for all the other playnes: airstairs on the
11 jets, the F-16's canopy and ladder, the Chinook's ramp), all the same day. Next: playing
over the internet (back burner).

## What already exists to build on

- **Cabins.** 14 of the 15 playnes have a modelled cabin and cockpit, with seats, lining,
  windows and a lav wall (`scripts/jet-kit.mjs`; the F-16 has a cockpit only). Seat and eye
  positions per playne are in `src/data/rigs.ts` (`windowEye` etc.).
- **Seated views.** `src/game/planeView.ts` has chase, cockpit (2D panel overlay,
  `src/ui/cockpit.ts`) and window-seat cameras. Sitting in a seat can reuse them.
- **Moving parts.** Models animate named nodes at runtime (flaps, gear, `gearDoors`,
  `canopy`, `pilot`) by setting node matrices. Doors, airstairs, ramps and limbs can work the
  same way, with no skeletal animation needed.
- **Models are built from code** (`scripts/build-models.mjs`, `jet-kit.mjs`). That makes it
  practical to cut door openings and add door panels and airstairs to all 15, and to emit a
  cabin layout file for each.
- **Missing pieces:** no doors or entry paths, no walkable-area data, no networking, and
  `src/game/flight.ts` (2,600 lines) assumes one player's playne. The player's own playne and
  its camera live together in `PlaneView`.

## Feature 1: local multiplayer

**Assumption to confirm:** "local" means two or more devices (e.g. two iPads) on the same
Wi-Fi, each with its own screen. Split screen on one iPad is not realistic: the iPad already
works hard to draw one Google view.

**How devices talk.** WebRTC data channels, which browsers (iPad Safari included) support with
no plug-ins. On the same Wi-Fi, traffic goes device to device, not through the internet. The
one catch: to *find* each other, the two devices must swap a short "introduction" first
(signalling). A web page can't scan the local network. Options:

| Option | How joining works | Server needed | Reused for internet play later |
|---|---|---|---|
| A. Room code (recommended) | Host gets a kid-friendly code ("BLUE-TIGER-42"); others type it | Tiny free relay (e.g. Cloudflare Worker), carries only the introduction | Yes, add a relay (TURN) for strict networks |
| B. QR codes | Host shows a QR, guest scans it, guest shows a QR back, host scans it | None | No |
| C. Public PeerJS server | Room code | Someone else's free server; no uptime promise | Partly |

Option A needs the owner to create a free account with the relay host (a few minutes;
no card needed for Cloudflare's free tier). I would write and deploy the relay code. Option B
works with no account but is clumsy for kids.

**Session model.**
- The host picks the map mode (Google or cartoon), airport, time of day and weather. Guests
  join and get the same settings, including the same wind seed and clouds.
- Each device flies its own playne with its own physics (no lag in your own controls). It
  sends its position, attitude, speed, control surfaces, gear, flaps, lights and engine state
  about 15 times a second. Other players' playnes are drawn about 0.15 s behind, smoothly
  blended between updates.
- Events (crash, landing, joining, leaving) go on a separate reliable channel.
- Up to 4 players to start (each extra playne is one more 1–4 MB model, cached after the
  first time).
- Free Flight only at first. Lessons and charters stay single-player.
- The handshake checks the game version. Mismatched versions are told to reload.

**What players get.**
- Friends' playnes with name tags; dots on the minimap and big map.
- A "Join up" button that puts you behind a friend.
- A camera to watch a friend's playne.
- Engine sounds of nearby friends.
- Preset quick messages (no free typing; it's a kids' game, and it matters more for
  internet play).
- No collisions between players' playnes at first. Passing through is harmless.

**Code shape.** New `src/net/` (`peer.ts` transport, `session.ts` lobby and state,
`signal.ts` introduction). Split `PlaneView` into `PlaneActor` (model and moving parts,
reusable for anyone's playne) and `CameraRig` (only for the local player). Split up
`flight.ts` first; it's already on the housekeeping list and becomes a prerequisite.

**Testing here.** Two headless browser pages on one machine can connect over WebRTC.
Automated tests can check joining, state sync, smoothing and dropouts. Real two-iPad testing
is the owner's.

## Feature 2: avatars and first-person mode

**Look.** A toy-figure style to match the playnes' clean modelled look: rounded body, separate
head, arms and legs, built from code. Customise skin tone, hair style and colour, face,
shirt, trousers, shoes, hat (pilot cap, headset, helmet), glasses and name. The model is built
in the browser from those choices (a small glb, a few KB) and saved with the settings.

**Animation.** Limbs swing on named nodes, as the control surfaces do: walk, run, idle, climb
stairs or ladder, sit, reach for the door. No motion capture or rigging needed.

**Views.** First person by default; a toggle for an over-the-shoulder view, which helps kids
see where they're going and shows off their avatar. Sitting in the pilot's seat switches to
the existing cockpit view and hands over the flight controls. A passenger seat uses the window
view.

**Controls.**
- iPad: left thumb joystick to walk, right side drag to look, one context button that names
  the action ("Open door", "Climb in", "Sit", "Fly", "Stand up").
- Keyboard: WASD, mouse look, E to act.
- Gamepads: the usual layout.

**Where you can walk.**
- *On the ground:* the apron and runway area of the current airport, at field elevation,
  inside a soft fence of about 300 m. Google's 3D city has no solid surfaces the game can
  cheaply collide with: every height check costs a lot, as the performance work showed. So
  walking is limited to the flat airport area, using the measured runway height. The cartoon
  map gives real ground heights from its terrain data.
- *Inside a playne:* each playne gets a **cabin layout file** written out by the model
  builder: the floor area you can walk on (aisle, cockpit, galley), seats (spot, facing,
  pilot/co-pilot/passenger), the door, and the entry path (stairs, ladder, step).
- **Known limit:** Google's 3D tiles look melted and blurry from head height, and standing on
  the ground loads the heaviest tiles. Walking around in Google mode will look rougher than
  flying. Ground-level easing can keep it smooth.

**Staying stable in flight** (the physics question). When you're inside a playne, the avatar's
position is stored *in the playne's own frame* (metres from the nose, along the floor). It is
not a free object in the world being pushed along at 400 knots. Each frame, in this order:
1. The flight model moves the playne.
2. The avatar's world position = the playne's new pose × the avatar's in-cabin position.
3. The camera is placed from that.

So there is no drift, jitter or falling out, at any speed, in any bank. Walls are simply the
edges of the walkable floor area in that frame. For realism on top of that:
- Small camera sway from turns, bumps and turbulence (from the g-forces the flight model
  already computes).
- A stumble if you walk during heavy manoeuvring.
- Seated-only in the F-16 and while the "seatbelt" condition holds (takeoff, landing, steep
  turns).

**Doors and entry, per playne** (the biggest content job: each needs modelling and its own
entry sequence).

| Playne | Door / entry | Sequence |
|---|---|---|
| Cessna 172 | Two side doors, step on the gear leg | Open door, step up, slide into seat |
| PC-12 | Front airstair door (left); big cargo door | Airstair folds down; walk up |
| Phenom 100/300E, HondaJet, PC-24, Latitude, Praetor 600, Challenger 3500, Falcon 8X | Front airstair door (left) | Airstair unfolds with handrail; walk up; duck through; turn to cabin or cockpit |
| G650ER, G700, Global 8000 | Front airstair door (left) | Same, larger airstair |
| F-16 | Canopy (already moves) + boarding ladder | Ladder appears; climb; canopy closes once seated |
| CH-47 Chinook | Rear ramp + front right door | Ramp lowers; walk up the ramp into the hold |

Each door is a cut in the fuselage skin (like the existing window openings) plus a door panel
and stairs as named nodes that animate open and closed. Doors only open on the ground when
stopped, engines at idle; the Chinook ramp may also open in a hover. Doors close before
takeoff.

**Game flow.** Keep today's "start in the seat" as the default, plus an optional walk-around
start: spawn on the apron beside your playne, walk over, climb in, sit, fly. A "Skip" button
jumps straight into the seat. After landing and stopping, "Stand up" lets you walk out.

## Both features together (later phase)

- **Each player's own device is the boss of its own avatar.** The pilot's device is the boss
  of the playne. A passenger's device sends its in-cabin position (in the playne's frame), and
  the pilot's playne pose arrives from the network.
- **On the passenger's iPad,** the pilot's playne is drawn from the smoothed network pose, and
  the passenger's camera rides on that same pose. The view inside the cabin stays steady even
  with network jitter, because the cabin and the camera move together. The world outside can
  lag by about 0.15 s, which isn't noticeable.
- **Boarding** another player's playne needs them to be stopped with the door open. The pilot
  sees "PLAYER is boarding".
- **Later:** the co-pilot can take the controls if the pilot hands them over.

## Order of work (rough size in working sessions like today's)

1. **Groundwork (1):** split `flight.ts`; `PlaneActor` / `CameraRig`; cabin-layout export from
   the builder.
2. **Multiplayer M1 (2):** room-code relay (needs the owner's free account) or QR; WebRTC;
   lobby; see each other fly; name tags; map dots; join-up.
3. **Avatar A1 (2):** avatar builder and creator screen; walking on the apron; first and
   third person; touch and keyboard controls.
4. **Avatar A2 (2–3):** doors, entry and seats for 2 template playnes (Cessna 172 and
   Phenom 300E); walking in the cabin in flight; camera sway.
5. **Avatar A3 (3–5):** doors and entries for the other 13 playnes, checked against photos
   like the rest of the model work.
6. **Together M2 (2):** avatars in multiplayer; boarding a friend's playne.
7. **Play over the internet:** probably already works (codes via the relay, direct WebRTC via STUN, relay fallback); owner to verify across different networks (15 Dec 2026).

## Decisions for the owner

1. Local multiplayer = separate devices on the same Wi-Fi? (Assumed yes.)
2. Joining: room code with a small free relay account (recommended), or QR codes with no
   account?
3. Avatar style: toy-figure look (recommended), or something else?
4. Walk-around start optional with today's quick start kept (recommended), or always walk?
5. Build order: multiplayer first, or avatars first? (Either works after the groundwork;
   avatars are single-player-testable on one iPad.)
