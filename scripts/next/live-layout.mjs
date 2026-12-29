// Where the live cockpit screens of each business jet are (src/next/screens/jets.json), from the same description that
// builds and paints them. Run after a cockpit changes: node scripts/next/live-layout.mjs <folder of the unpainted builds>
// (TMP=<folder> bash scripts/next/build.sh ... leaves them there). tests/liveScreens.test.ts checks it against cockpits.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COCKPITS } from "./cockpits.mjs";
import { IN } from "./atlas.mjs";
const dir = process.argv[2], out = {}, r1 = (v) => Math.round(v * 10) / 10;
for (const id of Object.keys(COCKPITS)) {
  const I = JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")).panel, K = COCKPITS[id], k = IN.panel.w / I.w, pfd = K.screens.find((s) => s[0] === "pfd");
  const px = (x, y) => [r1(IN.panel.x + (I.w / 2 - x) * k), r1(IN.panel.y + IN.panel.h - (y - I.y0) * k)];
  out[id] = {
    w: pfd[3], h: pfd[4], inset: I.inset, tall: I.tall, low: I.low, eng: I.eng, win: I.win,
    third: K.screens.some((s) => s[0] === "eng") || (K.stack.screens ?? []).some((s) => s[0] === "low"),
    cdu: (K.stack.screens ?? []).some((s) => s[0] === "cdu"), tab: (K.small ?? []).some((s) => s[0] === "tab"),
    k: Math.round(k * 100) / 100, gear: px(K.gear[0], K.gear[1]),
    lcd: K.panel.filter((q) => q.t === "lcd").map((q) => [...px(q.x, q.y), r1(q.w * k), r1(q.h * k)]),
  };
}
writeFileSync(new URL("../../src/next/screens/jets.json", import.meta.url), JSON.stringify(out, null, 0).replaceAll('},"', '},\n"') + "\n");
