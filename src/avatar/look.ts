// The player's avatar: how it looks (chosen on the "My pilot" screen), saved on this device.
// Everything is a choice from a short list, so a saved look can always be rebuilt and an old
// save with a removed option falls back to the default for that part.

export const SKIN = ["#f6d7c3", "#eec19f", "#d9a47c", "#b97b52", "#8d5a3b", "#5e3b28"] as const;
export const HAIR_COLOR = ["#1f1a17", "#4a2f1d", "#8a5a33", "#c8954f", "#e8cf8f", "#b5462a", "#9aa0a6", "#f2f2ef", "#3a6fd8", "#d85aa8"] as const;
export const CLOTH = ["#2f6fdf", "#1f3f8f", "#d9412f", "#f2b632", "#2e9e5b", "#7a4fc2", "#f07fae", "#f6f6f2", "#3a3d42", "#8a6a4a", "#2bb3c0", "#f08a2c"] as const;

export const HAIR_STYLES = ["short", "buzz", "spiky", "curly", "long", "ponytail", "bun", "none"] as const;
export const HATS = ["none", "pilotCap", "headset", "helmet", "baseball", "beanie"] as const;
export const EYES = ["round", "happy", "wide"] as const;
export const BUILDS = ["small", "medium", "tall"] as const;

export type HairStyle = (typeof HAIR_STYLES)[number];
export type Hat = (typeof HATS)[number];
export type Eyes = (typeof EYES)[number];
export type Build = (typeof BUILDS)[number];

export interface AvatarLook {
  name: string;
  build: Build;
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyes: Eyes;
  glasses: boolean;
  hat: Hat;
  /** Shirt / jacket, trousers, shoes. */
  top: string;
  bottom: string;
  shoes: string;
  /** Pilot's jacket with gold stripes on the cuffs (otherwise a T-shirt). */
  jacket: boolean;
}

export const DEFAULT_LOOK: AvatarLook = {
  name: "Captain",
  build: "medium",
  skin: SKIN[1],
  hairStyle: "short",
  hairColor: HAIR_COLOR[1],
  eyes: "round",
  glasses: false,
  hat: "pilotCap",
  top: CLOTH[1],
  bottom: CLOTH[8],
  shoes: CLOTH[8],
  jacket: true,
};

const KEY = "playnes.avatar.v1";

const pick = <T>(list: readonly T[], v: unknown, d: T): T => (list.includes(v as T) ? (v as T) : d);

/** A saved or received look, with anything unknown replaced by the default. */
export function cleanLook(raw: unknown): AvatarLook {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_LOOK;
  const name = typeof r.name === "string" ? r.name.replace(/[^\p{L}\p{N} '\-.]/gu, "").trim().slice(0, 16) : "";
  return {
    name: name || d.name,
    build: pick(BUILDS, r.build, d.build),
    skin: pick(SKIN, r.skin, d.skin),
    hairStyle: pick(HAIR_STYLES, r.hairStyle, d.hairStyle),
    hairColor: pick(HAIR_COLOR, r.hairColor, d.hairColor),
    eyes: pick(EYES, r.eyes, d.eyes),
    glasses: r.glasses === true,
    hat: pick(HATS, r.hat, d.hat),
    top: pick(CLOTH, r.top, d.top),
    bottom: pick(CLOTH, r.bottom, d.bottom),
    shoes: pick(CLOTH, r.shoes, d.shoes),
    jacket: typeof r.jacket === "boolean" ? r.jacket : d.jacket,
  };
}

export function loadLook(): AvatarLook {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return cleanLook(JSON.parse(raw));
  } catch {
    /* storage unavailable */
  }
  return { ...DEFAULT_LOOK };
}

export function saveLook(l: AvatarLook): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(cleanLook(l)));
  } catch {
    /* storage unavailable */
  }
}

/** A random look (the dice button). */
export function randomLook(rand: () => number = Math.random): AvatarLook {
  const r = <T>(l: readonly T[]) => l[Math.floor(rand() * l.length)];
  return cleanLook({
    name: loadLook().name,
    build: r(BUILDS),
    skin: r(SKIN),
    hairStyle: r(HAIR_STYLES),
    hairColor: r(HAIR_COLOR),
    eyes: r(EYES),
    glasses: rand() < 0.25,
    hat: r(HATS),
    top: r(CLOTH),
    bottom: r(CLOTH),
    shoes: r(CLOTH),
    jacket: rand() < 0.5,
  });
}

/** Body measurements for a build (metres). The figure's eye height drives the first-person camera. */
export function bodySize(b: Build): { height: number; scale: number } {
  const scale = b === "small" ? 0.78 : b === "tall" ? 1.08 : 1;
  return { height: 1.72 * scale, scale };
}
