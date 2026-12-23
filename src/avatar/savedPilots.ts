// Pilots you keep (owner, 23 Dec 2026: "saving/editing/deleting pilot configs and accessing with a
// picker on the config screen so a custom pilot isn't accidentally changed or randomized"). The My
// pilot screen always edits the pilot you play as (look.ts); a kept one only changes when you say so.
import { cleanLook, type AvatarLook } from "./look.ts";

export interface SavedPilot {
  id: string;
  look: AvatarLook;
}
export interface SavedPilots {
  list: SavedPilot[];
  /** The kept pilot you picked last (or saved last): "Save changes" and "Delete" are about it. */
  active: string | null;
}

export const MOST_PILOTS = 12;
const KEY = "playnes.pilots.v1";

/** Anything stored or loaded from a file, made safe. */
export function cleanPilots(raw: unknown): SavedPilots {
  const r = (raw && typeof raw === "object" ? raw : {}) as { list?: unknown; active?: unknown };
  const seen = new Set<string>(), list: SavedPilot[] = [];
  for (const p of Array.isArray(r.list) ? r.list : []) {
    const id = (p as SavedPilot | null)?.id;
    if (typeof id !== "string" || !/^[a-z0-9]{1,16}$/.test(id) || seen.has(id) || list.length >= MOST_PILOTS) continue;
    seen.add(id);
    list.push({ id, look: cleanLook((p as SavedPilot).look) });
  }
  return { list, active: typeof r.active === "string" && seen.has(r.active) ? r.active : null };
}

export function loadPilots(): SavedPilots {
  try {
    return cleanPilots(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return { list: [], active: null };
  }
}

export function storePilots(p: SavedPilots): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable */
  }
}

export const sameLook = (a: AvatarLook, b: AvatarLook): boolean => JSON.stringify(cleanLook(a)) === JSON.stringify(cleanLook(b));
export const activePilot = (p: SavedPilots): SavedPilot | null => p.list.find((q) => q.id === p.active) ?? null;
/** Is this look safely kept? */
export const isKept = (p: SavedPilots, look: AvatarLook): boolean => p.list.some((q) => sameLook(q.look, look));

/** Keep this look as a new pilot (null: the list is full). */
export function addPilot(p: SavedPilots, look: AvatarLook): SavedPilots | null {
  if (p.list.length >= MOST_PILOTS) return null;
  let n = 1;
  while (p.list.some((q) => q.id === `p${n}`)) n++;
  return { list: [...p.list, { id: `p${n}`, look: cleanLook(look) }], active: `p${n}` };
}

export const updatePilot = (p: SavedPilots, look: AvatarLook): SavedPilots => ({ ...p, list: p.list.map((q) => (q.id === p.active ? { ...q, look: cleanLook(look) } : q)) });
export const deletePilot = (p: SavedPilots): SavedPilots => ({ list: p.list.filter((q) => q.id !== p.active), active: null });
