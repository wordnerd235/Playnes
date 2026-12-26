// Writes src/data/geoid.ts: how far sea level sits from the ellipsoid the streamed maps measure
// from, on a 1-degree grid over the lower 48 states (EGM96). Run it with the path of the
// `egm96-universal` package (npm, MIT; not a dependency of the game):
//   node scripts/world/geoid.mjs <folder of the unpacked package>
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
const { meanSeaLevel } = createRequire(import.meta.url)(resolve(process.argv[2], "dist/egm96-universal.cjs.js"));
const S = 24, N = 50, W = -126, E = -66;
const rows = [];
for (let la = S; la <= N; la++) rows.push(Array.from({ length: E - W + 1 }, (_, i) => Math.round(meanSeaLevel(la, W + i) * 10)));
writeFileSync(new URL("../../src/data/geoid.ts", import.meta.url), `// Made by scripts/world/geoid.mjs (EGM96): sea level above the ellipsoid, in tenths of a metre, every
// degree from ${S}N ${-W}W (rows go north, columns east).
const ROWS = [
${rows.map((r) => `  [${r.join(",")}],`).join("\n")}
];

/** Sea level's height above the ellipsoid at a point (m; about -53 to -5 in the lower 48 states). */
export function geoid(lat: number, lon: number): number {
  const y = Math.min(${N - S - 0.001}, Math.max(0, lat - ${S})), x = Math.min(${E - W - 0.001}, Math.max(0, lon + ${-W}));
  const j = Math.floor(y), i = Math.floor(x), a = x - i, b = y - j;
  return ((ROWS[j][i] * (1 - a) + ROWS[j][i + 1] * a) * (1 - b) + (ROWS[j + 1][i] * (1 - a) + ROWS[j + 1][i + 1] * a) * b) / 10;
}
`);
