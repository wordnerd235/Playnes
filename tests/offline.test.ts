import { describe, expect, it, vi } from "vitest";
import { codeFiles, voiceFiles } from "../src/game/offline.ts";
import { findVoiceList } from "../src/audio/voiceList.ts";

describe("saving for offline play", () => {
  it("finds the game's own code files in its code, each once", () => {
    const code = `const d=["assets/main-D6b4nivr.js","assets/main-CU2pTjbX.css"];import("./google-CDx3n3CL.js");import{a}from"./chunk-GWE2HRAQ.js";new Worker("/x/assets/etcWorker-CpiWRdpP.js");import("./google-CDx3n3CL.js");"models/a.glb";"./sw.js"`;
    expect(codeFiles(code)).toEqual(["main-D6b4nivr.js", "main-CU2pTjbX.css", "google-CDx3n3CL.js", "chunk-GWE2HRAQ.js", "etcWorker-CpiWRdpP.js"]);
  });
  it("keeps the game's own lines and those of airports on the offline map", () => {
    const m = { a: "1.mp3", b: "TRI/2.mp3", c: "LAX/3.mp3" };
    expect(voiceFiles(m, { bounds: { south: 30, north: 40, west: -90, east: -75 } } as never)).toEqual(["1.mp3", "TRI/2.mp3"]);
  });
  it("takes the recordings next door when this copy has none", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => (asked.push(u), new Response(u.startsWith("../test/") ? '{"k":"1.mp3"}' : "", { status: u.startsWith("../test/") ? 200 : 404 })));
    expect(await findVoiceList()).toEqual({ base: "../test/audio/voice/", files: { k: "1.mp3" } });
    expect(asked).toHaveLength(2);
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("no internet")));
    expect(await findVoiceList()).toBeNull();
    vi.unstubAllGlobals();
  });
});
