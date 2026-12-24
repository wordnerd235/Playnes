// Ground under a runway, made flat (the offline map and the public-data photo map).

import type { Airport } from "../data/airports.ts";

/**
 * The terrain grid is coarser than a runway is long, so between a runway's two ends it can bulge
 * a metre or two above the straight runway surface and poke through it. Inside the runway (plus
 * shoulders and overruns) the ground follows the runway's own slope exactly, blending smoothly
 * back into the hills around it.
 */
interface RunwayPad {
  lat0: number;
  lon0: number;
  /** Metres per degree of longitude here. */
  kx: number;
  ux: number;
  uy: number;
  length: number;
  half: number;
  h0: number;
  h1: number;
  box: { s: number; n: number; w: number; e: number };
}
const PAD_SIDE = 70; // beyond the runway edge (shoulders, taxiing)
const PAD_END = 150; // beyond each end (the drawn overrun is 40 m)
const PAD_BLEND = 450; // distance over which the flat pad blends back into the terrain

export class RunwayPads {
  private pads: RunwayPad[] = [];

  /** `terrain`: the natural ground height (m) the pads are cut into. `ends`: heights at the runways' ends known beforehand. */
  constructor(airports: Airport[], terrain: (lat: number, lon: number) => number, ends: Record<string, [number, number]> = {}) {
    for (const a of airports) {
      const [e0, e1] = a.runway.ends;
      const kx = 111320 * Math.cos((e0.lat * Math.PI) / 180);
      const dx = (e1.lon - e0.lon) * kx;
      const dy = (e1.lat - e0.lat) * 111320;
      const length = Math.hypot(dx, dy);
      const half = (a.runway.widthFt * 0.3048) / 2;
      const reach = Math.max(half + PAD_SIDE, PAD_END) + PAD_BLEND;
      this.pads.push({
        lat0: e0.lat,
        lon0: e0.lon,
        kx,
        ux: dx / length,
        uy: dy / length,
        length,
        half,
        h0: ends[a.code]?.[0] ?? terrain(e0.lat, e0.lon),
        h1: ends[a.code]?.[1] ?? terrain(e1.lat, e1.lon),
        box: {
          s: Math.min(e0.lat, e1.lat) - reach / 111320,
          n: Math.max(e0.lat, e1.lat) + reach / 111320,
          w: Math.min(e0.lon, e1.lon) - reach / kx,
          e: Math.max(e0.lon, e1.lon) + reach / kx,
        },
      });
    }
  }

  /** The ground height at a point, given the natural height there: flattened under runways. */
  apply(lat: number, lon: number, natural: number): number {
    for (const p of this.pads) {
      const b = p.box;
      if (lat < b.s || lat > b.n || lon < b.w || lon > b.e) continue;
      const x = (lon - p.lon0) * p.kx;
      const y = (lat - p.lat0) * 111320;
      const along = x * p.ux + y * p.uy;
      const across = Math.abs(-x * p.uy + y * p.ux);
      const outEnd = Math.max(0, -along - PAD_END, along - p.length - PAD_END);
      const outSide = Math.max(0, across - p.half - PAD_SIDE);
      const out = Math.hypot(outEnd, outSide);
      if (out >= PAD_BLEND) continue;
      const f = Math.max(0, Math.min(1, along / p.length));
      const flat = p.h0 + (p.h1 - p.h0) * f;
      const t = 1 - out / PAD_BLEND;
      const w = t * t * (3 - 2 * t);
      return natural + (flat - natural) * w;
    }
    return natural;
  }
}
