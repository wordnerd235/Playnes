// The test copies' service worker (vite.config.ts writes it as sw.js, with the copy's own name filled in).
// With internet everything comes fresh from the network, always the newest version, and nothing is kept here.
// Only what "Save for offline play" put by (src/game/offline.ts) is used, and only when the network doesn't answer.
const SAVED = "__SAVED__";
/** Is anything saved? (Not known yet right after this worker starts.) Without it no request is touched at all. */
let saved;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  if (e.data === "saved") saved = true;
});

async function kept(req) {
  const c = await caches.open(SAVED), loose = { ignoreVary: true, ignoreSearch: true };
  return (await c.match(req, { ignoreVary: true })) ?? (await c.match(req, loose)) ?? (req.mode === "navigate" ? c.match("./", loose) : undefined);
}

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function answer(req) {
  saved ??= await caches.has(SAVED);
  // The page itself: when the device has stopped the game and opens it again, the connection can take a moment to be back.
  // Asked only once, the saved page came up, an older version, and its files were then asked of the network, where they
  // are long gone: a white page (owner's iPad, 2 Jan 2027). So it is asked three times, over two seconds.
  if (req.mode === "navigate") {
    for (const ms of [500, 1500]) {
      const r = await fetch(req).catch(() => null);
      if (r) return r;
      await wait(ms);
    }
  }
  if (!saved) return fetch(req);
  if (!navigator.onLine) {
    const r = await kept(req);
    if (r) return r;
  }
  try {
    const r = await fetch(req);
    // (And a saved page gets the saved files it names, also when the network no longer has them.)
    return r.status === 404 ? ((await kept(req)) ?? r) : r;
  } catch (e) {
    const r = await kept(req);
    if (r) return r;
    throw e;
  }
}

self.addEventListener("fetch", (e) => {
  if ((saved === false && e.request.mode !== "navigate") || e.request.method !== "GET" || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(answer(e.request));
});
