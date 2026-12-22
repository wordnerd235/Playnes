// Prints one playne's cabin numbers (src/next/rig-<id>.ts) for the Python tools.
import { createServer } from "vite";
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", logLevel: "error" });
const { RIGS } = await server.ssrLoadModule("/src/next/rigs.ts");
process.stdout.write(JSON.stringify(RIGS[process.argv[2]].cabin));
await server.close();
