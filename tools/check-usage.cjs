// Browser check of the map usage page (tools/usage) with pretend Google answers:
// node tools/check-usage.cjs [picture folder]
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
(async () => {
  const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
  const html = fs.readFileSync(path.join(__dirname, "usage/index.html"), "utf8"), at = "https://example.test/Playnes/usage/";
  let bad = 0; const ok = (n, v) => { console.log((v ? "ok   " : "FAIL ") + n); if (!v) bad++; };
  const b = await chromium.launch();
  const open = async (answer, opts = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...opts }), asked = [], errs = [];
    await c.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.hostname === "example.test") return r.fulfill({ contentType: "text/html", body: html });
      if (u.hostname === "accounts.google.com") { asked.push(u); const to = u.searchParams.get("redirect_uri") + "#access_token=pretend&state=" + u.searchParams.get("state"); return r.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(to)})</script>` }); }
      if (u.hostname === "monitoring.googleapis.com") { asked.push(u); const a = answer(u.searchParams.get("filter"), u); return r.fulfill({ status: a.status || 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, contentType: "application/json", body: JSON.stringify(a.body) }); }
      return r.abort();
    });
    const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); await p.goto(at); return { p, asked, errs };
  };
  const setup = async (p, pid = "sample-project-1") => { await p.fill("#pid", pid); await p.fill("#cid", "123-abc.apps.googleusercontent.com"); await p.click("#save"); };
  const now = Date.now(), pts = (list) => list.map(([h, v]) => ({ interval: { endTime: new Date(now - h * 3600e3).toISOString() }, value: { int64Value: String(v) } }));
  const google = (used, cap = 10000) => (f) => ({ body: { timeSeries: f.includes("net_usage") ? [{ metric: { labels: { quota_metric: "tile.googleapis.com/3d_root" } }, points: pts([[1, used - 20], [2, 20]]) }, { metric: { labels: { quota_metric: "tile.googleapis.com/2d_requests" } }, points: pts([[1, 50]]) }] : f.includes("request_count") ? [{ resource: { labels: { method: "Tiles.GetFile" } }, points: pts([[1, 98765]]) }] : [{ metric: { labels: { quota_metric: "tile.googleapis.com/3d_root", limit_name: "RootPerDay" } }, points: pts([[1, cap]]) }] } });
  const text = (p) => p.innerText("main");

  let { p, asked, errs } = await open(google(120));
  ok("first visit shows the setup", await p.isVisible("#setup") && !(await p.isVisible("#go")));
  await p.click("#example"); ok("the example says it is one", await p.isVisible("#sample")); if (out) await p.screenshot({ path: out + "/example.png", fullPage: false });
  await p.fill("#pid", "Not An Id"); await p.click("#save"); ok("a wrong Project ID is caught", (await text(p)).includes("doesn't look like a Project ID"));
  await setup(p); await p.waitForSelector(".big"); let t = await text(p);
  ok("asks Google only to look", asked[0].searchParams.get("scope") === "https://www.googleapis.com/auth/monitoring.read");
  ok("counts the 3D map only", /^120 /m.test(t) && !(await p.isVisible("#sample")));
  ok("says nothing to pay", t.includes("Nothing to pay") || t.includes("Free so far"));
  ok("warns about a high daily limit", t.includes("up to 10,000 openings a day"));
  ok("the sign-in isn't left in the address", !(await p.url()).includes("access_token") && !JSON.stringify(await p.evaluate(() => ({ ...localStorage, ...sessionStorage }))).includes("pretend"));
  ok("no sideways scrolling", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (out) await p.screenshot({ path: out + "/phone.png", fullPage: true });
  await p.reload(); ok("the last numbers show at once next time", (await text(p)).includes("120") && !(await p.isVisible("#setup"))); ok("no page errors", !errs.length);

  ({ p } = await open(google(1500, 30), { colorScheme: "dark" })); await setup(p); await p.waitForSelector(".big"); t = await text(p);
  ok("over the free amount: 500 more = $3.00", t.includes("about $3.00 so far")); ok("a safe daily limit is recognised", t.includes("Your safety limit is on"));
  if (out) await p.screenshot({ path: out + "/dark.png", fullPage: true });
  // What really happened, 23 Dec 2026: the free pieces' counter has "3d" in its name too, and was read as an $8,442 bill.
  const real = (metrics, limits, calls = []) => (f) => ({ body: { timeSeries: (f.includes("net_usage") ? metrics : f.includes("request_count") ? calls : limits).map(([n, v, l]) => f.includes("request_count") ? { resource: { labels: { method: n } }, points: pts([[1, v]]) } : { metric: { labels: { quota_metric: "tile.googleapis.com/" + n, ...(l ? { limit_name: l } : {}) } }, points: pts([[1, v]]) }) } });
  const see = async (answer) => { ({ p } = await open(answer)); await setup(p); await p.waitForSelector("#out .card"); return text(p); };
  t = await see(real([["3d_tile_requests", 1408042]], [["3d_tile_requests", 12000, "PerMinutePerProject"]], [["Get3DTile", 1408042]]));
  ok("only the pieces known: no bill made up, the list is open", !t.includes("$") && !t.includes("Past the free") && t.includes("can't tell which number") && t.includes("1,408,042") && t.includes("PerMinutePerProject"));
  if (out) await p.screenshot({ path: out + "/unknown.png", fullPage: true });
  t = await see(real([["3d_tile_requests", 1408042], ["3d_tiles", 212]], [["3d_tile_requests", 12000, "PerMinutePerProject"], ["3d_tiles", 10000, "PerDayPerProject"]]));
  ok("pieces and openings: takes the one with a daily limit", /^212 /m.test(t) && !t.includes("Past the free"));
  t = await see(real([["3d_root", 1408042]], [["3d_root", 10000, "PerDayPerProject"]]));
  ok("more in a day than Google allows can't be openings", !t.includes("Past the free") && t.includes("can't tell which number"));
  ({ p } = await open(() => ({ body: {} }))); await setup(p); await p.waitForSelector("#out .card"); ok("no activity: says so, no made-up zero", (await text(p)).includes("no map activity"));
  ({ p } = await open(() => ({ status: 403, body: { error: { message: "Cloud Monitoring API has not been used in project 1 before or it is disabled" } } }))); await setup(p); await p.waitForFunction(() => document.querySelector("#msg").innerText.includes("still off")); ok("explains when the API is off", true);
  await b.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 300)); process.exit(1); });
