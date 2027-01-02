// Every spoken line in the game. Audio files are pre-generated from this list with free TTS
// (scripts/voice/), keyed by a hash of speaker + text. Any line without a file falls back to
// the device's built-in speech, so new lines work immediately.
// This file must stay free of DOM/browser imports: Node scripts import it too.

import { AIRCRAFT, NEW_AIRCRAFT } from "./aircraft.ts";
import { ALL_AIRPORTS, CORE_AIRPORTS, LANDMARKS, type Airport } from "./airports.ts";

export type Speaker = "copilot" | "tower";

export interface Line {
  who: Speaker;
  text: string;
}

export const CALLSIGN = "Playne one two three";

const c = (text: string): Line => ({ who: "copilot", text });
const t = (text: string): Line => ({ who: "tower", text });

export const LINES = {
  welcome: c("Hi Captain! I'm your co-pilot. Let's go flying!"),
  pickFlight: c("Where should we fly today?"),
  hangar: c("Welcome to the hangar! Tap a playne to pick it."),
  locked: c("We need more Wings for this playne. Let's fly some charters to earn them!"),
  bought: c("Wow! This playne is yours, Captain!"),
  school: c("Welcome to Flight School! Let's learn to fly."),
  schoolLocked: c("Let's finish the earlier lesson first."),
  lineup: c("We're on the runway. First, let's ask the tower if we can take off. Tap the radio!"),
  radioPrompt: c("Tap the radio button!"),
  throttleUp: c("Push the throttle all the way up!"),
  throttleHelp: c("I'll help you push the throttle."),
  airspeedAlive: c("Airspeed alive!"),
  eightyKnots: c("Eighty knots!"),
  rotate: c("Rotate! That means pull back gently, so the nose lifts up!"),
  rotateHelp: c("I'll help you pull back."),
  positiveRate: c("Positive rate! Gear up!"),
  fixedGear: c("Our wheels stay down on this playne. Some playnes keep their wheels out all the time!"),
  gearHelp: c("I'll put the gear up."),
  gearUpGood: c("Gear up! Nice job!"),
  hoops: c("Fly through the hoops! Tilt left and right to steer."),
  hoopGood1: c("Great!"),
  hoopGood2: c("Nice flying!"),
  hoopGood3: c("Right through the middle!"),
  hoopGood4: c("Awesome!"),
  steerLeft: c("Steer to the left!"),
  steerRight: c("Steer to the right!"),
  intoClouds: c("Here come the clouds! Let's climb above them."),
  cruise: c("We're above the clouds! Look how fast we're going!"),
  descend: c("Time to go down through the clouds!"),
  approach: c("There's the runway! Follow the hoops down."),
  gearDownPrompt: c("Gear down! Tap the wheels button."),
  gearDownGood: c("Three green! Our wheels are down."),
  gearDownHelp: c("I'll put the wheels down."),
  flapsPrompt: c("Flaps down! Move the flap lever all the way down. Flaps help us fly slowly."),
  flapsGood: c("Flaps down. Good job!"),
  flapsHelp: c("I'll put the flaps down."),
  papi: c("See the lights next to the runway? Two red, two white, you're just right!"),
  flare: c("Almost there. Hold it, hold it..."),
  butter: c("Butter! That was super smooth!"),
  smooth: c("Nice, smooth landing!"),
  firm: c("Firm landing! We're down safely."),
  brakes: c("Now let's slow down and stop."),
  goAround: c("Let's go around and try again. Real pilots do that when it doesn't look right!"),
  wingsEarned: c("You earned Wings!"),
  newStamp: c("A new passport stamp!"),
  graduation: c("Congratulations, Captain! You graduated from Flight School! Here are your gold wings, and your very first jet!"),
  lessonDone: c("Lesson complete! Great job!"),
  timeToLand: c("That was so much fun! Time for a break, Captain."),
  needWifi: c("We need the internet to see the real world. The hangar still works!"),
  // Free flight
  freeIntro: c("Free flight! Fly anywhere you like. Tap the map to see where the airports are."),
  pullToTakeoff: c("Pull back to take off!"),
  crash: c("Oops! We crashed. Let's try that again!"),
  edge: c("That's the edge of our map. Let's turn around!"),
  mapAutopilot: c("The autopilot will fly while you look at the map."),
  flapsUp: c("Flaps up! Move the flap lever up so we can fly fast."),
  landingHelp: c("You're lined up with the runway. I'll help you land!"),
  reversers: c("Spoilers up, reversers, brakes! That's how big jets stop."),
  brakesOn: c("Brakes on! We're slowing down."),
  tooFast: c("We're too fast to land! Pull the throttle back."),
  tooFastBrakes: c("Too fast! Throttle back. I'll put out the speed brakes."),
  tooFastFlaps: c("Too fast for more flaps! Slow down first."),
  flapsRelief: c("We're going too fast for the flaps, so I'm bringing them up a notch."),
  speedbrakesOut: c("Speed brakes out. They help us slow down."),
  speedbrakesIn: c("Speed brakes in."),
  sonicBoom: c("Boom! We just broke the sound barrier!"),
  fighterFreeOnly: c("Fighter jets have only one seat, so we'll take a playne with passenger seats for charters."),
  heliFreeOnly: c("The Chinook flies only in Free Flight, so we'll take a playne for this charter."),
  // The Chinook (helicopter) and its tour.
  heliIntro: c("This is the Chinook! It flies like a helicopter, with two big spinning rotors. Let's learn how!"),
  heliLever: c("This lever is your lift. Push it up to go up. Put it in the middle to hover. Pull it down to come down."),
  heliYoke: c("Push the stick up to fly forward. Pull it down to slow down, and keep pulling to fly backward! Slide it left or right to turn. You can even spin around on the spot!"),
  heliSlide: c("Hold these buttons to slide sideways, like a crab! They work when you're flying slowly."),
  heliLand: c("To land, slow down to a hover, then pull the lever down gently. You can land on any flat, open ground, even a big flat roof!"),
  heliDone: c("Let's fly! Push the lever up to lift off."),
  heliLiftoff: c("We're flying! Put the lever in the middle to hover."),
  heliLanded: c("Nice and gentle. We landed!"),
  stallWarning: c("Too slow! We're close to a stall."),
  stall: c("Stall! Push the nose down and add power!"),
  stallRecovered: c("Nice recovery! The wing is flying again."),
  bounce: c("Boing! That was a bit hard. Ease it down gently."),
  stickPusher: c("The stick pusher shoved the nose down to stop a stall!"),
  aerobrake: c("Hold the stick back to keep the nose up, like real F-16 pilots do. The air slows us down!"),
  heliWater: c("Too fast for the water! Come down slowly and gently."),
  // The Osprey (tilting rotors) and its tour.
  ospreyFreeOnly: c("The Osprey flies only in Free Flight, so we'll take a playne for this charter."),
  ospreyIntro: c("This is the Osprey! It lifts off like a helicopter, then tilts its rotors forward and flies like a playne."),
  ospreyLever: c("This lever is your lift, with the middle for a hover. When the rotors point forward, it's your engine power."),
  ospreyYoke: c("In a hover, push the stick to fly forward and pull it to slow down. As a playne, push to dive and pull to climb."),
  ospreyRotors: c("This tilts the rotors. Slide it to the top and they swing forward while you speed up. To land, slide it to the bottom, and the Osprey slows down and hovers."),
  ospreyKeys: c("On a computer, the Osprey flies with the keyboard, too. Here are the keys."),
  ospreyDone: c("Let's fly! Push the power lever up to lift off."),
  ospreyTilt: c("Nice and high! Now tilt the rotors forward to fly like a playne."),
  ospreyPlayne: c("Rotors forward. Now it flies like a playne!"),
  ospreyWater: c("The Osprey can't float. Let's find some flat ground."),
  // The stunt biplane and its tour.
  stuntFreeOnly: c("The stunt biplane flies only in Free Flight, so we'll take a playne for this charter."),
  stuntIntro: c("This is the stunt biplane! It loops, rolls and spins, and it's strong enough for all of it."),
  stuntYoke: c("Push the stick partway to the side to turn, and all the way to roll right round. Get fast, then hold it back for a loop."),
  stuntRudder: c("These are the rudder pedals. Stick all the way back and full rudder together make it spin. Let go of everything to stop."),
  stuntList: c("Here's the list of stunts. Tap Show me and I'll fly one for you. You can start an airshow here, too."),
  stuntSmoke: c("And this turns the smoke on and off."),
  stuntKeys: c("On a computer, the biplane flies with the keyboard, too. Here are the keys."),
  stuntDone: c("Climb to two thousand feet before your first stunt. Let's go!"),
  // The Blackbird (SR-71).
  blackbirdFreeOnly: c("The Blackbird flies only in Free Flight, so we'll take a playne for this charter."),
  blackbirdLevel: c("Level off here and keep both afterburners lit. That's how we push through the sound barrier."),
  blackbirdClimb: c("We're supersonic. Now climb gently: the higher it goes, the faster it flies."),
  blackbirdMach3: c("Mach three! That's more than thirty miles every minute."),
  blackbirdTop: c("Eighty thousand feet. The sky is almost black up here, and you can see the curve of the Earth."),
  blackbirdDown: c("Slowing down from up here takes a while, so start down about two hundred miles before you land."),
  blackbirdHigh: c("We're at eighty thousand feet and three times the speed of sound. Turn gently: up here, a turn takes a hundred miles."),
  blackbirdChute: c("Parachute out! That's how the Blackbird stops."),
  heliFloat: c("Splash! The Chinook can float on water, like a boat. Lift the lever to fly again!"),
  heliRough: c("Too bumpy here. Let's find some flat ground."),
  emergencyLanding: c("We made it down safely! Great emergency landing."),
  routeCleared: c("Okay, no destination. Fly wherever you like!"),
  newTakeoff: c("Our first takeoff from this airport! Bonus Wings!"),
  soloCharter: c("You've flown this trip before, so you're flying solo! I'll stay quiet unless we really need help."),
  // Interface tour
  tourIntro: c("Let's learn the buttons and gauges! Tap Next to see each one."),
  tourSpeed: c("This is our speed, in knots. The small number underneath is how fast we cross the ground."),
  tourBall: c("This ball shows the sky and the ground. It tells us if our wings are level and if the nose is up or down."),
  tourHeight: c("This is our height above sea level, in feet. The bar fills up as we climb to cruising height. When we're close to the ground, the arrow shows how high we are above it. Orange means low, red means very low!"),
  tourRoute: c("This shows our trip. The little playne moves from where we started to where we're going."),
  tourMap: c("The map shows airports and fun places nearby. Tap it to open the big map."),
  tourYoke: c("This is the yoke. Slide it left or right to turn. Pull it down to climb, push it up to go down."),
  tourThrottle: c("This is the throttle. Push it up for more power. Pull it down to slow down."),
  tourFlaps: c("This is the flap lever. Flaps help us fly slowly for takeoff and landing. Red notches mean we're too fast for them."),
  tourWheels: c("This button puts the wheels up after takeoff, and down before landing."),
  tourBrakes: c("Hold the brakes to stop on the ground. In jets, the same button works the air brake when we're flying."),
  tourRadio: c("The radio lets us talk to the tower before takeoff and landing."),
  tourCamera: c("The camera button changes the view: behind the playne, the cockpit, or a passenger window."),
  tourLook: c("Drag the eye to look all around. The arrow button puts the view back."),
  tourKeys: c("On a computer, you can fly with the keyboard, too. Here are the keys. You can also drag the yoke, the lever and the eye with the mouse, and click any button."),
  heliKeys: c("On a computer, the Chinook flies with the keyboard, too. Here are the keys."),
  tourHelp: c("Tap the question mark any time to see this again, and the pause button to take a break."),
  tourDone: c("That's everything! Let's fly!"),
  // Lesson 1: meet your plane
  l1Intro: c("This is your playne! Tap each part to learn its name."),
  l1Wings: c("These are the wings. Wings lift us up, just like a bird's!"),
  l1Tail: c("This is the tail. It keeps us flying straight."),
  l1Prop: c("This is the propeller. It spins super fast to pull us forward!"),
  l1Wheels: c("These are the wheels. We roll on them before we fly."),
  l1Cockpit: c("This is the cockpit. That's where the pilots sit!"),
  l1Done: c("You know all the parts of your playne!"),
  // Lesson 2: go fast, go slow
  l2Intro: c("Let's learn to go fast and slow. Push the throttle up to go!"),
  l2Slow: c("Now pull the throttle all the way back to slow down."),
  l2Brake: c("Press the brakes to stop!"),
  l2Done: c("Great stop! You're the boss of the throttle."),
  // Lesson 3: takeoff
  l3Intro: c("Today, we're learning to take off!"),
  l3Done: c("You did your first takeoff!"),
  // Lesson 4: turning
  l4Intro: c("Let's practice turning. Tilt the wings to turn, like leaning on a bike!"),
  l4Done: c("You're a turning pro!"),
  // Lesson 5: landing
  l5Intro: c("Now for the most important part: landing! Steer toward the hoops."),
  l5Done: c("You landed the playne! Amazing!"),
  // Lesson 6: climbing and descending
  l6Intro: c("Let's climb and descend! Pull back to go up, and push forward to go down. I'll keep the wings level."),
  l6Done: c("You can climb and descend like a pro!"),
  // Lesson 7: going around
  l7Intro: c("Let's fly toward the runway, just like a normal landing."),
  l7Tower: t(`${CALLSIGN}, go around! There's another playne on the runway.`),
  l7Power: c("We're going around! Push the throttle all the way up!"),
  l7Flaps: c("We're climbing! Now move the flap lever up to the first notch."),
  flapsHelp7: c("I'll bring the flaps up a bit."),
  l7Again: c("Great go-around! Now let's come back and land."),
  l7Done: c("You went around and landed safely. That's how real pilots do it!"),
  // Guided flights: when things don't go to plan
  backOnTrack: c("Let's go back a little and line up with the next hoop."),
  autoland: c("I'll fly this landing. Watch how we line up with the runway!"),
  shortRunway: c("The runway here is too short for that playne, so we'll take a smaller one."),
} satisfies Record<string, Line>;

export type LineKey = keyof typeof LINES;

export interface Passenger {
  id: string;
  icon: string;
  /** Singular subject, e.g. "The Lopez family". */
  spoken: string;
  count: number;
  /** Introduced as "We have ___ today!" and the airport's "Next stop" line: one recording for all airports. */
  short?: boolean;
}

export const PASSENGERS: Passenger[] = [
  { id: "family", icon: "👨‍👩‍👧‍👦", spoken: "The Lopez family", count: 4 },
  { id: "grandma", icon: "👵", spoken: "Grandma", count: 1 },
  { id: "team", icon: "🏀", spoken: "A basketball team", count: 9 },
  { id: "doctor", icon: "🩺", spoken: "A doctor with medicine", count: 2 },
  { id: "band", icon: "🎸", spoken: "A rock band", count: 5 },
  { id: "puppies", icon: "🐶", spoken: "A puppy rescue team", count: 3 },
  { id: "party", icon: "🎂", spoken: "A birthday party", count: 6 },
  { id: "photographer", icon: "📷", spoken: "a wildlife photographer", count: 1, short: true },
  { id: "chef", icon: "👩‍🍳", spoken: "a famous chef", count: 2, short: true },
  { id: "couple", icon: "💍", spoken: "a couple on their honeymoon", count: 2, short: true },
  { id: "business", icon: "💼", spoken: "a business team", count: 4, short: true },
  { id: "climbers", icon: "🧗", spoken: "a group of mountain climbers", count: 5, short: true },
  { id: "scientists", icon: "🔬", spoken: "a team of scientists", count: 6, short: true },
  { id: "orchestra", icon: "🎻", spoken: "a string orchestra", count: 12, short: true },
];

// ----- Templated lines -----

export const tpl = {
  readyForTakeoff: (tower: string, rwy: string) => c(`${tower}, ${CALLSIGN}, ready for takeoff, runway ${rwy}.`),
  clearedTakeoff: (tower: string, rwy: string) => t(`${CALLSIGN}, ${tower}, runway ${rwy}, cleared for takeoff.`),
  onFinal: (tower: string, rwy: string) => c(`${tower}, ${CALLSIGN}, on final, runway ${rwy}.`),
  clearedLand: (rwy: string) => t(`${CALLSIGN}, runway ${rwy}, cleared to land.`),
  welcomeTo: (airport: string) => t(`${CALLSIGN}, welcome to ${airport}!`),
  landmark: (name: string, fact: string) => c(`Look down! That's ${name}! ${fact}`),
  planeIntro: (spoken: string) => c(`This is the ${spoken}!`),
  planeWow: (wow: string) => c(wow),
  charter: (who: string, airport: string) => c(`${who} wants to fly to ${airport}!`),
  passenger: (who: string) => c(`We have ${who} today!`),
  nextStop: (airport: string) => c(`Next stop, ${airport}!`),
};

/** Every concrete line the game can say, for the audio generator. */
/**
 * Every line the game can say, for the voice recordings. A line that only one airport uses (its
 * tower calls, "welcome to", charters there) carries that airport's code as `group`: its audio
 * file goes in a folder of its own, so the offline download can take only the airports it needs.
 */
export function voiceLines(): { line: Line; group?: string }[] {
  const out: { line: Line; group?: string }[] = Object.values(LINES).map((line) => ({ line }));
  const forAirport = (a: Airport) => {
    const group = a.code;
    for (const end of a.runway.ends) {
      out.push({ line: tpl.readyForTakeoff(a.towerName, end.spoken), group });
      out.push({ line: tpl.clearedTakeoff(a.towerName, end.spoken), group });
      out.push({ line: tpl.onFinal(a.towerName, end.spoken), group });
      out.push({ line: tpl.clearedLand(end.spoken) }); // the same at every airport with that runway
    }
    out.push({ line: tpl.welcomeTo(a.spoken), group });
    out.push({ line: tpl.nextStop(a.spoken), group });
    for (const p of PASSENGERS) if (!p.short) out.push({ line: tpl.charter(p.spoken, a.spoken), group });
  };
  // The hand-made airports first (their files stay where they were), then all the others.
  for (const a of CORE_AIRPORTS) forAirport({ ...a, code: "" });
  for (const a of ALL_AIRPORTS) if (!CORE_AIRPORTS.some((c) => c.code === a.code)) forAirport(a);
  for (const p of PASSENGERS) if (p.short) out.push({ line: tpl.passenger(p.spoken) });
  for (const l of LANDMARKS) out.push({ line: tpl.landmark(l.spoken, l.fact) });
  for (const ac of new Set([...AIRCRAFT, ...NEW_AIRCRAFT])) {
    out.push({ line: tpl.planeIntro(ac.spoken) });
    out.push({ line: tpl.planeWow(ac.wow) });
  }
  // One file per line: the first use wins, and a line two airports share has no group.
  const byKey = new Map<string, { line: Line; group?: string }>();
  for (const x of out) {
    const k = lineKey(x.line);
    const had = byKey.get(k);
    if (!had) byKey.set(k, { line: x.line, group: x.group || undefined });
    else if (had.group !== (x.group || undefined)) had.group = undefined;
  }
  return [...byKey.values()];
}

export function allLines(): Line[] {
  return voiceLines().map((x) => x.line);
}

/** Stable id for a line's audio file (FNV-1a of speaker + text). */
export function lineKey(l: Line): string {
  const s = `${l.who}|${l.text}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** Text as it should be pronounced (TTS has never heard of "Playne"). */
export function speakable(text: string): string {
  return text
    .replace(/([Pp])layne/g, "$1lane")
    .replace(/Tri-Cities/g, "Tri Cities")
    .replace(/\bSt\.? (?=[A-Z])/g, "Saint ")
    .replace(/\.\.\./g, ",");
}
