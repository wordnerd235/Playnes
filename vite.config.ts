import { defineConfig, type Plugin } from "vite";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Content fingerprints for the playne models and pictures, so a changed file gets a new
// address and no cache can keep showing the old one: the build writes each file a second time
// under a name with its fingerprint ("models/ch47.glb" -> "models/ch47.1a2b3c4d.glb", see
// src/assets.ts). Unchanged files keep their address (no re-download).
function assetVersions(dir = "public/models", prefix = "models"): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) Object.assign(out, assetVersions(full, `${prefix}/${name}`));
    else if (/\.(glb|webp)$/.test(name)) out[`${prefix}/${name}`] = createHash("sha1").update(readFileSync(full)).digest("hex").slice(0, 8);
  }
  return out;
}

// Relative base so the build works from any static host path (e.g. GitHub Pages /Playnes/).
const sha = (process.env.GITHUB_SHA ?? "local").slice(0, 7);
const date = new Date().toISOString().slice(0, 16).replace("T", " ");

// The test copy (PLAYNES_TEST=1, published at .../Playnes/test/): its own saved progress
// (see src/testCopy.ts) and a service worker that caches nothing, so every reload shows the
// newest test version and the stable game's offline cache is never involved.
const testCopy = process.env.PLAYNES_TEST === "1" || process.env.PLAYNES_TEST === "2";
// Test2 (PLAYNES_TEST=2, published at .../Playnes/test2/): the three.js engine
// (docs/PLAN-test2-threejs.md). PLAYNES_ENGINE=three swaps the entry point, so that build
// carries no Cesium at all.
const test2 = process.env.PLAYNES_TEST === "2";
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
      return null;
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
        `// Playnes TEST copy: no offline cache; always the newest files from the network.\nself.addEventListener("install", () => self.skipWaiting());\nself.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));\n`,
      );
    },
  };
}

const ASSET_V = { ...assetVersions(), ...assetVersions("public/sprites", "sprites") };

/** Write a copy of every fingerprinted file under its fingerprinted name. */
function fingerprintedCopies(): Plugin {
  let outDir = "dist";
  return {
    name: "playnes-fingerprinted-assets",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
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
    __TEST2__: JSON.stringify(test2),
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
