// Pictures from tools/preview-moves.html (see there for the options), several at a time.
//   node tools/preview-moves.cjs <out folder> name="id=latitude&do=up&n=12&cam=..." ...     (starts its own server)
const { chromium } = require("playwright"), { spawn } = require("child_process"), path = require("path"), fs = require("fs");
(async () => {
  const [out, ...jobs] = process.argv.slice(2), port = +(process.env.PORT ?? 5199), base = `http://127.0.0.1:${port}`;
  fs.mkdirSync(out, { recursive: true });
  const up = () => fetch(`${base}/tools/preview-moves.html`).then((r) => r.ok, () => false);
  let server = null;
  if (!(await up())) {
    server = spawn("npx", ["vite", "--port", String(port), "--host", "127.0.0.1"], { env: { ...process.env, PLAYNES_TEST: "3", PLAYNES_ENGINE: "three" }, stdio: "ignore", detached: true });
    for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
  }
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const one = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const i = j.indexOf("="), name = j.slice(0, i), q = new URLSearchParams(j.slice(i + 1)), n = +(q.get("n") ?? 12), cols = +(q.get("cols") ?? 6);
      const p = await b.newPage({ viewport: { width: cols * +(q.get("w") ?? 300), height: Math.ceil(n / cols) * +(q.get("h") ?? 420) } });
      p.on("pageerror", (e) => console.log(name, "ERR", e.message.slice(0, 300)));
      await p.goto(`${base}/tools/preview-moves.html?${q}`);
      await p.waitForFunction(() => document.title === "ready", null, { timeout: 90000 }).catch(() => console.log(name, "never ready"));
      await p.screenshot({ path: path.join(out, `${name}.png`) });
      const r = await p.evaluate(() => window.result);
      if (r) console.log(name, r.secs, "s", JSON.stringify(r.note ?? r.worst));
      await p.close();
    }
  };
  await Promise.all([one(), one(), one()]);
  await b.close();
  if (server && !process.env.KEEP) process.kill(-server.pid);
})().catch((e) => { console.log("failed", e.message.slice(0, 300)); process.exit(1); });
