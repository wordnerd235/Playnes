// Data shared by the place-name labels and landmark pins of both engines (no engine code).

/** [name, state, lat, lon, population] (public/world/places.json). */
export type Place = [name: string, state: string, lat: number, lon: number, population: number];

/** How far away (m) a place of this size is named. */
export function placeReach(pop: number): number {
  return pop >= 200_000 ? 90_000 : pop >= 50_000 ? 55_000 : pop >= 10_000 ? 30_000 : pop >= 3_000 ? 16_000 : 9_000;
}

export function placeFont(pop: number): string {
  const px = pop >= 200_000 ? 26 : pop >= 50_000 ? 22 : pop >= 10_000 ? 19 : 16;
  return `${pop >= 50_000 ? 900 : 800} ${px}px system-ui, -apple-system, sans-serif`;
}

/** "the city of Charlotte" -> "City of Charlotte" */
export function landmarkTitle(spoken: string): string {
  const s = spoken.replace(/^the /i, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
