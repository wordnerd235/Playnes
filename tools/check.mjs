// All the browser checks in one go: builds the game, serves it, plays it in a hidden browser.
//   npm run check                 Test3
//   npm run check -- test2        Test2 (or: test, main)
//   npm run check -- test3 walk cabin    only these
//   npm run check -- --friends    also the two-player ones (they use the live relay, or RELAY=ws://...)
// Each check's own words and pictures land in checks/<copy>/ (not committed). Two run at a time (JOBS=n).
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";

const COPIES = { main: {}, test: { PLAYNES_TEST: "1" }, test2: { PLAYNES_TEST: "2", PLAYNES_ENGINE: "three" }, test3: { PLAYNES_TEST: "3", PLAYNES_ENGINE: "three" } };
const FRIENDS = ["multi", "board", "share", "climb"];
const args = process.argv.slice(2), copy = args.find((a) => COPIES[a]) ?? "test3", friends = args.includes("--friends");
const only = args.filter((a) => !COPIES[a] && !a.startsWith("--"));
const out = resolve("checks", copy), site = join(out, "site");
mkdirSync(out, { recursive: true });

console.log(`Building ${copy}...`);
const built = spawnSync("npx", ["vite", "build", "--outDir", site, "--emptyOutDir"], { env: { ...process.env, ...COPIES[copy] }, encoding: "utf8" });
if (built.status) {
  console.log(built.stdout + built.stderr);
  process.exit(1);
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".webp": "image/webp", ".mp3": "audio/mpeg" };
const server = createServer((req, res) => {
  let f = join(site, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (f.startsWith(site) && existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!f.startsWith(site) || !existsSync(f)) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(f)] ?? "application/octet-stream" });
  createReadStream(f).pipe(res);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}/`;

const all = readdirSync("tools").filter((f) => /^smoke.*\.cjs$/.test(f)).map((f) => f.replace(/^smoke-?|\.cjs$/g, "") || "charter");
const queue = all.filter((n) => (only.length ? only.includes(n) : friends || !FRIENDS.includes(n)));
const env = { ...process.env, ...(copy === "test3" ? { NEXT: "1" } : {}), NODE_OPTIONS: "--experimental-strip-types --no-warnings" };
const failed = [], again = [];
async function check(n) {
  const shots = join(out, n), t = Date.now();
  mkdirSync(shots, { recursive: true });
  const [code, text] = await new Promise((ok) => {
    const p = spawn(process.execPath, [`tools/smoke${n === "charter" ? "" : `-${n}`}.cjs`, base, shots], { env });
    let words = "";
    const limit = setTimeout(() => ((words += "\nSTOPPED: longer than 8 minutes\n"), p.kill("SIGKILL")), 480_000);
    for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (words += d));
    p.on("close", (c) => (clearTimeout(limit), ok([c, words])));
  });
  writeFileSync(join(out, `${n}.txt`), text);
  const bad = text.split("\n").filter((l) => /^\s*(FAIL|✗|STOPPED|.*Error:)/.test(l)), good = !code && !bad.length;
  console.log(`${good ? "ok  " : "FAIL"} ${n} (${Math.round((Date.now() - t) / 1000)} s)${bad.length ? `\n       ${bad.slice(0, 5).join("\n       ").slice(0, 700)}` : ""}`);
  return good;
}
async function worker() {
  for (let n = queue.shift(); n; n = queue.shift()) if (!(await check(n))) again.push(n);
}
await Promise.all(Array.from({ length: Number(process.env.JOBS) || 2 }, worker));
// Some checks are about timing, and two hidden browsers at once are slow: a failed one gets a
// second try with the computer to itself.
for (const n of again) {
  console.log(`Once more, alone: ${n}`);
  if (!(await check(n))) failed.push(n);
}
server.close();
console.log(failed.length ? `\n${failed.length} failed: ${failed.join(", ")}. See ${out}` : "\nAll passed.");
process.exit(failed.length ? 1 : 0);
