// Menu screens: title, home, Flight School, charter board, hangar, debrief, parent corner.
// Big touch targets, icons first, every important thing also spoken by the co-pilot.

import { asset } from "../assets.ts";
import { AIRCRAFT, aircraftById, carriesPassengers, isHelicopter, type AircraftDef } from "../data/aircraft.ts";
import { AIRPORTS, CORE_AIRPORTS, airportByCode, isPlayable, sameArea, type Airport } from "../data/airports.ts";
import { LINES, PASSENGERS, tpl, type Line, type Passenger } from "../data/lines.ts";
import type { FlightResult, FreeSnapshot, LessonId, Mission } from "../game/flight.ts";
import { deliverSave, makeSave, readSave } from "../game/saveFile.ts";
import { buy, canBuy, charterPlaneAt, charterRewards, REWARDS, landedBefore, owns, waitingForOthers, type Progress, type Reward } from "../game/progress.ts";
import type { Settings } from "../game/settings.ts";
import { deviceClass } from "../world/device.ts";
import { inPlayne } from "../game/otherPlayne.ts";
import { PHOTO_LISTS } from "../world/photoData.ts";
import { perfFor, type AirTemp } from "../sim/physics.ts";
import { runwayFits } from "../game/flightPlan.ts";
import type { TimeOfDay } from "../engine/types.ts";
import { distance, NM } from "../sim/geo.ts";
import { saveForOffline } from "../game/offline.ts";
import { MEET_SPOTS } from "../data/meetSpots.ts";
import { clearGlLost, mapShare, readGlLost } from "../engine/three/glCare.ts";
import { FEATURE_NAMES, resetSafety, safetyReport } from "../world/safety.ts";
import { clear, h } from "./dom.ts";
import { ICONS } from "./icons.ts";
import { BigMap } from "./maps.ts";
import { loadPilots, storePilots } from "../avatar/savedPilots.ts";
import { pilotPicker } from "./pilotPicker.ts";
import { BUILDS, CLOTH, EYES, HAIR_COLOR, HAIR_STYLES, HATS, SKIN, loadLook, randomLook, saveLook, type AvatarLook } from "../avatar/look.ts";

export interface ScreenHost {
  progress: Progress;
  settings: Settings;
  worldKind: string;
  worldNote: string;
  say(line: Line, interrupt?: boolean): void;
  /** The map the controller's sticks move: this one, or (null) the flight's own. */
  useMapPad(map: BigMap | null): void;
  /** A screen was left: stop the voice that was talking on it (not a line the new screen just asked for). */
  leftScreen(): void;
  sfx(name: "click" | "cash" | "star" | "ding"): void;
  saveProgress(): void;
  saveSettings(reloadWorld: boolean): void;
  startMission(m: Mission): void;
  freeSave: FreeSnapshot | null;
  readonly stoppedLast?: boolean;
  clearFreeSave(): void;
  completeLesson1(): void;
  /** Grown-up settings: the Google-mode speed test (see game/speedTest.ts). */
  runSpeedTest(): void;
  /** Flying with friends: open the group panel; the button's label (code and players when in a group). */
  openGroup(): void;
  groupLabel(): string;
  /** In a group, in the menus: where you could rejoin it (null = not in a group). */
  rejoin(): RejoinInfo | null;
  resumeWithFriends(how: { airport: string } | { friend: string }): void;
}

export interface RejoinInfo {
  /** The airport the group's leader picked (null before they have). */
  airport: { code: string; name: string } | null;
  /** Friends in a flight right now (flying = in the air). */
  friends: { id: string; name: string; flying: boolean }[];
}

const STATE_NAMES: Record<string, string> = { AL: "Alabama", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "Washington, D.C.", FL: "Florida", GA: "Georgia", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming" };

/** `extra`: more practice after graduating (not needed for it). */
export const LESSONS: { id: string; title: string; icon: string; extra?: boolean }[] = [
  { id: "l1", title: "Meet your playne", icon: "✈️" },
  { id: "l2", title: "Go fast, go slow", icon: "🏁" },
  { id: "l3", title: "Takeoff!", icon: "🛫" },
  { id: "l4", title: "Turning", icon: "↪️" },
  { id: "l5", title: "Landing", icon: "🛬" },
  { id: "l6", title: "Up and down", icon: "↕️", extra: true },
  { id: "l7", title: "Go around", icon: "🔄", extra: true },
];

export class Screens {
  root: HTMLElement;
  private layer: HTMLElement;

  constructor(parent: HTMLElement, private host: ScreenHost) {
    this.root = h("div.screens");
    this.layer = h("div.screen-layer");
    this.root.append(this.layer);
    parent.append(this.root);
  }

  /** "Back to flying with friends": the group's airport, or next to a friend. Empty when not in a group. */
  private rejoinBox(): HTMLElement {
    const box = h("div.rejoin-box");
    this.fillRejoin(box);
    return box;
  }

  private fillRejoin(box: HTMLElement): void {
    const r = this.host.rejoin();
    const key = JSON.stringify(r);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    clear(box);
    box.hidden = !r;
    if (!r) return;
    const btn = (label: string, sub: string, go: () => void) =>
      h("button.rejoin-btn", { type: "button", onclick: () => { this.host.sfx("click"); go(); } }, [h("b", {}, label), h("span", {}, sub)]);
    box.append(
      h("div.rejoin-title", {}, "👥 Back to flying with friends"),
      h("div.rejoin-choices", {}, [
        r.airport ? btn(`Start at ${r.airport.name}`, "where the group took off", () => this.host.resumeWithFriends({ airport: r.airport!.code })) : null,
        ...r.friends.map((f) => btn(`Next to ${f.name}`, f.flying ? "join them in the air" : "on their runway", () => this.host.resumeWithFriends({ friend: f.id }))),
      ]),
    );
  }

  /** The group changed (someone took off, joined, left): refresh the rejoin buttons on screen. */
  updateRejoin(): void {
    for (const box of this.layer.querySelectorAll<HTMLElement>(".rejoin-box")) this.fillRejoin(box);
  }

  hide(): void {
    this.root.hidden = true;
  }

  private show(content: HTMLElement): void {
    this.host.leftScreen();
    this.closePicker();
    this.root.hidden = false;
    clear(this.layer);
    this.layer.append(content);
    // Another page starts at its top (it kept the last one's place); the same one drawn again stays where it is.
    const page = `${content.className} ${content.querySelector("h1")?.textContent ?? ""}`;
    if (page !== this.shown) this.root.scrollTop = 0;
    this.shown = page;
  }
  private shown = "";

  /**
   * Full screen (no Safari tabs or address bar). iPad Safari can do it for the page; iPhone
   * Safari can't, so there the button explains Add to Home Screen. Hidden in a Home Screen app that
   * can't do it.
   */
  private fsButton: HTMLElement | null = null;
  private fsListening = false;
  /** The grown-up asked for full screen (and hasn't asked to leave it). */
  private fsWanted = false;
  /** A Home Screen app that was asked for full screen and did nothing. */
  private fsRefused = false;

  private fullscreenButton(): HTMLElement | null {
    const standalone = matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    const doc = document as Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
    const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    const can = !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
    // (On iPad the Home Screen app still shows the clock and battery: the button hides them too.)
    // It may say no and still do it, so it's offered wherever there's a way to ask; if the iPad then does
    // nothing, the button says so and goes (owner, 23 Dec 2026: "I never saw the full-screen button").
    const canAsk = can || !!(root.requestFullscreen || root.webkitRequestFullscreen);
    if (standalone && (!canAsk || this.fsRefused)) return null;
    const isFull = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);
    const expand = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const shrink = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const btn = h("button.round-btn.fs-btn", { type: "button", "aria-label": "Full screen", html: isFull() ? shrink : expand });
    // One listener for the whole game; it updates whichever button is on screen now.
    this.fsButton = btn;
    if (!this.fsListening) {
      this.fsListening = true;
      const sync = () => {
        // Safari puts its own ✕ in the top-left corner in full screen: make room for it.
        document.documentElement.classList.toggle("is-fullscreen", isFull());
        const b = this.fsButton;
        if (!b) return;
        b.innerHTML = isFull() ? shrink : expand;
        b.setAttribute("aria-label", isFull() ? "Leave full screen" : "Full screen");
      };
      document.addEventListener("fullscreenchange", sync);
      document.addEventListener("webkitfullscreenchange", sync);
      // iPad Safari leaves full screen on any quick downward swipe (Safari decides that
      // itself; the page can't stop it), e.g. flicking a menu back up. If full screen ends
      // right after a downward swipe, and not from a button, go back to it on the next tap.
      let swipedDownAt = -1e9;
      let startY = 0;
      let wasFull = false;
      let comeBack = false;
      document.addEventListener("touchstart", (e) => {
        if (e.touches.length === 1) startY = e.touches[0].clientY;
      }, { passive: true, capture: true });
      document.addEventListener("touchmove", (e) => {
        if (e.touches.length === 1 && e.touches[0].clientY - startY > 24) swipedDownAt = performance.now();
      }, { passive: true, capture: true });
      const watch = () => {
        const full = isFull();
        if (wasFull && !full && this.fsWanted && performance.now() - swipedDownAt < 1500) comeBack = true;
        if (full) comeBack = false;
        wasFull = full;
      };
      document.addEventListener("fullscreenchange", watch);
      document.addEventListener("webkitfullscreenchange", watch);
      const retry = () => {
        if (!comeBack || isFull()) return;
        try {
          if (root.requestFullscreen) void root.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
          else root.webkitRequestFullscreen?.();
        } catch {
          /* try again on the next tap */
        }
      };
      document.addEventListener("touchend", retry, { capture: true });
      document.addEventListener("click", retry, { capture: true });
    }
    btn.addEventListener("click", () => {
      this.host.sfx("click");
      if (!can && !standalone) {
        this.showTip("For full screen on iPhone: tap Share, then Add to Home Screen, and open Playnes from there.");
        return;
      }
      try {
        this.fsWanted = !isFull();
        if (isFull()) {
          if (doc.exitFullscreen) void doc.exitFullscreen();
          else doc.webkitExitFullscreen?.();
        } else if (root.requestFullscreen) void root.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
        else root.webkitRequestFullscreen?.();
      } catch {
        /* the browser said no */
      }
      if (standalone && this.fsWanted) setTimeout(() => {
        if (isFull()) return;
        this.fsWanted = false;
        this.fsRefused = true;
        btn.remove();
        this.showTip("This iPad doesn't allow full screen in the Home Screen app, so the clock and battery stay.");
      }, 1200);
    });
    return btn;
  }

  /** A short message card that goes away on its own (or with a tap). */
  private showTip(text: string): void {
    this.layer.querySelector(".tip-card")?.remove();
    const tip = h("div.tip-card", { role: "status", onclick: () => tip.remove() }, text);
    this.layer.append(tip);
    setTimeout(() => tip.remove(), 6000);
  }

  private topBar(title: string, back?: () => void): HTMLElement {
    const p = this.host.progress;
    return h("div.topbar", {}, [
      back ? h("button.round-btn", { type: "button", "aria-label": "Back", html: ICONS.back, onclick: () => { this.host.sfx("click"); back(); } }) : h("div.round-spacer"),
      h("h1.screen-title", {}, title),
      h("div.wings-pill", { title: "Wings" }, [h("span.wing-icon", { html: ICONS.wing }), h("b", {}, String(p.wings))]),
    ]);
  }

  // ------------------------------------------------------------ title

  title(onStart: () => void): void {
    const btn = h("button.big-go", { type: "button", onclick: () => onStart() }, [h("span", { html: ICONS.plane }), "Tap to fly!"]);
    this.show(
      h("div.title-screen", {}, [
        h("div.logo", {}, [h("span.logo-word", {}, "Playnes")]),
        h("p.tagline", {}, "Fly real playnes across North America"),
        btn,
        h("p.version", {}, `${__TEST__ ? "TEST COPY · " : ""}Version ${__BUILD__}`),
      ]),
    );
  }

  loading(text: string): void {
    this.show(h("div.loading", {}, [h("div.loading-plane", { html: ICONS.plane }), h("p", {}, text)]));
  }

  // ------------------------------------------------------------ home

  onParent: () => void = () => {};

  home(): void {
    const onParent = this.onParent;
    const p = this.host.progress;
    const plane = aircraftById(p.selectedPlane);
    const ap = airportByCode(p.currentAirport);
    const card = (cls: string, icon: string, label: string, sub: string, onclick: () => void) =>
      h(`button.home-card.${cls}`, { type: "button", onclick: () => { this.host.sfx("click"); onclick(); } }, [h("span.home-icon", { html: icon }), h("span.home-label", {}, label), h("span.home-sub", {}, sub)]);
    const nextLesson = LESSONS.find((l) => !p.lessonsDone.includes(l.id));
    const gate = h("button.parent-btn", { type: "button", "aria-label": "Grown-ups: hold to open settings", html: ICONS.gearSettings });
    holdToOpen(gate, onParent);
    this.show(
      h("div.home", {}, [
        h("div.topbar", {}, [
          gate,
          h("h1.screen-title", {}, `At ${ap.spoken}`),
          this.fullscreenButton(),
          h("button.pilot-pill", { type: "button", "aria-label": "My pilot: make your avatar", onclick: () => { this.host.sfx("click"); this.pilot(); } }, [h("span.pilot-icon", { html: ICONS.person }), h("b", {}, loadLook().name)]),
          h("div.wings-pill", {}, [h("span.wing-icon", { html: ICONS.wing }), h("b", {}, String(p.wings))]),
        ]),
        this.rejoinBox(),
        h("div.home-grid", {}, [
          card("school", ICONS.school, "Flight School", nextLesson ? `Next: ${nextLesson.title}` : "All done! ⭐", () => this.school()),
          card("charter", ICONS.map, "Charter Flights", p.graduated ? "Fly passengers" : "Fly passengers", () => this.charters()),
          card("free", ICONS.compass, "Free Flight", this.host.freeSave ? (this.host.stoppedLast ? "Your last flight stopped, but it's saved. Keep flying!" : "Keep flying or pick an airport") : "Explore the map", () => this.freeFlight()),
          card("hangar", ICONS.plane, "Hangar", `${plane.maker} ${plane.model}`, () => this.hangar()),
        ]),
        this.host.worldKind === "basic"
          ? h("p.world-note", {}, "Simple globe mode: the offline map didn't load. A grown-up can add a Google Maps key in settings (gear, hold) for the real 3D world.")
          : null,
      ]),
    );
  }

  // ------------------------------------------------------------ my pilot (avatar)

  /** "My pilot": design the avatar, with a live 3D figure you can spin. Saved as you go. */
  pilot(): void {
    let look: AvatarLook = loadLook();
    const stage = h("div.pilot-stage", {}, [h("div.spin-hint", { "aria-hidden": "true" }, "👆 Drag to spin")]);
    let spinner: { setModel(m: unknown): void } | null = null;
    let build: ((l: AvatarLook) => Promise<unknown>) | null = null;
    let asked = 0;
    const redraw = () => {
      const me = ++asked;
      // (only the newest choice is shown, however fast they are tapped)
      void build?.(look).then((f) => {
        if (me === asked) spinner?.setModel(f);
      });
    };
    // The 3D figure: the iPad sometimes refuses or takes back the 3D view (graphics memory in use
    // by the map behind the menus; owner, 22 Dec 2026: sometimes no figure). Try again a few
    // times, then offer a button instead of an empty box.
    const mount = (attempt: number): void => {
      stage.querySelector(".pilot-retry")?.remove();
      void Promise.all([import("../avatar/figure.ts"), import("./planeSpin.ts")])
        .then(async ([b, sp]) => {
          const first = await b.figureOf(look);
          if (!stage.isConnected) return;
          build = b.figureOf;
          let failed = false;
          const fail = (e: unknown) => {
            if (failed || !stage.isConnected) return;
            failed = true;
            spinner = null;
            console.warn("3D viewer unavailable", e);
            if (attempt < 3) setTimeout(() => stage.isConnected && mount(attempt + 1), [400, 1000, 2000][attempt]);
            else stage.append(h("button.btn.pilot-retry", { type: "button", onclick: () => mount(0) }, "Tap to show your pilot"));
          };
          spinner = sp.mountPlaneSpinner(stage, first, fail, { yaw: -0.45, pitch: 0.12 }) as typeof spinner;
          if (!spinner) fail(new Error("no 3D view"));
        })
        .catch((e) => console.warn("3D viewer unavailable", e));
    };
    mount(0);
    const set = <K extends keyof AvatarLook>(k: K, v: AvatarLook[K]) => {
      look = { ...look, [k]: v };
      saveLook(look);
      redraw();
      refresh();
    };
    const LABEL: Record<string, string> = {
      small: "Small", medium: "Medium", tall: "Tall",
      short: "Short", buzz: "Buzz", spiky: "Spiky", curly: "Curly", long: "Long", ponytail: "Ponytail", bun: "Bun",
      none: "None", pilotCap: "Pilot cap", headset: "Headset", helmet: "Helmet", baseball: "Ball cap", beanie: "Beanie",
      round: "Round", happy: "Happy", wide: "Wide",
    };
    const chips = <K extends keyof AvatarLook>(k: K, list: readonly AvatarLook[K][]) =>
      h("div.pilot-chips", {}, list.map((v) => h(`button.pilot-chip${look[k] === v ? ".on" : ""}`, { type: "button", onclick: () => { this.host.sfx("click"); set(k, v); } }, LABEL[String(v)] ?? String(v))));
    const swatches = <K extends keyof AvatarLook>(k: K, list: readonly string[]) =>
      h("div.pilot-swatches", {}, list.map((c) => h(`button.pilot-swatch${look[k] === c ? ".on" : ""}`, { type: "button", style: `--c:${c}`, "aria-label": `Colour ${c}`, onclick: () => { this.host.sfx("click"); set(k, c as AvatarLook[K]); } })));
    const row = (label: string, body: HTMLElement) => h("div.pilot-row", {}, [h("div.pilot-label", {}, label), body]);
    const nameInput = h("input.pilot-name", { type: "text", maxlength: "16", value: look.name, autocomplete: "off", spellcheck: false, "aria-label": "Name" }) as HTMLInputElement;
    nameInput.addEventListener("input", () => {
      look = { ...look, name: nameInput.value };
      saveLook(look);
    });
    nameInput.addEventListener("change", () => {
      look = loadLook();
      nameInput.value = look.name;
      picker.draw(look);
    });
    const panel = h("div.pilot-panel");
    const picker = pilotPicker((l) => {
      look = l;
      nameInput.value = look.name;
      saveLook(look);
      redraw();
      refresh();
    }, () => this.host.sfx("click"));
    const refresh = () => {
      clear(panel);
      picker.draw(look);
      panel.append(
        row("My pilots", picker.el),
        row("Name", nameInput),
        row("Size", chips("build", BUILDS)),
        row("Skin", swatches("skin", SKIN)),
        row("Hair", chips("hairStyle", HAIR_STYLES)),
        row("Hair colour", swatches("hairColor", HAIR_COLOR)),
        row("Eyes", chips("eyes", EYES)),
        row("Glasses", h("div.pilot-chips", {}, [false, true].map((v) => h(`button.pilot-chip${look.glasses === v ? ".on" : ""}`, { type: "button", onclick: () => { this.host.sfx("click"); set("glasses", v); } }, v ? "Yes" : "No")))),
        row("Hat", chips("hat", HATS)),
        row("Top", h("div.pilot-chips", {}, [true, false].map((v) => h(`button.pilot-chip${look.jacket === v ? ".on" : ""}`, { type: "button", onclick: () => { this.host.sfx("click"); set("jacket", v); } }, v ? "Pilot jacket" : "T-shirt")))),
        row("Top colour", swatches("top", CLOTH)),
        row("Trousers", swatches("bottom", CLOTH)),
        row("Shoes", swatches("shoes", CLOTH)),
      );
    };
    refresh();
    const dice = h("button.round-btn.pilot-dice", {
      type: "button",
      "aria-label": "Surprise me: a random look",
      html: ICONS.dice,
      onclick: () => {
        this.host.sfx("click");
        picker.replacing(look);
        look = randomLook();
        saveLook(look);
        redraw();
        refresh();
      },
    });
    const bar = this.topBar("My pilot", () => this.home());
    bar.insertBefore(dice, bar.lastChild);
    this.show(h("div.pilot", {}, [bar, h("div.pilot-body", {}, [stage, panel])]));
  }

  // ------------------------------------------------------------ flight school

  school(): void {
    const p = this.host.progress;
    this.host.say(LINES.school, true);
    const tiles = LESSONS.map((l, i) => {
      const done = p.lessonsDone.includes(l.id);
      const unlocked = i === 0 || p.lessonsDone.includes(LESSONS[i - 1].id);
      const next = unlocked && !done;
      return h(
        `button.lesson${done ? ".done" : ""}${next ? ".next" : ""}${unlocked ? "" : ".locked"}`,
        {
          type: "button",
          onclick: () => {
            this.host.sfx("click");
            if (!unlocked) return this.host.say(LINES.schoolLocked, true);
            this.startLesson(l.id);
          },
        },
        [
          h("span.lesson-num", {}, String(i + 1)),
          h("span.lesson-icon", {}, l.icon),
          h("span.lesson-title", {}, l.title),
          h("span.lesson-state", { html: done ? ICONS.check : unlocked ? "" : ICONS.lock }),
        ],
      );
    });
    this.show(h("div.school", {}, [this.topBar("Flight School", () => this.home()), h("div.lesson-row", {}, tiles), h("p.hint", {}, p.graduated ? "Lessons 6 and 7 are extra practice. Fly any lesson again as often as you like!" : "Finish the first five to graduate and get your first jet!")]));
  }

  startLesson(id: string): void {
    if (id === "l1") this.lessonMeet();
    else this.host.startMission({ kind: "lesson", lesson: id as LessonId, airport: this.host.progress.currentAirport });
  }

  lessonMeet(): void {
    const parts: { id: string; line: Line; label: string }[] = [
      { id: "wings", line: LINES.l1Wings, label: "Wings" },
      { id: "tail", line: LINES.l1Tail, label: "Tail" },
      { id: "prop", line: LINES.l1Prop, label: "Propeller" },
      { id: "wheels", line: LINES.l1Wheels, label: "Wheels" },
      { id: "cockpit", line: LINES.l1Cockpit, label: "Cockpit" },
    ];
    const found = new Set<string>();
    // A picture rendered from the real Cessna model, with a glowing spot on each part to tap.
    const stage = h("div.meet-stage", {}, [h("img.meet-pic", { src: asset("models/thumbs/meet-c172.webp"), alt: "A Cessna 172 with parts to tap", draggable: false })]);
    for (const part of parts) {
      const at = MEET_SPOTS[part.id];
      if (!at) continue;
      stage.append(h("button.meet-spot.hot", { type: "button", "aria-label": part.label, style: { left: `${at.x}%`, top: `${at.y}%` } }, [h("span.meet-spot-label", {}, part.label)]));
      (stage.lastElementChild as HTMLElement).dataset.part = part.id;
    }
    const wrap = h("div.meet", {}, [stage]);
    const labels = h("div.meet-labels");
    for (const part of parts) {
      const hot = wrap.querySelector(`[data-part="${part.id}"]`)!;
      const chip = h("span.meet-chip", {}, part.label);
      labels.append(chip);
      const tap = () => {
        this.host.say(part.line, true);
        hot.classList.add("found");
        chip.classList.add("found");
        if (!found.has(part.id)) {
          found.add(part.id);
          this.host.sfx("star");
          if (found.size === parts.length) {
            // (Not if the lesson was left meanwhile: its result card used to pop up over the menu.)
            setTimeout(() => {
              if (!wrap.isConnected) return;
              this.host.say(LINES.l1Done);
              this.host.completeLesson1();
            }, 2600);
          }
        }
      };
      hot.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        tap();
      });
      // Enter or space on the keyboard, or a controller's button (a finger or mouse was handled above).
      hot.addEventListener("click", (e) => {
        if ((e as MouseEvent).detail === 0) tap();
      });
    }
    this.host.say(LINES.l1Intro, true);
    this.show(h("div.lesson-meet", {}, [this.topBar("Meet your playne", () => this.school()), wrap, labels]));
  }

  // ------------------------------------------------------------ charters

  charters(): void {
    const p = this.host.progress;
    // (Last landed somewhere this map doesn't reach, e.g. Seattle and now the cartoon map: from home, or the board is empty.)
    const here = airportByCode(isPlayable(p.currentAirport) ? p.currentAirport : "TRI");
    const plane = charterPlaneAt(p, here);
    const perf = perfFor(plane);
    const inRange = AIRPORTS.filter((a) => a.code !== here.code && distance(here, a) / NM <= plane.rangeNm && sameArea(here, a) && runwayFits(a, plane.id, perf));
    const fits = PASSENGERS.filter((x) => x.count <= plane.seats);
    const seed = p.flights * 7 + here.code.charCodeAt(0);
    // Three trips. In the home region: two of its airports (taking turns from flight to flight), then
    // somewhere new nearby. Anywhere else: one near, one further, one far (they used to lead back to
    // the Southeast nearly every time).
    const byDistance = (list: Airport[]) => [...list].sort((a, b) => distance(here, a) - distance(here, b));
    const core = inRange.filter((a) => CORE_AIRPORTS.includes(a));
    const rest = byDistance(inRange.filter((a) => !CORE_AIRPORTS.includes(a)));
    const take = (list: Airport[], n: number, off: number) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[(off + i) % list.length]));
    const atHome = CORE_AIRPORTS.some((a) => distance(here, a) < 120 * NM);
    const fromCore = atHome || !rest.length ? take(core, rest.length ? 2 : 3, p.flights) : [];
    let dests = [...fromCore, ...take(rest.slice(0, 40), 3 - fromCore.length, seed)];
    if (!atHome && inRange.length >= 9) {
      const all = byDistance(inRange);
      const near = Math.min(12, Math.floor(all.length / 3)), mid = Math.floor((near + all.length) / 2);
      dests = [take(all.slice(0, near), 1, seed)[0], take(all.slice(near, mid), 1, seed * 3)[0], take(all.slice(mid), 1, seed * 5)[0]];
    }
    const cards = dests.slice(0, 3).map((a, i) => {
      const pax: Passenger = fits[(seed + i) % fits.length];
      const nm = Math.round(distance(here, a) / NM);
      const reward = charterRewards({ from: here.code, to: a.code, distanceNm: nm, seats: plane.seats, stars: 0, butter: false, newLanding: false })[0].wings;
      const firstVisit = !p.airportsVisited.includes(a.code);
      const solo = this.host.settings.soloCharters !== false && landedBefore(p, a.code);
      const mission: Mission = { kind: "charter", from: here.code, to: a.code, passenger: pax };
      const card = h("button.charter-card", { type: "button" }, [
        h("div.charter-top", {}, [h("span.charter-pax", {}, pax.icon), h("span.charter-dest", {}, a.icon)]),
        h("div.charter-route", {}, [h("b", {}, here.code), h("span.charter-line"), h("b", {}, a.code)]),
        h("div.charter-name", {}, a.spoken),
        h("div.charter-blurb", {}, a.blurb),
        h("div.charter-meta", {}, [h("span", {}, `${nm} nm`), h("span.reward", {}, [h("span.wing-icon", { html: ICONS.wing }), `+${reward}${firstVisit ? ` +${REWARDS.newLanding}` : ""}`])]),
        solo ? h("div.charter-solo", { title: "You've landed here before: no rings or co-pilot help this time" }, "✈ Solo flight") : null,
        h("div.charter-go", {}, "Let's go!"),
      ]);
      // One tap picks a card, a second one on the same card goes. (Each card used to remember its first
      // tap for ever, so going back to one started the flight at once.)
      card.addEventListener("click", () => {
        this.host.sfx("click");
        if (!card.classList.contains("armed")) {
          for (const c of Array.from(card.parentElement?.children ?? [])) c.classList.remove("armed");
          card.classList.add("armed");
          if (pax.short) {
            this.host.say(tpl.passenger(pax.spoken), true);
            this.host.say(tpl.nextStop(a.spoken));
          } else this.host.say(tpl.charter(pax.spoken, a.spoken), true);
          return;
        }
        this.host.startMission(mission);
      });
      return card;
    });
    // (Another playne than the picked one: say why, before "where should we fly".)
    const picked = aircraftById(p.selectedPlane);
    const why = plane.id === picked.id ? null : picked.tiltrotor ? LINES.ospreyFreeOnly : picked.blackbird ? LINES.blackbirdFreeOnly : picked.biplane ? LINES.stuntFreeOnly : isHelicopter(picked) ? LINES.heliFreeOnly : !carriesPassengers(picked) ? LINES.fighterFreeOnly : LINES.shortRunway;
    if (why) this.host.say(why, true);
    this.host.say(LINES.pickFlight, !why);
    this.show(
      h("div.charters", {}, [
        this.topBar("Charter Flights", () => this.home()),
        h("p.hint", {}, `Flying the ${plane.maker} ${plane.model} from ${here.spoken}. Tap a card, then tap again to go!`),
        h("div.charter-row", {}, cards),
      ]),
    );
  }

  // ------------------------------------------------------------ free flight

  private picker: BigMap | null = null;

  /** The map to pick where Free Flight starts. */
  private openPicker(): void {
    this.host.sfx("click");
    const map = (this.picker ??= new BigMap(document.body));
    map.onClose = () => this.closePicker();
    map.onPick = (a) => {
      if (!a) return;
      this.host.sfx("click");
      this.host.startMission({ kind: "sandbox", airport: a.code });
    };
    map.onSelect = () => this.host.sfx("click");
    this.host.useMapPad(map);
    map.openPicker(airportByCode(this.host.progress.currentAirport));
  }

  private closePicker(): void {
    if (!this.picker?.isOpen) return;
    this.picker.hide();
    this.host.useMapPad(null);
  }

  freeFlight(): void {
    const p = this.host.progress;
    const save = this.host.freeSave;
    let resume: HTMLElement | null = null;
    if (save) {
      let near = AIRPORTS[0];
      for (const a of AIRPORTS) if (distance(save, a) < distance(save, near)) near = a;
      const nm = Math.round(distance(save, near) / NM);
      const plane = aircraftById(save.aircraft), mine = aircraftById(p.selectedPlane);
      const go = (snap: FreeSnapshot) => {
        this.host.sfx("click");
        this.host.startMission({ kind: "sandbox", airport: snap.airport, resume: snap });
      };
      const where = save.onGround && nm < 2 ? `On the ground at ${near.spoken}` : `${nm} nm from ${near.spoken}, ${Math.round(save.alt / 0.3048 / 100) * 100} ft`;
      resume = h("div.free-resume", {}, [
        h("button.free-resume-go", {
          type: "button",
          onclick: () => go(inPlayne(save, aircraftById(save.aircraft))),
        }, [
          h("span.free-resume-icon", { html: ICONS.plane }),
          h("span.free-resume-text", {}, [h("b", {}, "Keep flying"), h("span", {}, `${plane.maker} ${plane.model} · ${where}`)]),
        ]),
        // Another playne picked in the hangar since: the same place in that one.
        mine.id === plane.id ? null : h("button.free-resume-go.other", { type: "button", onclick: () => go(inPlayne(save, mine)) }, [
          h("span.free-resume-text", {}, [h("b", {}, `Switch to your ${mine.model}`), h("span", {}, "Same place, in the playne you picked")]),
        ]),
        h("button.btn.link.free-resume-clear", {
          type: "button",
          onclick: () => {
            this.host.clearFreeSave();
            this.freeFlight();
          },
        }, "Start over"),
      ]);
    }
    const card = (a: Airport) =>
      h(`button.airport-card${a.code === p.currentAirport ? ".here" : ""}`, {
        type: "button",
        onclick: () => {
          this.host.sfx("click");
          this.host.startMission({ kind: "sandbox", airport: a.code });
        },
      }, [
        h("span.airport-icon", {}, a.icon),
        h("span.airport-code", {}, a.code),
        h("span.airport-name", {}, a.spoken),
        h("span.airport-blurb", {}, a.code === p.currentAirport ? "You are here" : a.home ? "Home base" : a.blurb),
      ]);
    const grid = h("div.airport-grid");
    // With the whole country (the 3D map): the nearest airports, a search box and a state list.
    let finder: HTMLElement | null = null;
    if (AIRPORTS.length <= 30) grid.append(...AIRPORTS.map(card));
    else {
      const here = airportByCode(p.currentAirport);
      const search = h("input.airport-search", { type: "search", placeholder: "Search: city, airport or code", autocomplete: "off", spellcheck: false }) as HTMLInputElement;
      const states = [...new Set(AIRPORTS.map((a) => a.state ?? ""))].filter(Boolean).sort((a, b) => (STATE_NAMES[a] ?? a).localeCompare(STATE_NAMES[b] ?? b));
      const state = h("select.airport-state", {}, [h("option", { value: "" }, "Near you"), ...states.map((st) => h("option", { value: st }, STATE_NAMES[st] ?? st))]) as HTMLSelectElement;
      const fill = () => {
        const q = search.value.trim().toLowerCase();
        let list: Airport[];
        if (q) {
          list = AIRPORTS.filter((a) => a.code.toLowerCase() === q)
            .concat(AIRPORTS.filter((a) => a.code.toLowerCase() !== q && `${a.spoken} ${a.city} ${a.name} ${a.code}`.toLowerCase().includes(q)))
            .slice(0, 48);
        } else if (state.value) list = AIRPORTS.filter((a) => a.state === state.value).sort((a, b) => a.spoken.localeCompare(b.spoken));
        else list = AIRPORTS.slice().sort((a, b) => distance(here, a) - distance(here, b)).slice(0, 15);
        clear(grid);
        grid.append(...list.map(card));
        if (!list.length) grid.append(h("p.hint", {}, "No airports found. Try another name."));
      };
      search.addEventListener("input", () => {
        if (search.value) state.value = "";
        fill();
      });
      state.addEventListener("change", () => {
        search.value = "";
        fill();
      });
      fill();
      finder = h("div.airport-finder", {}, [search, state]);
    }
    const mapBtn = h("button.airport-map-btn", { type: "button", onclick: () => this.openPicker() }, [h("span", { html: ICONS.map }), "Pick on the map"]);
    const st = this.host.settings;
    const walkToggle = h(`button.walk-start${st.walkStart ? ".on" : ""}`, {
      type: "button",
      "aria-pressed": String(!!st.walkStart),
      onclick: () => {
        this.host.sfx("click");
        st.walkStart = !st.walkStart;
        this.host.saveSettings(false);
        walkToggle.classList.toggle("on", st.walkStart);
        walkToggle.setAttribute("aria-pressed", String(st.walkStart));
        (walkToggle.lastElementChild as HTMLElement).textContent = st.walkStart ? "On" : "Off";
      },
    }, [h("span.walk-start-icon", { html: ICONS.person }), h("span", {}, "Start outside your playne"), h("b", {}, st.walkStart ? "On" : "Off")]);
    const groupBtn = h("button.group-btn", {
      type: "button",
      onclick: () => {
        this.host.sfx("click");
        this.host.openGroup();
      },
    }, [h("span.walk-start-icon", {}, "👥"), h("span.group-btn-label", {}, this.host.groupLabel())]);
    // A row of choices that stay picked for the next flights.
    const pickRow = <T extends string>(label: string, now: T, choices: [T, string, string, string][], pick: (v: T) => void) => {
      const buttons = choices.map(([value, icon, name, title]) =>
        h(`button.time-pick-btn${now === value ? ".on" : ""}`, {
          type: "button",
          "aria-pressed": String(now === value),
          title,
          onclick: () => {
            this.host.sfx("click");
            pick(value);
            this.host.saveSettings(false);
            buttons.forEach((b, i) => {
              b.classList.toggle("on", choices[i][0] === value);
              b.setAttribute("aria-pressed", String(choices[i][0] === value));
            });
          },
        }, [h("span.time-pick-icon", {}, icon), h("span", {}, name)]),
      );
      return h("div.time-pick", { role: "group", "aria-label": label }, [h("span.time-pick-label", {}, label), ...buttons]);
    };
    // Time of day (the three.js engine only): charters and lessons fly in the same light.
    const timePick = __ENGINE__ !== "three" ? null : pickRow<TimeOfDay>("Time of day", st.timeOfDay ?? "midday", [
      ["midday", "☀️", "Day", "Sunny midday"],
      ["sunset", "🌅", "Sunset", "Golden light; the runway lights come on"],
      ["night", "🌙", "Night", "Dark, with a bright Moon and the runway lights on"],
      ["now", "🕐", "Now", "The real time where you fly: can be night"],
    ], (v) => (st.timeOfDay = v));
    // The air (Free Flight only): hot air is thin, so takeoffs get longer and climbs weaker.
    const airPick = pickRow<AirTemp>("Air", st.airTemp ?? "normal", [
      ["cold", "❄️", "Cold", "14 °F: thick air, short takeoffs and strong climbs"],
      ["normal", "🌤️", "Normal", "59 °F at sea level, the standard day"],
      ["hot", "🔥", "Hot", "95 °F: thin air, longer takeoffs and weaker climbs, most of all at high airports"],
    ], (v) => (st.airTemp = v));
    // The Blackbird takes a quarter of an hour to reach Mach 3: it can start up there.
    const highPick = !aircraftById(p.selectedPlane).blackbird ? null : pickRow<"runway" | "high">("Start", st.highStart ? "high" : "runway", [
      ["runway", "🛫", "On the runway", "Take off and climb: about 15 minutes to Mach 3"],
      ["high", "🚀", "At Mach 3", "Already cruising, 80,000 feet above the airport"],
    ], (v) => (st.highStart = v === "high"));
    this.show(
      h("div.free-pick", {}, [
        this.topBar("Free Flight", () => this.home()),
        this.rejoinBox(),
        resume,
        h("div.free-options", {}, [walkToggle, groupBtn, highPick, timePick, airPick]),
        h("p.hint", {}, AIRPORTS.length > 30 ? `Pick an airport to take off from (${AIRPORTS.length} across the country):` : "Pick an airport to take off from:"),
        h("div.airport-find", {}, [mapBtn, finder]),
        grid,
      ]),
    );
  }

  // ------------------------------------------------------------ hangar

  hangar(): void {
    const p = this.host.progress;
    this.host.say(LINES.hangar, true);
    const grid = h("div.hangar-grid");
    for (const ac of AIRCRAFT) grid.append(this.planeCard(ac));
    this.show(h("div.hangar", {}, [this.topBar("Hangar", () => this.home()), grid]));
    void p;
  }

  /** Stat bars (compared with the fastest / farthest / highest-climbing playne in the hangar). */
  private planeStats(ac: AircraftDef, big = false): HTMLElement {
    const max = (f: (a: AircraftDef) => number) => Math.max(...AIRCRAFT.map(f));
    const rows: [string, string, number][] = [
      [ac.kind === "fighter" ? "Top speed" : "Cruise", `${ac.cruiseKt.toLocaleString()} kt`, ac.cruiseKt / max((a) => a.cruiseKt)], // the F-16's figure is its dash speed, not a cruise
      ["Range", `${ac.rangeNm.toLocaleString()} nm`, ac.rangeNm / max((a) => a.rangeNm)],
      ["Climb", `${ac.climbFpm.toLocaleString()} ft/min`, Math.sqrt(ac.climbFpm / max((a) => a.climbFpm))],
      ["Seats", String(ac.seats), ac.seats / max((a) => a.seats)],
    ];
    // Its service ceiling, the highest it climbs in the game too (20 Dec; this showed the
    // cruising height before, which the F-16 flew far above).
    const ceil = (a: AircraftDef) => a.ceilingFt;
    if (big) rows.push(["Flies up to", `${ceil(ac).toLocaleString()} ft`, ceil(ac) / max(ceil)]);
    // Slowest it can fly with flaps and wheels down (a helicopter can stop and hover).
    if (big) rows.push(["Stall speed", isHelicopter(ac) ? "0 kt (hovers)" : `${ac.vstall.toLocaleString()} kt`, ac.vstall / max((a) => a.vstall)]);
    return h(`div.plane-stats${big ? ".big" : ""}`, {}, rows.map(([label, value, f]) =>
      h("div.stat", {}, [
        h("span.stat-label", {}, label),
        h("span.stat-bar", {}, [h("span.stat-fill", { style: { width: `${Math.max(6, Math.round(f * 100))}%` } })]),
        h("span.stat-value", {}, value),
      ]),
    ));
  }

  /** A rendered picture of the playne (from its 3D model) on a sky-and-livery background. */
  private planePicture(ac: AircraftDef, big = false): HTMLElement {
    const img = h("img.plane-pic", { src: asset(`models/thumbs/${ac.id}.webp`), alt: `${ac.maker} ${ac.model}`, draggable: false, loading: "lazy" });
    return h(`div.plane-swatch${big ? ".big" : ""}`, { style: { background: `linear-gradient(160deg, #d8ecfb 0%, #f4f9fd 60%, ${ac.livery.stripe}22 100%)` } }, [img]);
  }

  private planeCard(ac: AircraftDef): HTMLElement {
    const p = this.host.progress;
    const mine = owns(p, ac);
    const selected = p.selectedPlane === ac.id;
    let status: HTMLElement;
    if (mine) status = h("span.plane-status.mine", {}, selected ? "✓ Flying this one" : "In your hangar");
    else if (ac.unlock.type === "graduation") status = h("span.plane-status", {}, "🎓 Graduate Flight School");
    else if (waitingForOthers(p, ac)) status = h("span.plane-status.special", {}, "🔒 Own every other playne");
    else if (ac.unlock.type === "wings") status = h(`span.plane-status${canBuy(p, ac) ? ".buy" : ""}`, {}, [h("span.wing-icon", { html: ICONS.wing }), `${ac.unlock.price}`]);
    else status = h("span.plane-status", {}, "Special");
    const special = ac.unlock.type === "wings" && !!ac.unlock.afterAllOthers;
    const card = h(`button.plane-card${mine ? "" : ".locked"}${selected ? ".selected" : ""}${special ? ".super" : ""}`, { type: "button" }, [
      this.planePicture(ac),
      h("div.plane-maker", {}, ac.maker),
      h("div.plane-model", {}, ac.model),
      h("div.plane-facts", {}, ac.category),
      this.planeStats(ac),
      status,
    ]);
    card.addEventListener("click", () => {
      this.host.sfx("click");
      this.planeDetails(ac);
    });
    return card;
  }

  /** Details card for one playne, with the choices (buy / fly / close). Nothing happens without a tap. */
  private planeDetails(ac: AircraftDef, justBought = false): void {
    const p = this.host.progress;
    this.layer.querySelector(".plane-sheet")?.remove();
    const mine = owns(p, ac);
    const selected = p.selectedPlane === ac.id;
    // Closing the card ends its description too (the playne's intro may still be talking).
    const close = () => {
      sheet.remove();
      this.host.leftScreen();
    };
    const actions: HTMLElement[] = [];
    const btn = (cls: string, label: (string | HTMLElement)[] | string, onclick: () => void) => h(`button.btn.${cls}`, { type: "button", onclick }, label);
    let note = "";
    if (justBought) {
      note = "It's yours! Do you want to fly it now?";
      actions.push(btn("secondary", "Maybe later", close));
      actions.push(btn("primary", [h("span", { html: ICONS.plane }), "Fly it now"], () => this.choosePlane(ac, close)));
    } else if (mine) {
      if (selected) {
        note = "You're flying this one.";
        actions.push(btn("primary", "OK", close));
      } else {
        note = carriesPassengers(ac) ? "This playne is in your hangar." : isHelicopter(ac) ? `Helicopters take off and land anywhere, so the ${ac.spoken} flies in Free Flight.` : ac.biplane ? "The stunt biplane is for stunts, not passengers, so it flies in Free Flight." : ac.blackbird ? `The ${ac.spoken} has two seats, both for the crew and none for passengers, so it flies in Free Flight only.` : "Fighter jets have one seat, so they fly in Free Flight only.";
        actions.push(btn("secondary", "Close", close));
        actions.push(btn("primary", [h("span", { html: ICONS.plane }), "Fly this playne"], () => this.choosePlane(ac, close)));
      }
    } else if (ac.unlock.type === "wings") {
      const price = ac.unlock.price;
      actions.push(btn("secondary", "Close", close));
      if (waitingForOthers(p, ac)) {
        const left = AIRCRAFT.filter((o) => o.id !== ac.id && !owns(p, o)).length;
        note = `Super special! Buy every other playne first (${left} to go), then the ${ac.spoken} can be yours for ${price} Wings.`;
        actions.push(h("button.btn.primary", { type: "button", disabled: true }, ["🔒 ", `${price} Wings`]));
      } else if (canBuy(p, ac)) {
        note = `You have ${p.wings} Wings.`;
        actions.push(btn("primary.buy-btn", [h("span.wing-icon", { html: ICONS.wing }), `Buy for ${price} Wings`], () => {
          buy(p, ac);
          this.host.saveProgress();
          this.host.sfx("cash");
          this.host.say(LINES.bought, true);
          this.hangarRefresh();
          this.planeDetails(ac, true);
        }));
      } else {
        note = `You need ${price - p.wings} more Wings. Fly charters to earn them!`;
        actions.push(h("button.btn.primary", { type: "button", disabled: true }, [h("span.wing-icon", { html: ICONS.wing }), `${price} Wings`]));
      }
    } else {
      note = ac.unlock.type === "graduation" ? "Finish all of Flight School to unlock this playne." : "A special playne.";
      actions.push(btn("primary", "OK", close));
    }
    // The big picture turns into the real 3D model once it loads: drag to spin it.
    const pic = this.planePicture(ac, true);
    pic.append(h("div.spin-hint", { "aria-hidden": "true" }, "👆 Drag to spin"));
    // (The iPad can take the 3D view back when graphics memory is short: once more, then the picture stays.)
    const spin = (again: boolean): void => {
      void import("./planeSpin.ts")
        .then((m) => pic.isConnected && m.mountPlaneSpinner(pic, asset(`models/${ac.id}.glb`), (e) => {
          console.warn("3D viewer unavailable", e);
          if (again) setTimeout(() => pic.isConnected && spin(false), 1200);
        }))
        .catch((e) => console.warn("3D viewer unavailable", e));
    };
    spin(true);
    const sheet = h("div.plane-sheet", { onclick: (e: Event) => e.target === sheet && close() }, [
      h("div.plane-sheet-card", {}, [
        pic,
        h("div.plane-sheet-info", {}, [
        h("div.plane-maker", {}, ac.maker),
        h("h2.plane-sheet-title", {}, ac.model),
        h("div.plane-facts", {}, (() => {
          if (ac.biplane) return `${ac.category} · 2 seats, open cockpits`;
          if (isHelicopter(ac)) return `${ac.category} · ${ac.tiltrotor ? "tilting rotors" : "twin rotors"}`;
          const engine = ac.kind === "piston" ? "propeller" : ac.kind === "turboprop" ? "turboprop" : "jet";
          return ac.category.toLowerCase().includes(engine) ? ac.category : `${ac.category} · ${engine}`;
        })()),
        this.planeStats(ac, true),
        h("p.plane-wow", {}, ac.wow),
        note ? h("p.plane-note", {}, note) : null,
        ]),
        h("div.plane-sheet-actions", {}, actions),
      ]),
    ]);
    // Page to the neighbouring playnes (same order as the hangar, wrapping round): the arrows
    // beside the card, a swipe across the card (not on the 3D playne, which spins), or the
    // arrow keys.
    const at = AIRCRAFT.findIndex((a) => a.id === ac.id);
    const page = (step: number) => {
      this.host.sfx("click");
      this.planeDetails(AIRCRAFT[(at + step + AIRCRAFT.length) % AIRCRAFT.length]);
    };
    const arrow = (step: number) =>
      h(`button.sheet-page.${step < 0 ? "prev" : "next"}`, { type: "button", "aria-label": step < 0 ? "Previous playne" : "Next playne", onclick: () => page(step) }, step < 0 ? "‹" : "›");
    sheet.append(arrow(-1), arrow(1));
    const cardEl = sheet.firstElementChild as HTMLElement;
    let swipe: { x: number; y: number; id: number } | null = null;
    cardEl.addEventListener("pointerdown", (e) => {
      const t = e.target as HTMLElement;
      swipe = t.closest(".plane-swatch, button") ? null : { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    cardEl.addEventListener("pointerup", (e) => {
      if (!swipe || swipe.id !== e.pointerId) return;
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) page(dx < 0 ? 1 : -1);
    });
    cardEl.addEventListener("pointercancel", () => (swipe = null));
    const onKey = (e: KeyboardEvent) => {
      if (!sheet.isConnected) return document.removeEventListener("keydown", onKey);
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        document.removeEventListener("keydown", onKey);
        page(e.key === "ArrowLeft" ? -1 : 1);
      } else if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    this.layer.append(sheet);
    if (!justBought) {
      this.host.say(tpl.planeIntro(ac.spoken), true);
      this.host.say(tpl.planeWow(ac.wow));
    }
  }

  private choosePlane(ac: AircraftDef, close: () => void): void {
    this.host.progress.selectedPlane = ac.id;
    this.host.saveProgress();
    this.host.sfx("ding");
    close();
    this.hangarRefresh();
  }

  private hangarRefresh(): void {
    const grid = this.layer.querySelector(".hangar-grid");
    if (!grid) return;
    clear(grid as HTMLElement);
    for (const ac of AIRCRAFT) grid.append(this.planeCard(ac));
    const pill = this.layer.querySelector(".wings-pill b");
    if (pill) pill.textContent = String(this.host.progress.wings);
  }

  // ------------------------------------------------------------ debrief

  debrief(r: FlightResult, rewards: Reward[], newStamp: boolean, next: { label: string; go: () => void }, onAgain: (() => void) | null, onHome: () => void): void {
    const total = rewards.reduce((a, b) => a + b.wings, 0);
    const stars = h("div.stars");
    if (r.landing) {
      for (let i = 0; i < 3; i++) {
        const lit = i < r.stars;
        const s = h(`span.star${lit ? ".lit" : ""}`, { html: ICONS.star, style: { animationDelay: `${0.35 + i * 0.35}s` } });
        stars.append(s);
        if (lit) setTimeout(() => this.host.sfx("star"), 350 + i * 350);
      }
    }
    const word = r.landing === "butter" ? "BUTTER!" : r.landing === "smooth" ? "Smooth landing!" : r.landing === "firm" ? "Firm landing!" : "Great job!";
    const details = r.landing
      ? h("ul.landing-checks", {}, [
          h(`li${r.landing !== "firm" ? ".ok" : ""}`, {}, `Soft touchdown${r.sinkFpm !== null ? ` (${r.sinkFpm} ft/min)` : ""}`),
          h(`li${r.centerline ? ".ok" : ""}`, {}, "On the centerline"),
          h(`li${r.zone ? ".ok" : ""}`, {}, "In the touchdown zone"),
        ])
      : null;
    const list = h("ul.rewards", {}, rewards.map((x) => h("li", {}, [h("span", {}, x.label), h("b", {}, [h("span.wing-icon", { html: ICONS.wing }), `+${x.wings}`])])));
    this.show(
      h("div.debrief", {}, [
        h("h1.debrief-word", {}, word),
        stars,
        details,
        list,
        h("div.debrief-total", {}, [h("span.wing-icon", { html: ICONS.wing }), `+${total} Wings`]),
        newStamp ? h("div.stamp", {}, [h("span", {}, "✈ PASSPORT"), h("b", {}, airportByCode((r.mission as { to: string }).to).code)]) : null,
        h("div.debrief-actions", {}, [
          h("button.btn.secondary", { type: "button", onclick: onHome }, [h("span", { html: ICONS.home }), "Home"]),
          onAgain ? h("button.btn.secondary", { type: "button", onclick: onAgain }, [h("span.again-icon", { "aria-hidden": "true" }, "↻"), "Fly again"]) : null,
          h("button.btn.primary", { type: "button", onclick: next.go }, [h("span", { html: ICONS.plane }), next.label]),
        ]),
      ]),
    );
    setTimeout(() => this.host.sfx("cash"), 1600);
  }

  graduation(onDone: () => void): void {
    this.host.say(LINES.graduation, true);
    this.show(
      h("div.graduation", {}, [
        h("div.gold-wings", { html: ICONS.wing }),
        h("h1", {}, "You graduated!"),
        h("p", {}, "Here are your gold pilot wings and your very first jet:"),
        h("div.grad-plane", {}, "Embraer Phenom 100EX"),
        h("button.btn.primary", { type: "button", onclick: onDone }, [h("span", { html: ICONS.plane }), "Go to the hangar"]),
      ]),
    );
  }

  breakTime(onParentContinue: () => void): void {
    this.host.say(LINES.timeToLand, true);
    const btn = h("button.btn.secondary", { type: "button" }, "Grown-ups: hold to keep playing");
    holdToOpen(btn, onParentContinue);
    this.show(h("div.break", {}, [h("div.break-icon", {}, "😴"), h("h1", {}, "Time for a break, Captain!"), btn]));
  }

  // ------------------------------------------------------------ parent corner

  parentGate(onPass: () => void, onCancel: () => void): void {
    const a = 3 + Math.floor(Math.random() * 6);
    const b = 4 + Math.floor(Math.random() * 5);
    const answer = a * b;
    const options = shuffle([answer, answer + a, answer - b, answer + a + b]);
    this.show(
      h("div.gate", {}, [
        h("h1", {}, "For grown-ups"),
        h("p", {}, `What is ${a} × ${b}?`),
        h("div.gate-options", {}, options.map((o) => h("button.btn.secondary", { type: "button", onclick: () => (o === answer ? onPass() : onCancel()) }, String(o)))),
        h("button.btn.link", { type: "button", onclick: onCancel }, "Back"),
      ]),
    );
  }

  parentCorner(onClose: () => void, note = ""): void {
    const s = this.host.settings;
    const p = this.host.progress;
    const field = (label: string, input: HTMLElement, help?: string) => h("label.field", {}, [h("span.field-label", {}, label), input, help ? h("span.field-help", {}, help) : null]);
    const sel = (id: string, value: string, opts: [string, string][]) => {
      const e = h("select", { id }, opts.map(([v, t]) => h("option", { value: v, selected: v === value }, t)));
      return e;
    };
    const world = sel("set-world", s.world, [["auto", "Automatic (Google if a key is set)"], ["google", "Google Photorealistic 3D"], ["ion", "Cesium ion"], ["basic", "Cartoon world (no key, works offline)"], ["photo", PHOTO_LISTS.length > 1 ? "Real photos, test (Tri-Cities, New York and Mobile; no key)" : "Real photos, test (Tri-Cities and New York; no key)"]]);
    const gkey = h("input", { id: "set-gkey", type: "password", value: s.googleKey, placeholder: "Google Maps Platform API key", autocomplete: "off", spellcheck: false });
    const ion = h("input", { id: "set-ion", type: "password", value: s.ionToken, placeholder: "Cesium ion access token", autocomplete: "off", spellcheck: false });
    const quality = sel("set-quality", s.quality, [["auto", "Automatic"], ["high", "High (computer)"], ["low", "Low (older iPad)"]]);
    const assist = sel("set-assist", String(s.assistLevel), [["1", "1 · You steer (co-pilot does the rest)"], ["2", "2 · Up & down too"]]);
    const check = (id: string, v: boolean) => h("input", { id, type: "checkbox", checked: v });
    const tilt = check("set-tilt", s.tilt);
    const invert = check("set-invert", s.invertPitch);
    const flip = check("set-flip", s.tiltFlipPitch);
    const crashes = check("set-crashes", s.crashes);
    const autoSpeed = check("set-autospeed", s.freeAutoSpeed);
    const solo = check("set-solo", s.soloCharters !== false);
    const freeHelp = check("set-freehelp", s.freeLandingHelp === true);
    const realControls = check("set-realcontrols", s.realControls === true);
    const realStalls = check("set-realstalls", s.realStalls === true);
    const realism = check("set-realism", s.realism === true);
    const heavy = check("set-heavy", s.heavy === true);
    const autoGear = check("set-autogear", s.autoGear === true);
    const rotorAir = check("set-rotorair", s.rotorAir === true);
    const wind = sel("set-wind", s.wind ?? "off", [["off", "Calm (no wind)"], ["light", "Light breeze (6 to 11 knots)"], ["strong", "Strong and gusty (14 to 22 knots)"]]);
    const clouds = check("set-clouds", s.clouds !== false);
    const cloudStyle = sel("set-cloudstyle", s.cloudStyle ?? "light", [["light", "3D, smoother (default)"], ["full", "3D, full detail (slower)"], ["painted", "Painted (fastest)"]]);
    const detailNames = ["Smoothest", "Smoother", "Normal", "Sharper", "Sharpest"];
    const mapDetail = h("input", { id: "set-detail", type: "range", min: "1", max: "5", step: "1", value: String(s.mapDetail ?? 3) }) as HTMLInputElement;
    const detailName = h("span.field-value", {}, detailNames[(s.mapDetail ?? 3) - 1]);
    mapDetail.addEventListener("input", () => (detailName.textContent = detailNames[Number(mapDetail.value) - 1]));
    // Game controller sticks: 1 (gentle) to 10 (sharp).
    const stickRow = (id: string, v: number) => {
      const r = h("input", { id, type: "range", min: "1", max: "10", step: "1", value: String(v) }) as HTMLInputElement;
      const name = h("span.field-value", {}, String(v));
      r.addEventListener("input", () => (name.textContent = r.value));
      return { r, el: h("div.range-row", {}, [r, name]) };
    };
    const leftStick = stickRow("set-left-stick", s.leftStick ?? 5);
    const rightStick = stickRow("set-right-stick", s.rightStick ?? 5);
    const uiSize = sel("set-uisize", String(s.uiSize ?? 0), [["0", "Automatic (smaller on phones)"], ["1", "Full size"], ["0.9", "90%"], ["0.8", "80%"], ["0.7", "70%"], ["0.6", "60%"], ["0.5", "50%"]]);
    const homeCartoon = check("set-home-cartoon", s.homeCartoon !== false);
    const menuStill = check("set-menu-still", s.menuStill !== false);
    const freeTips = check("set-freetips", s.freeTips === true);
    const perf = check("set-perf", s.perfStats === true);
    const unlock = check("set-unlock", p.unlockAll);
    const volume = h("input", { id: "set-volume", type: "range", min: "0", max: "1", step: "0.05", value: String(s.volume) });
    const minutes = sel("set-minutes", String(s.sessionMinutes), [["0", "Off"], ["15", "15 minutes"], ["20", "20 minutes"], ["30", "30 minutes"], ["45", "45 minutes"]]);
    const msg = h("p.field-msg", { role: "status" }, note);
    // Load a save file (or a text file holding an old backup code).
    const fileIn = h("input", { type: "file", accept: ".json,application/json,.txt,text/plain", hidden: true }) as HTMLInputElement;
    fileIn.addEventListener("change", async () => {
      const f = fileIn.files?.[0];
      fileIn.value = "";
      if (!f) return;
      const got = readSave(await f.text().catch(() => ""), deviceClass());
      if (!got) {
        msg.textContent = "That file isn't a Playnes save.";
        return;
      }
      const g = got.progress;
      if (!confirm(`Load this save? ${g.wings} Wings, ${g.planes.length} playnes, ${g.flights} flights${got.pilot ? `, pilot ${got.pilot.name}` : ""}${got.settings ? ", and its settings" : ""}. It replaces ${got.settings ? "what is" : "the progress"} on this device.`)) return;
      Object.assign(p, g);
      unlock.checked = p.unlockAll;
      this.host.saveProgress();
      if (got.pilot) saveLook(got.pilot);
      if (got.pilots) storePilots(got.pilots);
      if (got.settings) {
        const was = { world: s.world, quality: s.quality, homeCartoon: s.homeCartoon };
        Object.assign(s, got.settings);
        const reload = was.world !== s.world || was.quality !== s.quality || (!__TEST3__ && (was.homeCartoon !== false) !== (s.homeCartoon !== false));
        this.host.saveSettings(reload);
        // This page again, showing them (a new map goes back to the home screen by itself).
        if (!reload) this.parentCorner(onClose, "Save loaded, with its settings.");
        return;
      }
      msg.textContent = "Save loaded.";
    });
    const offlineMsg = h("p.field-msg", { role: "status" }, "Downloads about 90 MB so the cartoon world works in the car or on a playne. Install to the Home Screen first.");

    /** Everything as picked on this page, put into `s`. Says whether the map has to load again. */
    const pick = (s: Settings): boolean => {
      const worldChanged = world.value !== s.world || gkey.value !== s.googleKey || ion.value !== s.ionToken || quality.value !== s.quality || homeCartoon.checked !== (s.homeCartoon !== false);
      s.homeCartoon = homeCartoon.checked;
      s.menuStill = menuStill.checked;
      s.world = world.value as Settings["world"];
      s.googleKey = gkey.value.trim();
      s.ionToken = ion.value.trim();
      s.quality = quality.value as Settings["quality"];
      s.assistLevel = Number(assist.value);
      s.tilt = tilt.checked;
      s.invertPitch = invert.checked;
      s.tiltFlipPitch = flip.checked;
      s.crashes = crashes.checked;
      s.freeAutoSpeed = autoSpeed.checked;
      s.soloCharters = solo.checked;
      s.freeLandingHelp = freeHelp.checked;
      s.realControls = realControls.checked;
      s.realStalls = realStalls.checked;
      s.realism = realism.checked;
      s.heavy = heavy.checked;
      s.rotorAir = rotorAir.checked;
      s.autoGear = autoGear.checked;
      s.wind = wind.value as Settings["wind"];
      s.clouds = clouds.checked;
      if (__ENGINE__ === "three") s.cloudStyle = cloudStyle.value as Settings["cloudStyle"];
      if (__ENGINE__ === "three") s.mapDetail = Number(mapDetail.value);
      if (__ENGINE__ === "three") s.uiSize = Number(uiSize.value);
      s.freeTips = freeTips.checked;
      s.perfStats = perf.checked;
      s.leftStick = Number(leftStick.r.value);
      s.rightStick = Number(rightStick.r.value);
      s.volume = Number(volume.value);
      s.sessionMinutes = Number(minutes.value);
      return worldChanged;
    };
    const asPicked = () => {
      const t = { ...s };
      pick(t);
      return JSON.stringify(t);
    };
    const opened = asPicked();
    /** Back: ask first when something was changed and not saved. */
    const leave = () => {
      if (asPicked() === opened && unlock.checked === p.unlockAll) return onClose();
      const shut = () => ask.remove();
      const yes = h("button.btn.primary", { type: "button", onclick: () => { shut(); save(); } }, "Yes");
      const ask = h("div.plane-sheet.ask-save", { role: "dialog", "aria-label": "Save your changes?", onclick: (e: Event) => e.target === ask && shut() }, [
        h("div.ask-card", {}, [
          h("h2", {}, "Save your changes?"),
          h("div.ask-buttons", {}, [
            yes,
            h("button.btn.secondary", { type: "button", onclick: () => { shut(); onClose(); } }, "No"),
            h("button.btn.link", { type: "button", onclick: shut }, "Keep editing"),
          ]),
        ]),
      ]);
      this.layer.append(ask);
      yes.focus({ preventScroll: true });
    };
    const save = () => {
      const worldChanged = pick(s);
      p.unlockAll = unlock.checked;
      this.host.saveProgress();
      this.host.saveSettings(worldChanged);
      onClose();
    };
    let resetArmed = false;
    const resetBtn = h("button.btn.danger", { type: "button" }, "Reset all progress");
    resetBtn.addEventListener("click", () => {
      if (!resetArmed) {
        resetArmed = true;
        resetBtn.textContent = "Tap again to erase everything";
        return;
      }
      Object.assign(p, { wings: 0, planes: ["c172"], selectedPlane: "c172", lessonsDone: [], graduated: false, airportsVisited: ["TRI"], airportsDeparted: [], chartersDone: [], landedAt: [], freeLandedAt: [], tourDone: false, heliTourDone: false, currentAirport: "TRI", flights: 0, butterLandings: 0, unlockAll: false });
      this.host.saveProgress();
      unlock.checked = false;
      msg.textContent = "Progress reset.";
      resetBtn.textContent = "Reset all progress";
      resetArmed = false;
    });

    this.show(
      h("div.parent", {}, [
        h("div.topbar", {}, [h("button.round-btn", { type: "button", "aria-label": "Close", html: ICONS.back, onclick: leave }), h("h1.screen-title", {}, "Grown-up settings"), h("div.round-spacer")]),
        h("div.parent-body", {}, [
          h("section", {}, [
            h("h2", {}, "World map"),
            field("Map source", world, `Now showing: ${({ google: "Google Photorealistic 3D", ion: "Cesium ion", cartoon: "offline cartoon map", basic: "simple globe" } as Record<string, string>)[this.host.worldKind] ?? this.host.worldKind}. Google and Cesium need internet; the cartoon world works anywhere.`),
            this.host.worldNote ? h("p.field-msg.warn", {}, this.host.worldNote) : null,
            field("Google Maps API key", gkey, "See docs/SETUP.md. Restrict the key to https://<you>.github.io/* and the Map Tiles API."),
            field("Cesium ion token (optional)", ion),
            field("Graphics quality", quality),
            __ENGINE__ === "three" ? field("Size of buttons and text", uiSize, "Smaller leaves more room for the view. The 3D picture stays as sharp.") : null,
            h("label.check", {}, [clouds, "Clouds (puffy clouds and the cloud layer on long charters)"]),
            __ENGINE__ === "three"
              ? field("Cloud look", cloudStyle, "Test2, iPads and computers (phones always use painted clouds). Smoother: real 3D clouds drawn more lightly, a little softer. Full detail: the 3D clouds as before, slower on an iPad. Painted: the flat painted clouds, fastest.")
              : null,
            __ENGINE__ === "three"
              ? field("Map detail", h("div.range-row", {}, [mapDetail, detailName]), "Test2 only. Sharper draws more of the screen's pixels and loads finer map pieces; it still eases off by itself if frames get slow. If the page reloads by itself, turn it down.")
              : null,
            __TEST3__ ? null : h("label.check", {}, [homeCartoon, "Cartoon map behind the menus (smoother on iPads; the chosen map still shows when flying)"]),
            __TEST3__ ? null : h("label.check", {}, [menuStill, "Still picture behind the menus (off: the map slowly circles the airport)"]),
            h("label.check", {}, [perf, "Show performance numbers while flying (to help track down slowdowns: take a screenshot when it gets slow)"]),
            this.host.worldKind === "google"
              ? h("div.code-row", {}, [
                  h("button.btn.secondary", { type: "button", onclick: () => { save(); this.host.runSpeedTest(); } }, "Run speed test"),
                  h("p.field-help", {}, __ENGINE__ === "three" ? "About 5 minutes over New York in Google's 3D map, with one part of the picture switched off at a time (parts of it will look wrong while it runs). Take a screenshot of the results." : "About 5 minutes at LaGuardia and over New York in Google's 3D map, trying a few graphics settings. Take a screenshot of the results."),
                ])
              : null,
            h("div.code-row", {}, [
              h("button.btn.secondary", {
                type: "button",
                onclick: async (e: Event) => {
                  const btn = e.currentTarget as HTMLButtonElement;
                  btn.disabled = true;
                  offlineMsg.textContent = "Downloading the map, playnes and voices...";
                  const r = await saveForOffline((d, t) => (offlineMsg.textContent = `Saving for offline: ${d} of ${t}...`)).catch((e: unknown) => (console.warn("save for offline:", e), null));
                  offlineMsg.textContent = !r ? "Couldn't save the game here. Close it, open it again on Wi-Fi, and try once more." : r.failed ? `Saved ${r.ok} files; ${r.failed} failed. Try again on Wi-Fi.` : `All set! The cartoon world now works with no internet (${r.ok} files).`;
                  btn.disabled = false;
                },
              }, "Save for offline play"),
            ]),
            offlineMsg,
            (() => {
              const rep = safetyReport();
              let frameErr = "";
              try {
                frameErr = localStorage.getItem("playnes.lastFrameError") ?? "";
              } catch {
                /* none */
              }
              const lost = readGlLost(), last = lost[lost.length - 1];
              if (!rep.lastError && !frameErr && !last) return h("p.field-help", {}, "Graphics: no problems recorded.");
              const box = h("div.gfx-report", {}, [
                h("p.field-help", {}, `Graphics safety: ${rep.off.length ? `turned off ${rep.off.map((f) => FEATURE_NAMES[f]).join(", ")}` : "nothing turned off"}.`),
                rep.lastError ? h("p.field-help", {}, `Last rendering error${rep.when ? ` (${new Date(rep.when).toLocaleString()}, version ${rep.build ?? "?"})` : ""}: ${rep.lastError}`) : null,
                frameErr ? h("p.field-help", {}, `Last game error: ${frameErr}`) : null,
                last ? h("p.field-help", {}, `This device took the game's graphics memory back ${lost.length === 1 ? "once" : `${lost.length} times`} this week (last: ${new Date(last.t).toLocaleString()}; ${last.d}). The 3D map holds ${Math.round((1 - mapShare(lost, Date.now())) * 100)}% less for a few days, so it doesn't happen again.`) : null,
                h("button.btn.secondary", {
                  type: "button",
                  onclick: () => {
                    resetSafety();
                    clearGlLost();
                    try {
                      localStorage.removeItem("playnes.lastFrameError");
                    } catch {
                      /* none */
                    }
                    box.textContent = "Graphics safety reset. Reload the game to try everything again.";
                  },
                }, "Reset graphics safety"),
              ]);
              return box;
            })(),
          ]),
          h("section", {}, [
            h("h2", {}, "Flying"),
            field("Co-pilot help", assist),
            h("label.check", {}, [tilt, "Tilt the iPad to steer"]),
            h("label.check", {}, [flip, "Tilt: flip up and down (if it feels backwards)"]),
            h("label.check", {}, [invert, "Invert up/down on the yoke"]),
            h("label.check", {}, [crashes, "Free Flight: allow crashes (off = the co-pilot always saves the playne)"]),
            h("label.check", {}, [autoGear, "Free Flight: automatic landing gear. If you forget the wheels, they come down by themselves just before the ground (off = landing with the wheels up is a crash; with the co-pilot's tips on, you're warned first)"]),
            h("label.check", {}, [autoSpeed, "Free Flight: co-pilot holds the speed (off = the lever is a real throttle)"]),
            h("label.check", {}, [freeTips, "Free Flight: co-pilot tips: spoken how-to tips and flashing hints on the controls (off = a quiet co-pilot; landings, rewards and fun facts are still announced)"]),
            h("label.check", {}, [realControls, "Free Flight: real controls. The stick rolls and pitches the playne and it stays where you put it: banked, climbing or diving (off = Easy: let go and it flies level)"]),
            h("label.check", {}, [realStalls, "Free Flight: real stalls. Fly too slowly and the wing stalls: the nose drops and you lose height until you push forward and add power (fly-by-wire jets protect themselves, like the real ones: the F-16, Praetor 600, Falcon 8X, Gulfstreams and Global 8000)"]),
            h("label.check", {}, [realism, "Free Flight: realistic details. Rudder (buttons on screen, Q / E keys, a controller's right stick); propellers pull left at full power (the PC-12 strongly on the takeoff run); the float just above the runway, and bounces after a hard landing; the F-16 rolls at its full rate and slows by holding its nose up after touchdown; the Chinook taxis on its wheels"]),
            h("label.check", {}, [heavy, "Weight in the controls. Playnes take a moment to start and stop tilting and pulling up: hardly noticeable in the F-16, a good half second in the biggest jets (off = they answer at once; never in lessons)"]),
            h("label.check", {}, [rotorAir, "Chinook: rotor air. A cushion of air near the ground, extra lift once it moves, and it can sink into its own downwash if it comes straight down fast: fly forward to get out (off = the lever alone decides)"]),
            field("Free Flight wind", wind, "Blows the playne sideways over the ground (point into it to fly straight), with bumps when it's strong. From a new direction each flight."),
            h("label.check", {}, [freeHelp, "Free Flight: co-pilot helps land and take off: lines up, holds the glide path, flares, keeps the takeoff straight (off = you fly it; the brakes still stop you after touchdown)"]),
            h("label.check", {}, [solo, "Charters to an airport you've landed at before are solo: no rings, tips or co-pilot help (off = the co-pilot always helps)"]),
            field("Controller: left stick (flying)", leftStick.el, "1 = gentle, 10 = sharp (5 is normal). Lower it if small pushes turn the playne too much. Let go and the playne levels out; with real controls on it stays where you leave it."),
            field("Controller: right stick (looking)", rightStick.el, "1 = slow, 10 = fast (5 is normal)."),
            field("Volume", volume),
            field("Break reminder", minutes),
          ]),
          h("section", {}, [
            h("h2", {}, "Progress"),
            h("p.field-help", {}, `${p.wings} Wings · ${p.planes.length} playnes · ${p.flights} flights · ${p.lessonsDone.length}/5 lessons`),
            h("label.check", {}, [unlock, "Unlock all playnes (special days)"]),
            h("div.code-row", {}, [
              h("button.btn.secondary", {
                type: "button",
                onclick: async () => {
                  const now = { ...s }; // (also what was changed on this page and not saved yet)
                  pick(now);
                  const how = await deliverSave(makeSave(p, loadLook(), loadPilots(), new Date(), now, deviceClass()));
                  msg.textContent =
                    how === "cancelled" ? "Not saved." : how === "shared" ? "Save file made. Keep it somewhere safe (Files is a good place)." : "Save file downloaded. Keep it somewhere safe.";
                },
              }, "Save to a file"),
              h("button.btn.secondary", { type: "button", onclick: () => fileIn.click() }, "Load a save file"),
            ]),
            h("p.field-help", {}, "The file holds Wings, playnes, lessons, flights, your pilots and these settings (never the map keys). Use it to move to another iPad, or between Safari and the Home Screen app (they keep separate progress). Old backup codes in a text file work too."),
            fileIn,
            msg,
            resetBtn,
          ]),
          h("div.parent-actions", {}, [h("button.btn.primary", { type: "button", onclick: save }, "Save")]),
          h("p.field-help", {}, `Playnes is a private family game. Map data © Google or Cesium as credited on screen; offline map from AWS Terrain Tiles and Natural Earth; ${__TEST3__ ? "menu picture taken in the game over USDA NAIP aerial photos; " : ""}airport buildings © OpenStreetMap contributors via Overture Maps; town and city names from GeoNames (CC BY 4.0).${PHOTO_LISTS.length > 1 ? " Real photos: aerial photos USDA NAIP; buildings © OpenStreetMap contributors and others via Overture Maps (ODbL); beyond the photos © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021)." : ""} Version ${__BUILD__}.`),
        ]),
      ]),
    );
  }
}

function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** Press and hold for 1.5 s to activate (keeps small hands out of settings). */
function holdToOpen(btn: HTMLElement, fn: () => void): void {
  let t: number | undefined;
  btn.dataset.padHold = "1"; // (a controller's A holds it too: padNav.ts)
  const start = (e: Event) => {
    e.preventDefault();
    btn.classList.add("holding");
    t = window.setTimeout(() => {
      btn.classList.remove("holding");
      fn();
    }, 1500);
  };
  const stop = () => {
    btn.classList.remove("holding");
    clearTimeout(t);
  };
  btn.addEventListener("pointerdown", start);
  btn.addEventListener("pointerup", stop);
  btn.addEventListener("pointerleave", stop);
  btn.addEventListener("pointercancel", stop);
  btn.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Enter") fn();
  });
}

// Side view of a Cessna-style trainer with tappable parts for Lesson 1.

