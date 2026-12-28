import { defineConfig, type Plugin } from "vite";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { squeeze, SQUEEZE } from "./scripts/next/squeeze.mjs";

// Content fingerprints for the playne models and pictures, so a changed file gets a new
// address and no cache can keep showing the old one: the build writes each file a second time
// under a name with its fingerprint ("models/ch47.glb" -> "models/ch47.1a2b3c4d.glb", see
// src/assets.ts). Unchanged files keep their address (no re-download).
function assetVersions(dir = "public/models", prefix = "models", made = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) Object.assign(out, assetVersions(full, `${prefix}/${name}`, made));
    else if (/\.(glb|webp)$/.test(name)) out[`${prefix}/${name}`] = createHash("sha1").update(readFileSync(full)).update(made).digest("hex").slice(0, 8);
  }
  return out;
}

// Relative base so the build works from any static host path (e.g. GitHub Pages /Playnes/).
const sha = (process.env.GITHUB_SHA ?? "local").slice(0, 7);
const date = new Date().toISOString().slice(0, 16).replace("T", " ");

// The test copy (PLAYNES_TEST=1, published at .../Playnes/test/): its own saved progress
// (see src/testCopy.ts) and a service worker that caches nothing, so every reload shows the
// newest test version and the stable game's offline cache is never involved.
const testCopy = ["1", "2", "3"].includes(process.env.PLAYNES_TEST ?? "");
// Test2 (PLAYNES_TEST=2, published at .../Playnes/test2/): the three.js engine
// (docs/PLAN-test2-threejs.md). PLAYNES_ENGINE=three swaps the entry point, so that build
// carries no Cesium at all.
const test2 = process.env.PLAYNES_TEST === "2";
// Test3 (PLAYNES_TEST=3, published at .../Playnes/test3/): Test2's engine plus the new playne
// models and the new pilot. Its own modules (src/next/) and files (public-next/) replace the
// others' in this build only, so Test2, the test copy and the game keep theirs.
const test3 = process.env.PLAYNES_TEST === "3";
const NEXT_FILES = "public-next";
const NEXT_MODULES: Record<string, string> = {
  "/src/data/rigs.ts": "/src/next/rigs.ts",
  "/src/avatar/rig.ts": "/src/next/rig.ts",
  "/src/avatar/actor.ts": "/src/next/actor.ts",
  "/src/avatar/glbCache.ts": "/src/next/glbCache.ts",
  "/src/avatar/figure.ts": "/src/next/figure.ts",
  "/src/avatar/moves.ts": "/src/next/moves.ts",
};
const engine = process.env.PLAYNES_ENGINE === "three" ? "three" : "cesium";
function engineEntry(): Plugin {
  return {
    name: "playnes-engine-entry",
    // Before Vite's own resolver, so the module swap below sees every import.
    enforce: "pre",
    // "pre": before Vite reads the page's scripts, so the three.js entry is what gets built.
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        if (engine !== "three") return html;
        return html.replace('src="/src/main.ts"', 'src="/src/engine/three/main3.ts"');
      },
    },
    // The three.js copy runs the same game with its own worlds: the Cesium world module (and
    // Cesium's own setup and styles) are swapped out, so none of Cesium's renderer is built in.
    async resolveId(source, importer, options) {
      if (engine !== "three" || !importer) return null;
      if (source.endsWith("cesium/Build/Cesium/Widgets/widgets.css")) return "\0playnes-empty.css";
      const r = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!r) return null;
      const id = r.id.replace(/\\/g, "/");
      if (id.endsWith("/src/world/world.ts")) return this.resolve("/src/engine/three/world3.ts", importer, { ...options, skipSelf: true });
      if (id.endsWith("/src/cesium-base.ts")) return "\0playnes-empty.js";
      if (test3 && !importer.replace(/\\/g, "/").includes("/src/next/")) {
        for (const [from, to] of Object.entries(NEXT_MODULES)) if (id.endsWith(from)) return this.resolve(to, importer, { ...options, skipSelf: true });
      }
      return null;
    },
    // The development server: Test3's own files first, then the usual ones.
    configureServer(server) {
      if (!test3) return;
      server.middlewares.use((req, res, next) => {
        const f = join(NEXT_FILES, decodeURIComponent((req.url ?? "").split("?")[0]));
        if (existsSync(f) && statSync(f).isFile()) res.setHeader("content-type", "application/octet-stream").end(readFileSync(f));
        else next();
      });
    },
    load(id) {
      if (id === "\0playnes-empty.css" || id === "\0playnes-empty.js") return "";
      return null;
    },
  };
}
function testServiceWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "playnes-test-sw",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      if (!testCopy) return;
      writeFileSync(
        join(outDir, "sw.js"),
        // (Always the newest files from the network; "Save for offline play" is only used without one.)
        readFileSync("scripts/sw-test-copy.js", "utf8").replace("__SAVED__", SAVED),
      );
    },
  };
}

/** Where a test copy keeps what "Save for offline play" fetched. */
const SAVED = `playnes-test${process.env.PLAYNES_TEST}-saved`;

const ASSET_V = { ...assetVersions(), ...assetVersions("public/sprites", "sprites"), ...(test3 ? { ...assetVersions(`${NEXT_FILES}/models`, "models", SQUEEZE), ...assetVersions(`${NEXT_FILES}/menu`, "menu") } : {}) };

/** Write a copy of every fingerprinted file under its fingerprinted name. */
function fingerprintedCopies(): Plugin {
  let outDir = "dist";
  return {
    name: "playnes-fingerprinted-assets",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    async closeBundle() {
      if (test3) {
        cpSync(NEXT_FILES, outDir, { recursive: true });
        // The playnes go out packed (about 40% less to download). The pilot kit has its own reader.
        for (const name of readdirSync(`${NEXT_FILES}/models`)) {
          if (!name.endsWith(".glb") || name === "pilot-kit.glb") continue;
          const small = await squeeze(readFileSync(join(NEXT_FILES, "models", name)));
          if (small) writeFileSync(join(outDir, "models", name), small);
        }
      }
      for (const [key, v] of Object.entries(ASSET_V)) {
        const from = join(outDir, key);
        if (existsSync(from)) copyFileSync(from, join(outDir, key.replace(/(\.[a-z0-9]+)$/i, `.${v}$1`)));
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [engineEntry(), testServiceWorker(), fingerprintedCopies()],
  define: {
    __TEST__: JSON.stringify(testCopy),
    __SAVED__: JSON.stringify(testCopy ? SAVED : ""),
    __TEST2__: JSON.stringify(test2),
    __TEST3__: JSON.stringify(test3),
    __ENGINE__: JSON.stringify(engine),
    __BUILD__: JSON.stringify(`${sha} · ${date} UTC`),
    __ASSET_V__: JSON.stringify(ASSET_V),
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 6000,
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
