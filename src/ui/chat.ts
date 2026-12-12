// Quick messages between friends: a short list of phrases to pick from (nothing typed, so
// nothing unkind can be sent), shown for a few seconds at the top of the screen, and the
// "watching a friend" banner. Both float above the flying and walking controls.

import { SAYINGS, type NetSession } from "../net/session.ts";

const el = (tag: string, cls: string, html = ""): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

class Chat {
  private feed: HTMLElement | null = null;
  private picker: HTMLElement | null = null;
  private banner: HTMLElement | null = null;

  /** Show a message ("Ava: Follow me!") for a few seconds. */
  show(who: string, text: string): void {
    if (!this.feed) {
      this.feed = el("div", "chat-feed");
      document.body.append(this.feed);
    }
    const line = el("div", "chat-line");
    const b = document.createElement("b");
    b.textContent = who;
    line.append(b, document.createTextNode(` ${text}`));
    this.feed.append(line);
    while (this.feed.children.length > 3) this.feed.firstElementChild!.remove();
    setTimeout(() => line.classList.add("gone"), 4500);
    setTimeout(() => line.remove(), 5200);
  }

  /** The list of phrases; picking one sends it to the group (and shows it here too). */
  pick(net: NetSession, sfx: () => void): void {
    this.closePicker();
    if (net.status !== "ready") return;
    const p = el("div", "chat-picker");
    p.innerHTML = `<div class="chat-card"><div class="chat-title">Say to your friends</div><div class="chat-grid">${SAYINGS.map((t, i) => `<button type="button" class="chat-say" data-i="${i}">${t}</button>`).join("")}</div><button type="button" class="chat-close" data-i="-1">Close</button></div>`;
    p.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest("button");
      if (!b && e.target !== p) return;
      e.preventDefault();
      const i = b ? Number(b.dataset.i) : -1;
      sfx();
      this.closePicker();
      if (i >= 0) {
        net.say(i);
        this.show("You:", SAYINGS[i]);
      }
    });
    document.body.append(p);
    this.picker = p;
  }

  closePicker(): void {
    this.picker?.remove();
    this.picker = null;
  }

  /** "Watching Ava" with a Stop button (null hides it). */
  watching(name: string | null, onStop: () => void): void {
    this.banner?.remove();
    this.banner = null;
    if (!name) return;
    const b = el("div", "watch-banner");
    const label = el("span", "", "👀 Watching ");
    const who = document.createElement("b");
    who.textContent = name;
    label.append(who);
    const stop = el("button", "watch-stop", "Stop") as HTMLButtonElement;
    stop.type = "button";
    stop.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onStop();
    });
    b.append(label, stop);
    document.body.append(b);
    this.banner = b;
  }

  clear(): void {
    this.closePicker();
    this.banner?.remove();
    this.banner = null;
    this.feed?.remove();
    this.feed = null;
  }
}

export const chat = new Chat();
