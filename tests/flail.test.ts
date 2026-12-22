// No flailing: how fast the arms and legs turn while someone climbs or sits into any seat
// (owner, 22 Dec 2026: a leg whipped round on the way into the F-16, at 2,800 degrees a second).
import { expect, it } from "vitest";
import { MOVES } from "../src/next/moves.ts";
import { RIGS } from "../src/next/rigs.ts";
type M = number[];
const rx = (a: number): M => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)], rz = (a: number): M => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1], ry = (a: number): M => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const mul = (a: M, b: M): M => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]));
const ang = (a: M, b: M) => { let t = 0; for (let i = 0; i < 9; i++) t += a[i] * b[i]; return Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))) * 57.3; };
/** Degrees a second. A quick kick is about 1,000. */
const MOST = 1300;
it("no arm or leg whips round getting into any seat", () => {
  const out: string[] = [];
  for (const [id, rig] of Object.entries(RIGS)) {
    const cabin = rig.cabin; if (!cabin) continue;
    cabin.seats.forEach((seat, si) => { for (const [scale, hat] of [[0.78, "none"], [1, "pilotCap"], [1.08, "beanie"]] as const) {
      const inside = !!cabin.floors?.length; if (inside && !seat.stand) continue; if (!inside && !cabin.door.ladder && !cabin.door.entry) continue;
      const floor = seat.hip[1] - (seat.floor ?? 0.5), from: [number, number, number] = inside ? [seat.stand![0], floor, seat.stand![1]] : [cabin.door.outside[0], 0, cabin.door.outside[1]];
      const m = { cabin, seat, pilot: seat.kind === "pilot" ? rig.seat : undefined, scale, hat, from, yaw: 0 }, s = inside ? MOVES!.sit(m) : MOVES!.climb(m);
      const n = Math.round(s.dur * 60), peak: Record<string, [number, number]> = {}; let was: Record<string, M> | null = null;
      for (let i = 0; i <= n; i++) {
        const g = s.at(i / n), T = g.pose.turns, B = ry(-g.yaw / 57.29578), now: Record<string, M> = {}, tw = T.torso ?? [0, 0];
        for (const q of ["L", "R"] as const) for (const [a, b, base] of [["leg", "shin", B], ["arm", "fore", mul(B, mul(rz(tw[1]), rx(tw[0])))]] as const) { const u = T[`${a}${q}`] ?? [0, 0], v = T[`${b}${q}`] ?? [0, 0]; const U = mul(base as M, mul(rz(u[1]), rx(u[0]))); now[a + q] = U; now[b + q] = mul(U, mul(rz(v[1]), rx(v[0]))); }
        // (The Cessna's back seats: one cut, on purpose, past the front seat: see climb().)
        const cut = !inside && seat.kind === "pax" && i / n > 0.84 && i / n < 0.88;
        if (was && !cut) for (const k in now) { const d = ang(now[k], was[k]) * 60; if (!peak[k] || d > peak[k][0]) peak[k] = [d, i / n]; }
        was = now;
      }
      const bad = Object.entries(peak).filter(([, v]) => v[0] > MOST).map(([k, v]) => `${k} ${Math.round(v[0])}@${v[1].toFixed(2)}`);
      if (bad.length) out.push(`${id} ${seat.kind}${si} x${scale}: ${bad.join(", ")}`);
    } });
  }
  expect(out).toEqual([]);
}, 30_000); // (about 2 s alone; longer on a busy computer)
