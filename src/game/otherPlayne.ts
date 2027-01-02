// "Keep flying" in a different playne from the one the Free Flight was saved in: the same place,
// height and heading, with a speed, power, flaps and gear that suit the new one (owner, 25 Dec 2026).
import { CHINOOK_PERF, isHelicopter, type AircraftDef } from "../data/aircraft.ts";
import { SIT } from "../sim/biplane.ts";
import { clamp, FT, KT } from "../sim/geo.ts";
import { createState, densityRatio, excessAccel, perfFor, speedOfSound, stallSpeed } from "../sim/physics.ts";
import type { FreeSnapshot } from "./flight.ts";

/** The saved flight as the playne `ac` takes it over: flying level, wings level (or parked, if it was on the ground). */
export function inPlayne(r: FreeSnapshot, ac: AircraftDef): FreeSnapshot {
  // The stunt biplane: level and the right way up, whatever it was in the middle of. (Its model stands nose-up: level is -SIT.)
  if (ac.biplane && !r.onGround) {
    const alt = Math.min(r.alt, 3600);
    return { ...r, aircraft: ac.id, alt, bank: 0, gamma: 0, vs: 0, pitch: -SIT + 2, speed: clamp(r.speed * Math.sqrt(densityRatio(alt)), 75 * KT, 145 * KT) / Math.sqrt(densityRatio(alt)), throttle: 0.7, flaps: 0, gearDown: true };
  }
  if (r.aircraft === ac.id) return r;
  const level = { ...r, aircraft: ac.id, bank: 0, gamma: 0, vs: 0, pitch: 0 };
  if (r.onGround) return { ...level, speed: 0, throttle: 0, flaps: ac.tiltrotor ? 3 : isHelicopter(ac) || ac.biplane ? 0 : 1, gearDown: true };
  // Not above where it can fly.
  const alt = Math.min(r.alt, ac.ceilingFt * FT * 0.85);
  // The Osprey: rotors forward if it was going fast enough to fly on its wings, otherwise up.
  if (ac.tiltrotor) {
    const speed = Math.min(r.speed, 128), wing = speed > 65;
    return { ...level, alt, speed: wing ? speed : Math.min(speed, 40), throttle: wing ? 0.6 : 0.5, flaps: wing ? 0 : 3, gearDown: !wing };
  }
  if (isHelicopter(ac)) return { ...level, alt, speed: Math.min(r.speed, CHINOOK_PERF.maxSpeed * 0.8), throttle: 0.5, flaps: 0, gearDown: true };
  // About the same speed if it can do that, well clear of its stall and its top speed. Flaps and gear stay
  // out only if they were (coming in to land), and then no faster than they allow.
  const p = perfFor(ac), thin = Math.sqrt(densityRatio(alt)), landing = r.gearDown && r.flaps > 0 && r.speed * thin < p.vapp * 1.6;
  const flaps = landing ? Math.min(r.flaps, 2) : 0;
  const most = landing ? p.vapp * 1.35 : Math.min(ac.vmo * KT * 0.85, (ac.mmo * 0.88 * speedOfSound(alt)) * thin);
  const speed = clamp(r.speed * thin, Math.min(most, Math.max(stallSpeed(p, flaps) * 1.45, landing ? p.vapp : 0)), most) / thin;
  const s = createState({ lat: r.lat, lon: r.lon, alt, heading: r.heading, speed, flaps, gearDown: ac.shape.fixedGear || landing, onGround: false });
  // The power that holds that speed in level flight.
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (excessAccel(s, p, mid) < 0) lo = mid; else hi = mid; }
  return { ...level, alt, speed, flaps, gearDown: s.gearDown, throttle: Math.round(hi * 100) / 100 };
}
