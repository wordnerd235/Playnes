// "Fly with friends": start a group (get a code to share) or join one (type the code), see
// who's in it, join up with a friend in the air, leave.

import { AIRCRAFT } from "../data/aircraft.ts";
import { distance } from "../sim/geo.ts";
import type { LatLon } from "../sim/geo.ts";
import { cleanCode, makeCode, type NetSession } from "../net/session.ts";
import type { AvatarLook } from "../avatar/look.ts";

export interface GroupPanelOpts {
  net: NetSession;
  look: AvatarLook;
  /** Where you are (in a flight), to show how far away friends are. */
  me?: () => LatLon | null;
  /** In a flight: join up with a friend. */
  flyTo?: (id: string) => void;
  /** In a flight: watch a friend's playne. */
  watch?: (id: string) => void;
  /** Open the quick messages. */
  say?: () => void;
  sfx: () => void;
  onClose?: () => void;
}

export class GroupPanel {
  private el: HTMLElement | null = null;
  private typing = false;
  private opts: GroupPanelOpts | null = null;
  private timer = 0;
  private unlisten: (() => void) | null = null;

  get open(): boolean {
    return !!this.el;
  }

  show(o: GroupPanelOpts): void {
    this.close();
    this.opts = o;
    this.typing = false;
    const el = document.createElement("div");
    el.className = "pause-overlay group-panel";
    this.el = el;
    document.body.append(el);
    this.unlisten = o.net.listen(() => this.render());
    this.render();
    // Distances change as everyone flies.
    this.timer = window.setInterval(() => this.renderList(), 1000);
  }

  close(): void {
    clearInterval(this.timer);
    this.unlisten?.();
    this.unlisten = null;
    this.el?.remove();
    this.el = null;
    const cb = this.opts?.onClose;
    this.opts = null;
    cb?.();
  }

  private render(): void {
    const o = this.opts, el = this.el;
    if (!o || !el) return;
    const net = o.net;
    const name = o.look.name || "Pilot";
    let body = "";
    if (net.status === "connecting") body = `<p class="pause-note">Connecting…</p>`;
    else if (net.status === "ready") {
      body = `<p class="group-code-label">Your group's code</p><div class="group-code">${net.code}</div>
        <p class="pause-note">${net.isHost ? "Friends tap <b>Fly with friends</b>, then <b>Join a group</b>, and type this code. Then pick an airport: they'll start there with you." : "You're in! You'll start where the group's leader is flying."}</p>
        <div class="group-list"></div>
        <div class="pause-actions"><button type="button" class="btn secondary" data-a="leave">Leave group</button>${o.say && net.friends.size ? `<button type="button" class="btn secondary" data-a="say">💬 Say</button>` : ""}<button type="button" class="btn primary" data-a="done">Done</button></div>`;
    } else if (this.typing) {
      body = `<p class="pause-note">Type the code your friend sees (like BLUE-TIGER-42).</p>
        <input class="group-input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="BLUE-TIGER-42">
        <p class="group-error" hidden></p>
        <div class="pause-actions"><button type="button" class="btn secondary" data-a="back">Back</button><button type="button" class="btn primary" data-a="join">Join</button></div>`;
    } else {
      body = `${net.status === "error" ? `<p class="group-error">${escapeHtml(net.error)}</p>` : `<p class="pause-note">Fly together with up to 3 friends on other iPads or computers. Everyone needs the internet.</p>`}
        <div class="group-choices"><button type="button" class="btn primary" data-a="start">Start a group</button><button type="button" class="btn primary" data-a="type">Join a group</button></div>
        <div class="pause-actions"><button type="button" class="btn secondary" data-a="done">Close</button></div>`;
    }
    el.innerHTML = `<div class="pause-card group-card"><div class="arrival-icon">👥</div><h1>Fly with friends</h1>${body}</div>`;
    this.renderList();
    const input = el.querySelector(".group-input") as HTMLInputElement | null;
    if (input) {
      input.focus();
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") void this.join(input.value, name);
      });
    }
    el.onclick = (e) => {
      const b = (e.target as HTMLElement).closest("button");
      const act = b?.dataset.a;
      if (!act) return;
      o.sfx();
      if (act === "done") this.close();
      else if (act === "leave") {
        net.leave();
        this.render();
      } else if (act === "type") {
        this.typing = true;
        this.render();
      } else if (act === "back") {
        this.typing = false;
        this.render();
      } else if (act === "start") void this.start(name);
      else if (act === "join") void this.join(input?.value ?? "", name);
      else if (act === "fly" && b?.dataset.id && o.flyTo) {
        o.flyTo(b.dataset.id);
        this.close();
      } else if (act === "watch" && b?.dataset.id && o.watch) {
        const id = b.dataset.id;
        this.close();
        o.watch(id);
      } else if (act === "say" && o.say) {
        const say = o.say;
        this.close();
        say();
      }
    };
  }

  private renderList(): void {
    const o = this.opts, list = this.el?.querySelector(".group-list");
    if (!o || !list) return;
    const net = o.net;
    const me = o.me?.() ?? null;
    const rows: { key: string; html: string }[] = [{ key: "me", html: `<span class="group-name">${escapeHtml(o.look.name || "Pilot")} (you)${net.isHost ? " ⭐" : ""}</span>` }];
    for (const f of net.friends.values()) {
      const s = net.stateOf(f);
      const ac = s ? AIRCRAFT.find((a) => a.id === s.ac)?.model ?? "" : "";
      const far = s && me ? `${Math.round(distance(me, s) / 1852)} nm away` : s ? (s.og ? "on the ground" : "flying") : "getting ready…";
      const fly = (s && o.watch ? `<button type="button" class="btn small" data-a="watch" data-id="${f.id}">Watch</button>` : "") + (s && o.flyTo ? `<button type="button" class="btn small" data-a="fly" data-id="${f.id}">Fly to</button>` : "");
      rows.push({ key: f.id + (fly ? "+" : ""), html: `<span class="group-name">${escapeHtml(f.name)}${f.id === net.host ? " ⭐" : ""}</span><span class="group-info">${escapeHtml(ac)}${ac ? " · " : ""}${far}</span>${fly}` });
    }
    if (!net.friends.size) rows.push({ key: "empty", html: "Waiting for friends to join…" });
    // Update the rows in place (a button being tapped must not be replaced under the finger).
    const keys = rows.map((r) => r.key).join(",");
    if ((list as HTMLElement).dataset.keys !== keys) {
      (list as HTMLElement).dataset.keys = keys;
      list.innerHTML = rows.map((r) => `<div class="group-row${r.key === "me" ? " me" : r.key === "empty" ? " empty" : ""}">${r.html}</div>`).join("");
      return;
    }
    rows.forEach((r, i) => {
      const row = list.children[i] as HTMLElement | undefined;
      const info = row?.querySelector(".group-info");
      const fresh = document.createElement("div");
      fresh.innerHTML = r.html;
      const newInfo = fresh.querySelector(".group-info");
      if (info && newInfo && info.textContent !== newInfo.textContent) info.textContent = newInfo.textContent;
      const name = row?.querySelector(".group-name"), newName = fresh.querySelector(".group-name");
      if (name && newName && name.textContent !== newName.textContent) name.textContent = newName.textContent;
    });
  }

  private async start(name: string): Promise<void> {
    const o = this.opts;
    if (!o) return;
    // A fresh code; if it happens to be in use, try another.
    for (let i = 0; i < 3; i++) {
      try {
        await o.net.open("host", makeCode(), name, o.look);
        return;
      } catch {
        if (!o.net.error.includes("in use")) return;
      }
    }
  }

  private async join(typed: string, name: string): Promise<void> {
    const o = this.opts;
    if (!o) return;
    const code = cleanCode(typed);
    const err = this.el?.querySelector(".group-error") as HTMLElement | null;
    if (!code) {
      if (err) {
        err.hidden = false;
        err.textContent = "That doesn't look like a code. It's two words and a number, like BLUE-TIGER-42.";
      }
      return;
    }
    this.typing = false;
    try {
      await o.net.open("join", code, name, o.look);
    } catch {
      /* the panel shows the reason */
    }
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
