// Save file: the player's progress and their pilot (the avatar from "My pilot") in one small
// file to download and keep, and to load back on this or another device (owner, 22 Dec 2026:
// a file instead of copying a backup code), and the game's settings (owner, 24 Dec 2026), but never the map keys.
// The iPad's Home Screen app keeps its own storage apart from Safari's, so this is also how
// progress moves between the two.

import { cleanLook, type AvatarLook } from "../avatar/look.ts";
import { cleanPilots, type SavedPilots } from "../avatar/savedPilots.ts";
import { importCode, restoreProgress, type Progress } from "./progress.ts";
import { settingsForSave, type Settings } from "./settings.ts";

export interface SaveFile {
  game: "Playnes";
  version: 1;
  saved: string;
  progress: Progress;
  pilot: AvatarLook;
  /** The pilots you kept (files from before 23 Dec 2026 have none). */
  pilots?: SavedPilots;
  /** The settings, without the map keys, and the kind of device they were for (files from before 24 Dec 2026 have none). */
  settings?: Partial<Settings>;
  device?: string;
}

export function makeSave(p: Progress, pilot: AvatarLook, pilots: SavedPilots = { list: [], active: null }, now = new Date(), settings?: Settings, device?: string): SaveFile {
  return { game: "Playnes", version: 1, saved: now.toISOString(), progress: JSON.parse(JSON.stringify(p)), pilot: cleanLook(pilot), pilots, ...(settings ? { settings: settingsForSave(settings), device } : {}) };
}

export function saveFileName(now = new Date()): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `playnes-save-${d}.json`;
}

/** A save file's text (or an old "PLAYNES-..." backup code): what it holds, or null. */
export function readSave(text: string, device?: string): { progress: Progress; pilot: AvatarLook | null; pilots: SavedPilots | null; settings: Partial<Settings> | null } | null {
  const t = text.trim();
  if (t.startsWith("PLAYNES-")) {
    const p = importCode(t);
    return p ? { progress: p, pilot: null, pilots: null, settings: null } : null;
  }
  try {
    const j = JSON.parse(t) as Partial<SaveFile>;
    if (j?.game !== "Playnes" || typeof j.progress !== "object" || !j.progress) return null;
    const progress = restoreProgress(j.progress);
    if (!progress) return null;
    return { progress, pilot: j.pilot ? cleanLook(j.pilot) : null, pilots: j.pilots ? cleanPilots(j.pilots) : null, settings: j.settings ? settingsForSave(j.settings, j.device === device) : null };
  } catch {
    return null;
  }
}

/**
 * Hand the file to the player: the share sheet where there is one (iPad: "Save to Files"),
 * else a normal download. Resolves to how it went.
 */
export async function deliverSave(save: SaveFile): Promise<"shared" | "downloaded" | "cancelled"> {
  const name = saveFileName(new Date(save.saved));
  const text = JSON.stringify(save, null, 1);
  const file = typeof File === "function" ? new File([text], name, { type: "application/json" }) : null;
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (file && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "Playnes save" });
      return "shared";
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return "cancelled";
      /* fall through to a download */
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
