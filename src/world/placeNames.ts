// Town and city names and landmark stars for any engine (Test2 draws them with the three.js
// engine's label layer; the Cesium game has its own: places.ts and landmarks.ts).
// Same data and rules: places near the playne are named, bigger places from farther away and
// in bigger letters (public/world/places.json, GeoNames, 1,000+ people).

import { Cartesian3, Color } from "cesium";
import { LANDMARKS } from "../data/airports.ts";
import type { Landmark } from "../data/landmarks.ts";
import type { Engine, EngineLabel, LabelSet } from "../engine/types.ts";
import type { LatLon } from "../sim/geo.ts";
import { landmarkTitle, placeFont, placeReach, type Place } from "./placeData.ts";

const OUTLINE = Color.fromCssColorString("#16324f");

export class PlaceNames {
  private labels: LabelSet;
  private places: Place[] | null = null;
  private loading: Promise<void> | null = null;
  private live = new Map<number, EngineLabel>();
  private on = false;
  private ground = true;
  private lastUpdate = 0;
  private last: LatLon | null = null;

  constructor(engine: Engine, private groundHeight: (lat: number, lon: number) => number) {
    this.labels = engine.labels();
  }

  get visible(): boolean {
    return this.on;
  }

  /** Hidden with the ground (e.g. inside a cloud). */
  setGroundShown(v: boolean): void {
    this.ground = v;
    this.apply();
  }

  setVisible(on: boolean): void {
    this.on = on;
    this.apply();
    if (on && !this.places) {
      this.loading ??= fetch("./world/places.json")
        .then((r) => r.json())
        .then((d: { places: Place[] }) => {
          // A landmark pin that already names the place ("City of Charlotte") wins.
          this.places = d.places.filter(([name, , lat, lon]) => !LANDMARKS.some((l) => l.spoken.toLowerCase().endsWith(name.toLowerCase()) && Math.abs(l.lat - lat) < 0.05 && Math.abs(l.lon - lon) < 0.05));
          this.lastUpdate = 0;
          if (this.last) this.update(this.last, true);
        })
        .catch((e) => console.warn("place names unavailable", e));
    }
  }

  private apply(): void {
    for (const l of this.live.values()) l.show = this.on && this.ground;
  }

  /** Call every frame with the playne's position; re-picks the places nearby every 2 s. */
  update(p: LatLon, force = false): void {
    this.last = { lat: p.lat, lon: p.lon };
    if (!this.on || !this.places) return;
    const now = performance.now();
    if (!force && now - this.lastUpdate < 2000) return;
    this.lastUpdate = now;
    const kx = 111_320 * Math.cos((p.lat * Math.PI) / 180);
    const want = new Set<number>();
    for (let i = 0; i < this.places.length; i++) {
      const [, , lat, lon, pop] = this.places[i];
      const r = placeReach(pop) * 1.15;
      const dy = (lat - p.lat) * 111_320;
      if (Math.abs(dy) > r) continue;
      const dx = (lon - p.lon) * kx;
      if (dx * dx + dy * dy < r * r) want.add(i);
    }
    for (const [i, l] of this.live) {
      if (want.has(i)) continue;
      this.labels.remove(l);
      this.live.delete(i);
    }
    for (const i of want) {
      if (this.live.has(i)) continue;
      const [name, , lat, lon, pop] = this.places[i];
      const l = this.labels.add({
        position: Cartesian3.fromDegrees(lon, lat, this.groundHeight(lat, lon) + 120),
        text: name,
        font: placeFont(pop),
        fill: Color.WHITE,
        outline: OUTLINE,
        outlineWidth: 5,
        liftPx: 0,
        scaleNear: 1,
        scaleFar: 0.7,
        maxDistance: placeReach(pop),
        priority: pop,
      });
      l.show = this.on && this.ground;
      this.live.set(i, l);
    }
  }

  destroy(): void {
    this.labels.destroy();
  }
}

/** Golden stars with the landmark's name over each landmark, within ~30 km. */
export class LandmarkPins {
  private labels: LabelSet;
  private items: EngineLabel[] = [];

  /** top: how high each landmark reaches on this map (m, the map's own heights). */
  constructor(engine: Engine, top: (l: Landmark) => number) {
    this.labels = engine.labels();
    const gold = Color.fromCssColorString("#ffc61a");
    const rim = Color.fromCssColorString("#7a4a00");
    const dark = Color.fromCssColorString("#1d2733");
    for (const l of LANDMARKS) {
      const pos = Cartesian3.fromDegrees(l.lon, l.lat, top(l) + 45);
      this.items.push(
        this.labels.add({ position: pos, text: "★", font: "900 44px system-ui, sans-serif", fill: gold, outline: rim, outlineWidth: 4, liftPx: 30, scaleNear: 1, scaleFar: 0.55, maxDistance: 32_000 }),
        this.labels.add({ position: pos, text: landmarkTitle(l.spoken), font: "800 20px system-ui, -apple-system, sans-serif", fill: Color.WHITE, outline: dark, outlineWidth: 5, liftPx: 0, scaleNear: 1, scaleFar: 0.55, maxDistance: 32_000 }),
      );
    }
  }

  setVisible(v: boolean): void {
    for (const l of this.items) l.show = v;
  }

  destroy(): void {
    this.labels.destroy();
  }
}
