// The "My pilots" row on the My pilot screen: pick a pilot you kept, keep this one, save changes to
// one, delete one. After a pick or the dice, "Undo" brings back a pilot that wasn't kept yet.
import { activePilot, addPilot, deletePilot, isKept, loadPilots, MOST_PILOTS, sameLook, storePilots, updatePilot } from "../avatar/savedPilots.ts";
import type { AvatarLook } from "../avatar/look.ts";
import { clear, h } from "./dom.ts";

export interface PilotPicker {
  el: HTMLElement;
  /** Draw it again for this look. */
  draw(look: AvatarLook): void;
  /** Call before the dice replaces the look: a pilot that isn't kept can be brought back. */
  replacing(look: AvatarLook): void;
}

export function pilotPicker(use: (look: AvatarLook) => void, click: () => void): PilotPicker {
  const el = h("div.pilot-saved");
  let pilots = loadPilots(), now: AvatarLook | null = null, undo: AvatarLook | null = null, sure = false;
  const button = (cls: string, text: string, go: () => void) => h(`button.pilot-chip${cls}`, { type: "button", onclick: () => { click(); go(); } }, text);
  const store = (p: typeof pilots) => { pilots = p; storePilots(p); undo = null; sure = false; draw(now!); };
  const replacing = (look: AvatarLook) => { undo = isKept(pilots, look) ? null : look; };
  const draw = (look: AvatarLook) => {
    now = look;
    const mine = activePilot(pilots), changed = !!mine && !sameLook(mine.look, look), kept = isKept(pilots, look);
    clear(el);
    el.append(
      h("div.pilot-chips", {}, pilots.list.length
        ? pilots.list.map((p) => button(p === mine ? (changed ? ".edited" : ".on") : "", p.look.name, () => {
            if (!sameLook(p.look, look)) replacing(look);
            pilots = { ...pilots, active: p.id };
            storePilots(pilots);
            sure = false;
            use({ ...p.look });
          }))
        : [h("span.pilot-none", {}, "None saved yet")]),
      h("div.pilot-chips", {}, [
        changed && button(".do", `Save changes to ${mine!.look.name}`, () => store(updatePilot(pilots, look))),
        !kept && pilots.list.length < MOST_PILOTS && button(".do", pilots.list.length ? "Save as a new pilot" : "Save this pilot", () => store(addPilot(pilots, look) ?? pilots)),
        undo && button(".do", "Undo", () => { const back = undo!; undo = null; use(back); }),
        mine && button(".do.del", sure ? `Yes, delete ${mine.look.name}` : "Delete", () => { if (sure) return store(deletePilot(pilots)); sure = true; draw(look); }),
      ].filter((b): b is HTMLButtonElement => !!b)),
    );
  };
  return { el, draw, replacing };
}
