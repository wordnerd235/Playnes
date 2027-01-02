// The interface tour: what each part of the flying screen does (shown on the first flight, and
// any time from the "?" button). Steps whose element isn't on screen are skipped.

import { LINES } from "../data/lines.ts";
import type { TourStep } from "./hud.ts";

/** Keyboard keys for the playnes (see src/input/controls.ts). */
export const PLANE_KEYS: [string, string][] = [
  ["← → or A D", "Turn left / right"],
  ["↓ or S", "Pull back: nose up, climb"],
  ["↑ or W", "Push: nose down, dive"],
  ["Shift or + or PgUp", "More power (hold)"],
  ["Ctrl or − or PgDn", "Less power (hold)"],
  ["Space", "Wheel brakes (hold)"],
  ["F / V", "Flaps down / up one notch"],
  ["G", "Wheels up / down"],
  ["B", "Speedbrakes"],
  ["Q / E", "Rudder left / right (with \"realistic details\" on)"],
  ["C", "Change camera"],
  ["R or T", "Radio"],
  ["P or Esc", "Pause"],
  ["H or ?", "This help"],
];

/** Keyboard keys for the Chinook. */
export const HELI_KEYS: [string, string][] = [
  ["Shift or + or PgUp", "Lever up: go up (middle = hover)"],
  ["Ctrl or − or PgDn", "Lever down: come down"],
  ["↑ or W", "Fly forward"],
  ["↓ or S", "Slow down, then fly backward"],
  ["← → or A D", "Turn left / right"],
  ["Q / E", "Slide left / right"],
  ["C", "Change camera"],
  ["P or Esc", "Pause"],
  ["H or ?", "This help"],
];

export const TOUR: TourStep[] = [
  { target: null, line: LINES.tourIntro },
  { target: ".gauge-speed", line: LINES.tourSpeed },
  { target: ".att", line: LINES.tourBall },
  { target: ".gauge-alt", line: LINES.tourHeight },
  { target: ".hud-route", line: LINES.tourRoute },
  { target: ".minimap", line: LINES.tourMap },
  { target: ".yoke", line: LINES.tourYoke },
  { target: ".lever", line: LINES.tourThrottle },
  { target: "#hud-flaps", line: LINES.tourFlaps },
  { target: "#hud-gear", line: LINES.tourWheels },
  { target: "#hud-brake", line: LINES.tourBrakes },
  { target: "#hud-radio", line: LINES.tourRadio },
  { target: "#hud-camera", line: LINES.tourCamera },
  { target: ".look-pad", line: LINES.tourLook },
  { target: null, line: LINES.tourKeys, keys: PLANE_KEYS, desktopOnly: true },
  { target: "#hud-help", line: LINES.tourHelp },
  { target: null, line: LINES.tourDone },
];

/** The Chinook tour: shown on its first flight, and from the "?" button while flying it. */
export const HELI_TOUR: TourStep[] = [
  { target: null, line: LINES.heliIntro },
  { target: ".lever", line: LINES.heliLever },
  { target: ".yoke", line: LINES.heliYoke },
  { target: "#hud-slide", line: LINES.heliSlide },
  { target: null, line: LINES.heliKeys, keys: HELI_KEYS, desktopOnly: true },
  { target: null, line: LINES.heliLand },
  { target: null, line: LINES.heliDone },
];

/** Keyboard keys for the stunt biplane. */
export const STUNT_KEYS: [string, string][] = [
  ["← → or A D", "Turn left / right"],
  ["↓ or S", "Pull back: climb"],
  ["↑ or W", "Push: nose down"],
  ["X with an arrow", "The whole stick: rolls and loops (hold both)"],
  ["Q / E", "Rudder left / right"],
  ["Shift or +", "More power (hold)"],
  ["Ctrl or −", "Less power (hold)"],
  ["G", "Smoke on / off"],
  ["F", "Stunts and airshow"],
  ["Space", "Wheel brakes (hold)"],
  ["C", "Change camera"],
  ["P or Esc", "Pause"],
  ["H or ?", "This help"],
];

/** The stunt biplane's tour. */
export const STUNT_TOUR: TourStep[] = [
  { target: null, line: LINES.stuntIntro },
  { target: ".yoke", line: LINES.stuntYoke },
  { target: "#hud-slide", line: LINES.stuntRudder },
  { target: "#hud-stunts", line: LINES.stuntList },
  { target: "#hud-smoke", line: LINES.stuntSmoke },
  { target: null, line: LINES.stuntKeys, keys: STUNT_KEYS, desktopOnly: true },
  { target: null, line: LINES.stuntDone },
];

/** Keyboard keys for the Osprey. */
export const TILT_KEYS: [string, string][] = [
  ["V / F", "Rotors forward / up, one step"],
  ["Shift or + or PgUp", "Lever up: go up (as a playne: more power)"],
  ["Ctrl or − or PgDn", "Lever down: come down (as a playne: less power)"],
  ["↑ or W", "Fly forward (as a playne: nose down)"],
  ["↓ or S", "Slow down (as a playne: nose up)"],
  ["← → or A D", "Turn left / right"],
  ["Q / E", "Slide left / right while hovering"],
  ["G", "Wheels up / down"],
  ["C", "Change camera"],
  ["P or Esc", "Pause"],
  ["H or ?", "This help"],
];

/** The Osprey tour. */
export const TILT_TOUR: TourStep[] = [
  { target: null, line: LINES.ospreyIntro },
  { target: ".lever", line: LINES.ospreyLever },
  { target: ".yoke", line: LINES.ospreyYoke },
  { target: "#hud-flaps", line: LINES.ospreyRotors },
  { target: "#hud-gear", line: LINES.tourWheels },
  { target: null, line: LINES.ospreyKeys, keys: TILT_KEYS, desktopOnly: true },
  { target: null, line: LINES.ospreyDone },
];
