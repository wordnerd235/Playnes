// Playnes entry point: boots the world, menus, flights and saving.
import { FreezeLog } from "./game/freezes.ts";
import "./testCopy.ts";
import "./cesium-base.ts";
import "cesium/Build/Cesium/Widgets/widgets.css";
import "./styles.css";
import { FIRST_STUNT, MEDAL_WINGS, figure, type StuntDone } from "./game/stunts.ts";
import type { ShowResult } from "./game/stuntFlight.ts";
import { showCard, stuntPanel } from "./ui/stuntPanel.ts";
import { Cartesian3, Math as CMath } from "cesium";
import { aircraftById, isHelicopter } from "./data/aircraft.ts";
import { AIRPORTS, ALL_AIRPORTS, airportByCode, isPlayable, nearestAirport, playableBounds, setPlayableArea, type Airport } from "./data/airports.ts";
import { LINES, type Line } from "./data/lines.ts";
import { fillStandaloneScreen, screenSizes } from "./ui/fullHeight.ts";
import { applyPageSize } from "./ui/pageSize.ts";
import { Audio } from "./audio/audio.ts";
import { FlightSession, type FlightResult, type FreeLanding, type FreeSnapshot, type Mission } from "./game/flight.ts";
import { charterKey, charterPlaneAt, charterRewards, freeLandingRewards, landedBefore, landingRewards, loadProgress, recordLanding, REWARDS, ringRewards, takeoffBonus, total, requestPersistence, saveProgress, type Progress, type Reward } from "./game/progress.ts";
import { noteGlLost } from "./engine/three/glCare.ts";
import { flightOver, noteFlying, stoppedFlight, stoppedText } from "./game/stopped.ts";
import { googleKey, ionToken, loadSettings, resolveWorld, saveSettings, SPEED_TEST_PLANE, speedTestSettings, type Settings } from "./game/settings.ts";
import { Controls } from "./input/controls.ts";
import { destination, distance } from "./sim/geo.ts";
import { Hud } from "./ui/hud.ts";
import type { BigMap } from "./ui/maps.ts";
import { ICONS } from "./ui/icons.ts";
import { HELI_TOUR, STUNT_TOUR, TILT_TOUR, TOUR } from "./ui/tour.ts";
import { LESSONS, Screens, type RejoinInfo, type ScreenHost } from "./ui/screens.ts";
import { createWorld, qualityLevel, setGraphicsRecoveredHandler, type World } from "./world/world.ts";
import { cloudPrefs } from "./world/cloudPrefs.ts";
import { runSpeedTest, type PhaseResult, type SpeedTestHost } from "./game/speedTest.ts";
import { runPartsTest, type PartResult } from "./game/speedParts.ts";
import { NetSession } from "./net/session.ts";
import { chat } from "./ui/chat.ts";
import { GroupPanel } from "./ui/group.ts";
import { loadLook } from "./avatar/look.ts";
import { asset, MENU_PICTURE } from "./assets.ts";
import { pad } from "./input/pad.ts";
import { helpChoice, openPadGuide } from "./ui/padGuide.ts";
import { initCleanView } from "./ui/cleanView.ts";

const app = document.getElementById("app") as HTMLElement;

// iPad Safari ignores "user-scalable=no" in the browser, so stop pinch and double-tap zoom
// ourselves (quick taps on the yoke, throttle and buttons would otherwise zoom the page).
for (const ev of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });
let lastTouchEnd = 0;
document.addEventListener(
  "touchend",
  (e) => {
    const now = performance.now();
    // A second tap within 300 ms is what Safari treats as "double-tap to zoom".
    if (now - lastTouchEnd < 300 && e.touches.length === 0) e.preventDefault();
    lastTouchEnd = now;
  },
  { passive: false },
);
// Full screen (iPad Safari): a downward swipe the page doesn't use (dragging the yoke or lever
// down, pulling down on a menu that's already at the top) makes Safari leave full screen.
// While full screen, keep those swipes in the game; real scrolling of a menu still works.
let touchStartY = 0;
document.addEventListener("touchstart", (e) => {
  if (e.touches.length === 1) touchStartY = e.touches[0].clientY;
}, { passive: true });
const isFullscreen = () => !!(document.fullscreenElement || (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement);
function canScroll(target: EventTarget | null, dy: number): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 1) {
      // Finger moving down = scrolling up: only if not already at the top (and vice versa).
      return dy > 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    }
  }
  return false;
}
document.addEventListener("touchmove", (e) => {
  if (e.touches.length > 1) {
    e.preventDefault();
    return;
  }
  if (isFullscreen()) {
    const dy = e.touches[0].clientY - touchStartY;
    if (!canScroll(e.target, dy)) e.preventDefault();
  }
}, { passive: false });
const worldEl = document.getElementById("world") as HTMLElement;

/** Let go of the menus' world while flying (see freeHomeWorld): iPads and phones, Test2 and Test3. */
const FREE_HOME_WORLD = __ENGINE__ === "three" && navigator.maxTouchPoints > 1;

/** A held screen wake lock (navigator.wakeLock). */
type WakeLockLike = { released: boolean; addEventListener(t: "release", f: () => void): void };

/** The ✕ of the "you have landed" cards: closes them and carries on right there (B on a controller). */
const closeX = `<button type="button" class="arrival-close" data-a="stay" aria-label="Close and stay here">✕</button>`;

class Game implements ScreenHost {
  progress: Progress = loadProgress();
  settings: Settings = loadSettings();
  worldKind = "basic";
  /** Why a chosen map didn't load (shown in grown-up settings). */
  worldNote = "";
  audio = new Audio();
  controls = new Controls();
  hud: Hud;
  screens: Screens;
  world: World | null = null;
  flight: FlightSession | null = null;
  lastMission: Mission | null = null;
  sessionStart = performance.now();
  freeSave: FreeSnapshot | null = loadFreeSave();
  /** A saved Free Flight outside the current map's area (kept for when the 3D map is back). */
  private freeSaveHidden: FreeSnapshot | null = null;
  /** Playne of the current flight, and bonuses already paid during it. */
  private flightPlane = "c172";
  private flightBonuses: Reward[] = [];
  private lastFreeSave = 0;
  private orbit = 0;
  private frameErrors = 0;
  private lastFrame = performance.now();
  /** Flying with friends: the group (stays while you go between flights) and its panel. */
  net = new NetSession();
  private groupPanel = new GroupPanel();

  constructor() {
    this.hud = new Hud(app, this.controls);
    this.hud.onGroup = () => this.openGroup();
    this.hud.onSay = () => chat.pick(this.net, () => this.audio.sfx("click"));
    this.net.listen(() => {
      this.hud.setGroup(this.net.status === "ready" ? this.net.friends.size + 1 : 0);
      const label = document.querySelector(".group-btn-label");
      if (label) label.textContent = this.groupLabel();
      this.screens.updateRejoin();
    });
    // The group's leader picked an airport: guests waiting in the menus start there too (the
    // first time only: after that, "Back to flying with friends" on the home screen).
    this.net.onWhere = (ap) => {
      if (this.flight || this.net.isHost || this.groupFlown === this.net.code) return;
      this.groupPanel.close();
      this.startMission({ kind: "sandbox", airport: ap });
    };
    this.screens = new Screens(app, this);
    // Friends taking off and landing while you're in the menus: keep the rejoin buttons current.
    setInterval(() => {
      if (!this.flight && this.net.status === "ready") this.screens.updateRejoin();
    }, 2000);
    this.screens.onParent = () => this.openParent();
    this.audio.onCaption = (l) => this.hud.setCaption(l);
    this.audio.volume = this.settings.volume;
    this.applyControlSettings();
    initCleanView(this.settings.cleanView === true, (on) => {
      this.audio.sfx("click");
      this.settings.cleanView = on;
      saveSettings(this.settings);
    });
    this.controls.on((e) => {
      if (e === "pause" && this.flight) this.togglePause();
      // (The controller's LT: the "Names" button.)
      if (__TEST3__ && (e === "stunts" || e === "flaps" || e === "flaps-up") && this.flight?.stunt && !this.flight.paused && !this.flight.walking) this.openStunts();
      if (e === "names" && this.flight && !this.flight.paused) this.hud.onPlaceNames();
    });
    void this.audio.init();
    setGraphicsRecoveredHandler((msg) => this.hud.toast(msg, "info"));
    this.showMenuPicture(true);
    // Did the device stop the last flight for the memory it held? Then the map holds less from now on, as after a graphics reset.
    const stopped = stoppedFlight();
    if (stopped) noteGlLost(stoppedText(stopped));
    this.stoppedLast = !!stopped;
    this.screens.title(() => void this.begin());
    // (The map gets ready behind the title already: less waiting, or none, after "Tap to fly!".)
    if (__TEST3__) (this.worldReady = this.loadWorld()).catch(() => {});
    window.addEventListener("pagehide", flightOver);
    // (Goes on while only the screen waits, stands still when the page does.)
    setInterval(() => this.ticks++, 100);
    document.addEventListener("visibilitychange", () => {
      this.wasHidden = true;
      if (document.hidden) flightOver();
      if (document.hidden && this.flight && !this.flight.paused) this.togglePause();
      // iPadOS lets go of the screen wake lock when the game is hidden: ask again on return.
      if (!document.hidden) this.keepAwake();
    });
    // Keep the screen on while the game is open (owner, 22 Dec 2026: flying with a controller,
    // the iPad dimmed and slept). Asked again after any tap, in case it was let go.
    window.addEventListener("pointerdown", () => this.keepAwake(), { passive: true });
    pad.onButton((_, down) => down && this.keepAwake());
  }

  private wakeLock: WakeLockLike | null = null;
  private wakeAsking = false;
  /** The screen wake lock (Safari 16.4+; Home Screen apps on recent iPadOS). */
  private keepAwake(): void {
    const wl = (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<WakeLockLike> } }).wakeLock;
    if (!wl || document.hidden || this.wakeAsking || (this.wakeLock && !this.wakeLock.released)) return;
    this.wakeAsking = true;
    wl.request("screen")
      .then((l) => {
        this.wakeLock = l;
        l.addEventListener("release", () => {
          if (this.wakeLock === l) this.wakeLock = null;
        });
      })
      .catch(() => {})
      .finally(() => (this.wakeAsking = false));
  }

  private applyControlSettings(): void {
    this.controls.tiltEnabled = this.settings.tilt;
    this.controls.invertPitch = this.settings.invertPitch;
    this.controls.tiltFlipPitch = this.settings.tiltFlipPitch;
    this.controls.stickLevel = { left: this.settings.leftStick ?? 5, right: this.settings.rightStick ?? 5 };
  }

  async begin(): Promise<void> {
    this.audio.unlock();
    this.keepAwake();
    if (this.settings.tilt) await Controls.requestMotionPermission();
    void requestPersistence();
    this.screens.loading("Getting the airport ready...");
    await (this.worldReady?.catch(() => this.loadWorld()) ?? this.loadWorld());
    this.say(LINES.welcome);
    this.screens.home();
  }
  /** The device stopped the last flight (the home screen says it is saved), until the next one begins. */
  stoppedLast = false;

  /** The map loading since the title screen (Test3). */
  private worldReady: Promise<void> | null = null;
  private pictureEl: HTMLElement | null = null;

  /**
   * Test3: one picture behind every menu, and no map (owner, 28 Dec 2026: "Need a static image OR a pre-recorded video
   * loop for the menu screens. Don't like loading the map each time like it's doing."). It is taken in the game itself by
   * tools/menu-picture.cjs, over the public photo map.
   */
  private showMenuPicture(on: boolean): void {
    if (!__TEST3__) return;
    if (!this.pictureEl) {
      this.pictureEl = document.createElement("div");
      this.pictureEl.className = "menu-picture";
      this.pictureEl.style.backgroundImage = `url(${asset(MENU_PICTURE)})`;
      worldEl.append(this.pictureEl);
      document.documentElement.classList.add("picture-menus");
    }
    this.pictureEl.style.display = on ? "" : "none";
  }

  /** The light cartoon world shown behind the menus when the flying map is a heavy one
   *  (Google, Cesium ion, photos). Both stay loaded; only the one on screen draws. */
  private homeWorld: World | null = null;
  private homeEl: HTMLElement | null = null;
  private flyEl: HTMLElement | null = null;

  /** The world behind the menus. */
  private get menuWorld(): World | null {
    return this.homeWorld ?? this.world;
  }

  /** Show (and draw) the flying world, or the menu world. */
  private showFlyingWorld(flying: boolean): void {
    if (__TEST3__) {
      this.showMenuPicture(!flying);
      if (this.flyEl) this.flyEl.style.display = flying ? "" : "none";
      if (this.world) this.world.engine.rendering = flying;
      return;
    }
    if (!this.world || !this.homeEl || !this.flyEl) return;
    this.flyEl.style.display = flying ? "" : "none";
    this.homeEl.style.display = flying ? "none" : "";
    this.world.engine.rendering = flying;
    if (this.homeWorld) this.homeWorld.engine.rendering = !flying;
    if (!FREE_HOME_WORLD) return;
    if (flying) this.freeHomeWorld();
    else if (!this.homeWorld) void this.makeHomeWorld();
  }

  /** Counts home worlds asked for, so one that finishes too late is thrown away. */
  private homeAsk = 0;
  /** The menus' last picture, shown while their world is made again: at which airport. */
  private homeStillAt = "";

  /**
   * iPads and phones: the menus' world is let go of during a flight. It is a whole second 3D
   * engine, about half of all the graphics memory the game held, and iPad Safari takes the
   * graphics chip away from a page that holds too much (owner, 22 Dec: everything went black
   * climbing out of the F-16).
   */
  private freeHomeWorld(): void {
    this.homeAsk++;
    const home = this.homeWorld;
    if (!home) return;
    const still = (home.engine as { still?: () => string | null }).still?.() ?? null;
    if (this.homeEl) this.homeEl.style.background = still ? `center / cover no-repeat url(${still})` : "";
    this.homeStillAt = still ? this.progress.currentAirport : "";
    this.homeWorld = null;
    home.destroy();
  }

  private async makeHomeWorld(): Promise<void> {
    const el = this.homeEl;
    if (!el) return;
    const ask = ++this.homeAsk;
    // (Flew somewhere else since: the picture is of the wrong airport.)
    if (this.homeStillAt !== this.progress.currentAirport) el.style.background = "";
    let home: World | null = null;
    try {
      home = await createWorld(el, "basic", { quality: this.settings.quality });
    } catch (err) {
      console.warn("Menu map failed; the flying map shows behind the menus", err);
    }
    if (ask !== this.homeAsk || this.homeEl !== el) {
      home?.destroy();
      return;
    }
    if (!home) {
      el.remove();
      this.homeEl = null;
      if (this.flyEl) this.flyEl.style.display = "";
      if (this.world) this.world.engine.rendering = true;
      return;
    }
    this.homeWorld = home;
    home.setClouds(this.cloudsOn());
    home.engine.timeOfDay = this.settings.timeOfDay ?? "midday";
    home.engine.onPreUpdate(() => this.safeFrame());
    home.engine.rendering = true;
  }

  private async loadWorld(): Promise<void> {
    this.worldNote = "";
    this.world?.destroy();
    this.world = null;
    this.homeAsk++;
    this.homeWorld?.destroy();
    this.homeWorld = null;
    // Two layers in the world container: the flying world, and the menus' cartoon world.
    worldEl.replaceChildren(...(this.pictureEl ? [this.pictureEl] : []));
    const layer = () => {
      const d = document.createElement("div");
      d.className = "world-layer";
      worldEl.append(d);
      return d;
    };
    this.flyEl = layer();
    this.homeEl = null;
    let kind = resolveWorld(this.settings);
    if (kind !== "basic" && !navigator.onLine) kind = "basic";
    // Test2 (the three.js engine) doesn't draw Cesium ion's map.
    if (__ENGINE__ === "three" && kind === "ion") {
      kind = "basic";
      this.worldNote = "Test2 doesn't show Cesium ion's map, so the cartoon map is showing.";
    }
    try {
      this.world = await createWorld(this.flyEl, kind, { googleKey: googleKey(this.settings), ionToken: ionToken(this.settings), quality: this.settings.quality });
    } catch (err) {
      console.warn("World failed to load, using the simple globe", err);
      const msg = err instanceof Error ? err.message : String(err);
      // Google says exactly why it refused (blocked website, API not enabled, billing...): ask it.
      const why = kind === "google" ? await googleRefusal(googleKey(this.settings)) : "";
      this.worldNote = `${kind === "google" ? "Google" : "Cesium ion"} didn't load (${msg.slice(0, 160)}), so the offline map is showing.${why ? ` Google says: "${why}"` : kind === "google" ? " Check the key, that the Map Tiles API is enabled, and that the key allows this website." : ""}`;
      this.world?.destroy();
      this.flyEl.replaceChildren();
      this.world = await createWorld(this.flyEl, "basic", { quality: this.settings.quality });
      kind = "basic";
    }
    if (__TEST3__) this.showFlyingWorld(false);
    else if (this.world.kind !== "cartoon" && this.world.kind !== "basic" && this.settings.homeCartoon !== false) {
      this.homeEl = layer();
      this.homeStillAt = "";
      await this.makeHomeWorld();
      if (this.homeWorld) this.showFlyingWorld(false);
    }
    this.worldKind = this.world.kind;
    // Google and Cesium ion cover the whole country; the offline maps only their own area.
    const photo = this.world;
    setPlayableArea(
      kind === "google" || kind === "ion" ? null : (this.world.cartoon?.meta.bounds ?? { south: 33, north: 37.5, west: -85.5, east: -78 }),
      photo.photoAreas ?? [],
      photo.photoCovers ? ALL_AIRPORTS.filter((a) => photo.photoCovers!(a.lat, a.lon)).map((a) => a.code) : [],
    );
    if (!isPlayable(this.progress.currentAirport)) {
      this.progress.currentAirport = "TRI";
      this.saveProgress();
    }
    if (this.freeSave && !isPlayable(this.freeSave.airport) && playableBounds && !(this.freeSave.lat > playableBounds.south && this.freeSave.lat < playableBounds.north && this.freeSave.lon > playableBounds.west && this.freeSave.lon < playableBounds.east)) {
      // A saved Free Flight somewhere this map doesn't cover: keep it for the 3D map, just don't offer it here.
      this.freeSaveHidden = this.freeSave;
      this.freeSave = null;
    } else if (this.freeSaveHidden && !this.freeSave) {
      this.freeSave = this.freeSaveHidden;
      this.freeSaveHidden = null;
    }
    this.world.setClouds(this.cloudsOn());
    this.world.engine.timeOfDay = this.settings.timeOfDay ?? "midday";
    this.world.setMapDetail?.(this.settings.mapDetail ?? 3);
    this.world.engine.onPreUpdate(() => this.safeFrame());
    // Processor time per frame (game + map work, up to handing the picture to the graphics
    // chip). Much less than the frame time means the graphics chip is the bottleneck.
    this.world.engine.onPostRender(() => {
      this.frameMs = performance.now() - this.cpuStart;
      if (this.settings.perfStats && this.cpuStart) this.perfCpu.push([this.frameMs, this.gameMs]);
    });
  }

  // ----- optional performance readout -----
  private perfEl: HTMLElement | null = null;
  private perfAt = 0;
  private perfStart = 0;
  private perfFrames: number[] = [];
  /** Last 10 s of frame times (ms, not capped) for the low frame rate and hitch count. */
  private perfRecent: { t: number; ms: number }[] = [];
  private perfCpu: [number, number][] = [];
  private cpuStart = 0;
  private gameMs = 0;
  /** All of the last frame: game and drawing. */
  private frameMs = 0;
  private freezes = new FreezeLog();
  private ticks = 0;
  private wasHidden = false;
  /** Every stop of the picture while flying, with what held it up: see freezes.ts. */
  private watchFreezes(now: number, gap: number): void {
    const e = this.world?.engine as { freezeCounts?(): Record<string, number> } | undefined;
    const s = Math.floor((now - this.perfStart) / 1000);
    if (e?.freezeCounts) this.freezes.frame({ now, gap, game: this.gameMs, draw: Math.max(0, this.frameMs - this.gameMs), ticks: this.ticks, counts: e.freezeCounts() }, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, this.wasHidden || !(this.flight && this.flight.time > 1));
    this.ticks = 0;
  }

  private updatePerf(now: number, frameMs: number): void {
    if (!this.settings.perfStats || this.speedTesting || !this.world) {
      this.perfEl?.remove();
      this.perfEl = null;
      return;
    }
    this.watchFreezes(now, frameMs);
    this.perfFrames.push(frameMs);
    // (A hidden page or a menu isn't a slow frame.)
    if (!this.wasHidden) this.perfRecent.push({ t: now, ms: frameMs });
    this.wasHidden = false;
    while (this.perfRecent.length && now - this.perfRecent[0].t > 10_000) this.perfRecent.shift();
    if (now - this.perfAt < 1000) return;
    this.perfAt = now;
    if (!this.perfEl) {
      this.perfEl = document.createElement("pre");
      this.perfEl.className = "perf-stats";
      document.body.append(this.perfEl);
      this.perfStart = now;
    }
    const f = this.perfFrames.sort((a, b) => a - b);
    this.perfFrames = [];
    const avg = f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0;
    // Lowest frame rate = the single slowest frame in the last 10 s; hitches = frames slower than 50 ms (a visible
    // stutter). Until 2 Jan 2027 a frame over a second was left out as "a hidden tab", and so was the owner's freeze.
    const recent = this.perfRecent;
    const slowest = recent.reduce((m, r) => Math.max(m, r.ms), 0);
    const hitches = recent.filter((r) => r.ms > 50).length;
    const cpu = this.perfCpu.splice(0);
    const cpuAvg = cpu.length ? cpu.reduce((a, c) => a + c[0], 0) / cpu.length : 0;
    const cpuMax = cpu.reduce((m, c) => Math.max(m, c[0]), 0);
    const gameAvg = cpu.length ? cpu.reduce((a, c) => a + c[1], 0) / cpu.length : 0;
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    const mins = Math.floor((now - this.perfStart) / 60000);
    const secs = Math.floor(((now - this.perfStart) / 1000) % 60);
    const lines = [
      `${avg ? Math.round(1000 / avg) : 0} fps  low ${slowest ? Math.round(1000 / slowest) : 0} fps  hitches ${hitches} (10 s)  ${mins}:${String(secs).padStart(2, "0")}  ${this.world.kind}`,
      `frame ${avg.toFixed(0)} ms  slowest ${Math.round(slowest)}  cpu ${cpuAvg.toFixed(0)} (max ${Math.round(cpuMax)}, game ${gameAvg.toFixed(0)})`,
      ...(this.world.perfStats ? [this.world.perfStats()] : []),
      this.freezes.summary(),
      screenSizes(),
      ...(this.freezes.total > this.freezes.lines.length ? [`${this.freezes.total} freezes, the last ${this.freezes.lines.length}:`] : []),
      ...this.freezes.lines,
      ...(heap ? [`js ${Math.round(heap / 1048576)} MB`] : []),
      // Google mode: the ground under the playne (known or "about") and the last touchdown.
      ...(this.flight?.groundDiag() ? [this.flight.groundDiag()!] : []),
      // Lines that fell back to the device's voice, and why (to track down the rest).
      ...(this.audio.misses.length ? [`device voice ${this.audio.misses.length}x, last: ${this.audio.misses[this.audio.misses.length - 1].why}: "${this.audio.misses[this.audio.misses.length - 1].text.slice(0, 40)}"`] : []),
      // The game controller: reads a second (should be about the frame rate), the slowest
      // handling, where its presses go, and any errors.
      ...(pad.connected ? [this.padLine()] : []),
      // Which version is running (the offline cache can keep an older one for a launch).
      `version ${typeof __BUILD__ === "string" ? __BUILD__.split(" ")[0] : "?"}`,
    ];
    this.perfEl.textContent = lines.join("\n");
  }

  /** The performance numbers' controller line: is it read, where presses go, what it sees. */
  private padLine(): string {
    const NAMES = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "LS", "RS", "Up", "Down", "Left", "Right", "Home"];
    const held = pad.pressed.map((d, i) => (d ? NAMES[i] ?? String(i) : "")).filter(Boolean).join("+") || "none";
    const a = pad.axes.map((v) => v.toFixed(2));
    const c = this.controls;
    const y = c.padYokeOut;
    return [
      `controller ${pad.stats.perSec}/s  slowest ${pad.stats.slowMs.toFixed(1)} ms  to: ${c.padMode}${c.touching ? "  TOUCH ON" : ""}${pad.stats.errors ? `  errors ${pad.stats.errors}: ${pad.stats.lastError}` : ""}`,
      `  page focus ${pad.stats.focused ? "yes" : "NO"} (lost ${pad.stats.lostFocus}x, grabbed back ${pad.stats.grabbedBack}x)  full screen ${document.fullscreenElement || (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement ? "yes" : "no"}  home-screen app ${matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone ? "yes" : "no"}`,
      `  screen kept awake ${this.wakeLock && !this.wakeLock.released ? "yes" : "no"}  last input ${(pad.stats.seenMs / 1000).toFixed(1)} s ago  keys ${pad.stats.keys.join(" ") || "none"}`,
      `  held ${held}  L ${a[0]},${a[1]}  R ${a[2]},${a[3]}  yoke ${y.x.toFixed(2)},${y.y.toFixed(2)}  power ${c.state.throttle.toFixed(2)}`,
    ].join("\n");
  }

  /** One game frame; a bug in game code must never stop the 3D view from rendering. */
  private safeFrame(): void {
    this.cpuStart = performance.now();
    try {
      this.frame();
      this.gameMs = performance.now() - this.cpuStart;
    } catch (err) {
      this.frameErrors++;
      if (this.frameErrors < 5) console.error("frame error", err);
      recordFrameError(err);
    }
  }

  private frame(): void {
    const now = performance.now();
    const rawMs = now - this.lastFrame;
    const dt = Math.min(0.1, rawMs / 1000);
    this.lastFrame = now;
    if (this.flight) {
      this.flight.update(dt);
      this.speedTestFrame?.(dt);
      this.updatePerf(now, rawMs);
      // Keep a Free Flight saved every few seconds, so it survives leaving or closing the app.
      if (!this.speedTesting && now - this.lastFreeSave > 5000) {
        this.lastFreeSave = now;
        this.storeFreeSave(this.flight.snapshot());
        if (!document.hidden) this.leaveNote();
      }
      return;
    }
    if (__TEST3__) return; // (a picture)
    // Menu background: slowly circle the current airport.
    const mw = this.menuWorld;
    if (!mw) return;
    // Still (the default since 20 Dec 2026): one fixed view of the airport, no circling.
    const still = this.settings.menuStill !== false;
    if (!still) this.orbit += dt * 4;
    const bearing = still ? MENU_STILL_BEARING : this.orbit;
    const ap = airportByCode(this.progress.currentAirport);
    const flat = mw.kind === "basic";
    const range = flat ? 9000 : 2600;
    const eyeLL = destination(ap, bearing, range);
    const eyeH = (flat ? 0 : ap.elevFt * 0.3048) + (flat ? 5000 : 900);
    mw.updateScenery(ap, ap.elevFt * 0.3048, 900);
    const eye = Cartesian3.fromDegrees(eyeLL.lon, eyeLL.lat, eyeH);
    mw.engine.camera.setViewHpr(eye, CMath.toRadians(bearing + 180), CMath.toRadians(flat ? -35 : -18), 0);
  }

  // ----- ScreenHost -----

  say(line: Line, interrupt = false): void {
    void this.audio.say(line, { interrupt });
  }

  useMapPad(map: BigMap | null): void {
    this.hud.useMapPad(map);
  }

  leftScreen(): void {
    this.audio.leftScreen();
  }

  sfx(name: "click" | "cash" | "star" | "ding"): void {
    this.audio.sfx(name);
  }

  saveProgress(): void {
    saveProgress(this.progress);
  }

  /** The Clouds setting, and (Test2) the Cloud look, read by the 3D clouds every frame. */
  private cloudsOn(): boolean {
    cloudPrefs.style = this.settings.cloudStyle ?? "light";
    return this.settings.clouds !== false;
  }

  saveSettings(reloadWorld: boolean): void {
    saveSettings(this.settings);
    this.audio.setVolume(this.settings.volume);
    if (__ENGINE__ === "three") applyPageSize(this.settings.uiSize);
    this.applyControlSettings();
    this.world?.setClouds(this.cloudsOn());
    this.homeWorld?.setClouds(this.cloudsOn());
    for (const w of [this.world, this.homeWorld]) if (w && "timeOfDay" in w.engine) w.engine.timeOfDay = this.settings.timeOfDay ?? "midday";
    this.world?.setMapDetail?.(this.settings.mapDetail ?? 3);
    if (this.settings.tilt) void Controls.requestMotionPermission();
    if (reloadWorld) {
      this.screens.loading("Changing the world map...");
      void this.loadWorld().then(() => this.screens.home());
    }
  }

  openGroup(): void {
    const flight = this.mission === "sandbox" ? this.flight : null;
    this.groupPanel.show({
      net: this.net,
      look: loadLook(),
      me: flight ? () => flight.position : undefined,
      flyTo: flight ? (id) => {
        if (!flight.joinFriend(id)) this.hud.toast?.("Can't join up right now.");
      } : undefined,
      watch: flight ? (id) => {
        if (!flight.watchFriend(id)) this.hud.toast?.("Stop your playne (or get out) to watch a friend.", "info");
      } : undefined,
      say: () => chat.pick(this.net, () => this.audio.sfx("click")),
      sfx: () => this.audio.sfx("click"),
    });
  }

  /** The group this player has already flown with (guests aren't pulled into flights again). */
  private groupFlown: string | null = null;
  private joiningFriend = false;

  /** In a group, in the menus: where they could rejoin (the group's airport, friends flying). */
  rejoin(): RejoinInfo | null {
    const net = this.net;
    if (net.status !== "ready" || this.flight) return null;
    const ap = net.groupAirport;
    const friends: RejoinInfo["friends"] = [];
    for (const f of net.friends.values()) {
      const st = net.stateOf(f);
      if (st && !st.rd) friends.push({ id: f.id, name: f.name, flying: !st.og });
    }
    if (!ap && !friends.length) return null;
    return { airport: ap ? { code: ap, name: airportByCode(ap).spoken } : null, friends };
  }

  /** Back to flying with the group: from its airport, or next to a friend (in the air beside them). */
  resumeWithFriends(how: { airport: string } | { friend: string }): void {
    if ("airport" in how) {
      this.startMission({ kind: "sandbox", airport: how.airport });
      return;
    }
    const f = this.net.friends.get(how.friend);
    const st = f && this.net.stateOf(f);
    if (!st) return;
    // Start at the airport nearest them, then join up (beside them in the air, or on their runway).
    const near = AIRPORTS.reduce((b, a) => (distance(a, st) < distance(b, st) ? a : b), AIRPORTS[0]);
    this.joiningFriend = true; // (not a new pick of the group's airport)
    try {
      this.startMission({ kind: "sandbox", airport: near.code });
    } finally {
      this.joiningFriend = false;
    }
    const flight = this.flight;
    const t0 = performance.now();
    const tryJoin = () => {
      if (this.flight !== flight || !flight || performance.now() - t0 > 60_000) return;
      if (flight.freeReady && this.screens.root.hidden && !flight.paused) {
        if (!flight.joinFriend(how.friend)) this.hud.toast(`Couldn't find ${f!.name}: you're at ${near.spoken}.`, "info");
        return;
      }
      setTimeout(tryJoin, 250);
    };
    setTimeout(tryJoin, 250);
  }

  groupLabel(): string {
    return this.net.status === "ready" ? `Friends: ${this.net.code} (${this.net.friends.size + 1})` : "Fly with friends";
  }

  private get mission(): string | null {
    return this.flight ? this.flight.mission.kind : null;
  }

  startMission(m: Mission): void {
    if (!this.world) return;
    if (!this.speedTesting && this.breakDue()) return;
    const st = this.speedTesting ? speedTestSettings() : this.settings;
    if (!this.speedTesting) this.lastMission = m;
    if (m.kind === "sandbox" && !this.speedTesting && this.net.status === "ready") this.groupFlown = this.net.code;
    this.screens.loading(m.kind === "charter" ? `Flying to ${airportByCode(m.to).spoken}...` : m.kind === "sandbox" ? "Getting ready for free flight..." : "Heading to the runway...");
    const planeId = this.speedTesting ? SPEED_TEST_PLANE : m.kind === "lesson" ? "c172" : m.kind === "sandbox" ? (m.resume ? m.resume.aircraft : this.progress.selectedPlane) : m.kind === "charter" ? charterPlaneAt(this.progress, airportByCode(m.from)).id : this.progress.selectedPlane;
    const ac = aircraftById(planeId);
    // Free Flight from an airport: that's where you are now (the home screen, the menus'
    // map and "Near you" follow it). Not for the speed test, which always starts at LGA.
    if (m.kind === "sandbox" && !m.resume && !this.speedTesting && isPlayable(m.airport) && this.progress.currentAirport !== m.airport) {
      this.progress.currentAirport = m.airport;
      this.saveProgress();
    }
    const flight = new FlightSession(
      { world: this.world, audio: this.audio, controls: this.controls, hud: this.hud, aircraft: ac, smokeColor: st.smokeColor, assistLevel: st.assistLevel, crashes: st.crashes, autoSpeed: st.freeAutoSpeed, solo: m.kind === "charter" && st.soloCharters !== false && landedBefore(this.progress, m.to), firstLanding: (code) => !this.progress.freeLandedAt.includes(code), freeHelp: st.freeLandingHelp === true, realControls: st.realControls === true, realStalls: st.realStalls === true, realism: st.realism === true, heavy: st.heavy === true && m.kind !== "lesson", rotorAir: st.rotorAir === true, autoGear: st.autoGear === true, airTemp: m.kind === "sandbox" ? st.airTemp : "normal", wind: st.wind ?? "off", freeTips: st.freeTips === true, walkStart: m.kind === "sandbox" && !m.resume && !this.joiningFriend && st.walkStart === true, highStart: m.kind === "sandbox" && !m.resume && !this.joiningFriend && !this.speedTesting && st.highStart === true, net: m.kind === "sandbox" && !this.speedTesting ? this.net : null, spawnSlot: m.kind === "sandbox" && !this.speedTesting && this.net.status === "ready" ? this.net.slot : 0, announceWhere: !this.joiningFriend },
      m,
    );
    this.flight = flight;
    this.showFlyingWorld(true);
    flight.onDone = (r) => this.finishFlight(r);
    flight.onLanded = (l) => this.freeLanding(l);
    flight.onTakeoff = (code) => this.takeoff(code);
    flight.onArrived = (a) => this.showArrival(a);
    flight.onFieldStop = (a, earned) => this.showFieldStop(a, earned);
    flight.onCrashed = (a, why) => this.showCrashChoice(a, why);
    flight.onStunt = (d) => this.stuntDone(d);
    flight.onShowOver = (r) => this.showOver(r);
    flight.onHelp = () => void this.showHelp();
    // Town and city names (Google mode): the "Names" button, remembered between flights.
    const names = this.world?.placeNames ?? null;
    names?.setVisible(st.placeNames === true);
    this.hud.setPlaceNames(names !== null, st.placeNames === true);
    this.hud.onPlaceNames = () => {
      if (!names) return;
      this.audio.sfx("click");
      this.settings.placeNames = !names.visible;
      names.setVisible(this.settings.placeNames);
      this.hud.setPlaceNames(true, this.settings.placeNames);
      saveSettings(this.settings);
    };
    this.flightPlane = ac.id;
    this.flightBonuses = [];
    this.wasHidden = true; // (the time since the last flight isn't a freeze)
    this.freezes.restart();
    flight
      .start()
      .then(() => flight.settleGround())
      .then(() => {
        if (this.flight !== flight) return;
        this.screens.hide();
        // First flight ever: show what everything on the screen does.
        if (!this.speedTesting && !this.progress.tourDone && !(m.kind === "sandbox" && m.resume)) {
          void this.showTour();
          return;
        }
        // First flight in the Chinook: how a helicopter flies.
        if (isHelicopter(ac) && !(ac.tiltrotor ? this.progress.tiltTourDone : this.progress.heliTourDone) && !(m.kind === "sandbox" && m.resume)) {
          void this.showTour();
          return;
        }
        if (ac.biplane && !this.progress.stuntTourDone && !this.speedTesting && !(m.kind === "sandbox" && m.resume)) {
          void this.showTour();
          return;
        }
        // A resumed Free Flight starts paused, so the pilot can get ready.
        if (m.kind === "sandbox" && m.resume) this.togglePause();
      })
      .catch((err) => {
        console.error(err);
        this.endFlight();
        this.screens.home();
      });
  }

  // ----- speed test (grown-up settings, Google mode) -----
  private speedTesting = false;
  private speedTestFrame: ((dt: number) => void) | null = null;

  runSpeedTest(): void {
    const world = this.world;
    if (!world || world.kind !== "google" || this.speedTesting) return;
    this.speedTesting = true;
    world.engine.timeOfDay = speedTestSettings().timeOfDay;
    const status = document.createElement("div");
    status.className = "speed-test-status";
    app.append(status);
    let flight: FlightSession | null = null;
    const finish = () => {
      status.remove();
      this.speedTestFrame = null;
      world.setClouds(this.cloudsOn()); // (also puts the owner's Cloud look back)
      world.engine.timeOfDay = this.settings.timeOfDay ?? "midday";
      // Left in the middle: stay where the player went. Otherwise the test's flight ends here
      // (still marked as testing, so it isn't saved).
      const over = this.flight !== null && this.flight === flight;
      if (over) this.endFlight();
      this.speedTesting = false;
      if (over || !flight) this.screens.home();
    };
    const failed = (e: unknown) => {
      console.error("speed test failed", e);
      finish();
    };
    const progress = (msg: string) => {
      status.textContent = `⏱ ${msg}`;
    };
    const host: SpeedTestHost = {
        world,
        mapDetail: this.settings.mapDetail ?? 3,
        quality: qualityLevel(this.settings.quality),
        startFlight: async (airport) => {
          this.startMission({ kind: "sandbox", airport });
          flight = this.flight;
          // Ready once it's lined up on the runway (any pop-up out of the way).
          const t0 = performance.now();
          while (performance.now() - t0 < 120_000) {
            if (this.flight !== flight || !flight) return false;
            if (this.pauseEl) this.hidePause();
            if (flight.freeReady && !flight.paused && this.screens.root.hidden) {
              this.hud.toast("Speed test", "big");
              return true;
            }
            await new Promise((r) => setTimeout(r, 250));
          }
          return false;
        },
        setPose: (p) => this.flight?.setPose(p),
        onFrame: (fn) => {
          this.speedTestFrame = fn;
        },
        stillFlying: () => this.flight !== null && this.flight === flight,
    };
    if (__ENGINE__ === "three") {
      void runPartsTest(host, progress).then((out) => {
        finish();
        if (out) this.showPartsResults(out.results, out.info);
      }, failed);
    } else {
      void runSpeedTest(host, progress).then((out) => {
        finish();
        if (out) this.showSpeedTestResults(out.results, out.info);
      }, failed);
    }
  }

  /** The Test2 and Test3 card: what each part of a frame costs (speedParts.ts). */
  private showPartsResults(results: PartResult[], info: string): void {
    const copy = __TEST3__ ? "Test3" : __TEST2__ ? "Test2" : __TEST__ ? "Test" : "Playnes";
    const build = typeof __BUILD__ === "string" ? __BUILD__.split(" ")[0] : "?";
    const rows = results.map((r) => {
      const saved = r.reference ? "" : `${r.saved < 0 ? "\u2212" : "+"}${Math.abs(r.saved).toFixed(1)}`;
      const head = r.group ? `<tr class="group"><th colspan="6">${r.group}</th></tr>` : "";
      return `${head}<tr${r.reference ? ' class="ref"' : ""}><td>${r.name}</td><td>${r.ms ? (1000 / r.ms).toFixed(0) : "-"}</td><td>${r.ms.toFixed(1)}</td><td>${saved}</td><td>${r.cpuMs.toFixed(0)}</td><td>${r.mpx.toFixed(1)}</td></tr>`;
    }).join("");
    const el = document.createElement("div");
    el.className = "pause-overlay speed-results speed-parts";
    el.innerHTML = `<div class="pause-card"><h1>${copy} speed test</h1><table class="speed-table"><thead><tr><th>Over New York, Sharper</th><th>fps</th><th>ms</th><th>saves ms</th><th>cpu ms</th><th>Mpixels</th></tr></thead><tbody>${rows}</tbody></table><p class="pause-note speed-info">${copy} version ${build} · ${info}</p><div class="pause-actions"><button type="button" class="btn primary" data-a="ok">Done</button></div></div>`;
    el.querySelector("[data-a=ok]")!.addEventListener("click", () => el.remove());
    app.append(el);
  }

  private showSpeedTestResults(results: PhaseResult[], info: string): void {
    const el = document.createElement("div");
    el.className = "pause-overlay speed-results";
    const rows = results.map((r) => `<tr><td>${r.name}</td><td>${r.fps.toFixed(0)}</td><td>${r.low.toFixed(0)}</td><td>${r.hitches}</td><td>${r.frameMs.toFixed(0)}</td><td>${r.cpuMs.toFixed(0)}</td><td>${r.tiles}</td><td>${r.tileMB}</td></tr>`).join("");
    el.innerHTML = `<div class="pause-card"><h1>Speed test results</h1><table class="speed-table"><thead><tr><th>Setting</th><th>fps</th><th>low</th><th>hitches</th><th>frame ms</th><th>cpu ms</th><th>tiles</th><th>MB</th></tr></thead><tbody>${rows}</tbody></table><p class="pause-note speed-info">${info}<br>version ${typeof __BUILD__ === "string" ? __BUILD__.split(" ")[0] : "?"}</p><div class="pause-actions"><button type="button" class="btn primary" data-a="ok">Done</button></div></div>`;
    el.querySelector("[data-a=ok]")!.addEventListener("click", () => el.remove());
    app.append(el);
  }

  completeLesson1(): void {
    const reward = this.markLesson("l1");
    this.screens.debrief({ mission: { kind: "lesson", lesson: "l2", airport: this.progress.currentAirport }, completed: true, stars: 0, landing: null, sinkFpm: null, centerline: false, zone: false, distanceNm: 0, hoopsPassed: 0, hoopsTotal: 0 }, reward, false, this.nextLesson("l1"), () => this.screens.lessonMeet(), () => this.screens.home());
  }

  /** After a lesson: straight on to the next one not flown yet. */
  private nextLesson(id: string): { label: string; go: () => void } {
    const i = LESSONS.findIndex((l) => l.id === id);
    const l = LESSONS.slice(i + 1).find((x) => !this.progress.lessonsDone.includes(x.id));
    return l ? { label: "Next lesson", go: () => this.screens.startLesson(l.id) } : { label: "Flight School", go: () => this.screens.school() };
  }

  // ----- flights -----

  private markLesson(id: string): Reward[] {
    const p = this.progress;
    const first = !p.lessonsDone.includes(id);
    if (first) p.lessonsDone.push(id);
    const wings = first ? (id === "l5" ? 50 : 25) : 5;
    p.wings += wings;
    const title = LESSONS.find((l) => l.id === id)?.title ?? "Lesson";
    this.saveProgress();
    return [{ label: `${first ? "" : "Practice: "}${title}`, wings }];
  }

  private finishFlight(r: FlightResult): void {
    const p = this.progress;
    let rewards: Reward[] = [];
    let newStamp = false;
    if (r.mission.kind === "charter" && r.completed) {
      newStamp = !p.airportsVisited.includes(r.mission.to);
      rewards = charterRewards({
        from: r.mission.from,
        to: r.mission.to,
        distanceNm: r.distanceNm,
        seats: aircraftById(this.flightPlane).seats,
        stars: r.stars,
        butter: r.landing === "butter",
        newLanding: newStamp,
      });
      if (newStamp) p.airportsVisited.push(r.mission.to);
      const key = charterKey(r.mission.from, r.mission.to);
      if (!p.chartersDone.includes(key)) p.chartersDone.push(key);
      // Next charter to this airport: solo (no rings, tips or co-pilot help).
      recordLanding(p, r.mission.to, false);
      p.currentAirport = r.mission.to;
      p.flights++;
      if (r.landing === "butter") p.butterLandings++;
      p.wings += total(rewards);
      this.saveProgress();
    } else if (r.mission.kind === "lesson") {
      rewards = this.markLesson(r.mission.lesson);
      const rings = ringRewards(r.hoopsPassed, r.hoopsTotal);
      if (rings.length) {
        rewards.push(...rings);
        p.wings += total(rings);
        this.saveProgress();
      }
      if (r.landing) {
        // Good landings pay in lessons too (same as charters).
        const extra = landingRewards(r.stars, r.landing === "butter");
        rewards.push(...extra);
        p.wings += extra.reduce((a, b) => a + b.wings, 0);
        if (r.landing === "butter") p.butterLandings++;
        this.saveProgress();
      }
    }
    // Takeoff bonuses were paid at liftoff; list them too.
    rewards.push(...this.flightBonuses);
    this.endFlight();
    const graduatedNow = !p.graduated && LESSONS.every((l) => l.extra || p.lessonsDone.includes(l.id));
    if (graduatedNow) {
      p.graduated = true;
      if (!p.planes.includes("phenom100")) p.planes.push("phenom100");
      p.selectedPlane = "phenom100";
      this.saveProgress();
    }
    if (graduatedNow) {
      const graduate = () => this.screens.graduation(() => this.screens.hangar());
      this.screens.debrief(r, rewards, newStamp, { label: "Continue", go: graduate }, null, graduate);
    } else {
      // "Fly again" is the same flight again; the big button goes on to the next one.
      const next = r.mission.kind === "lesson" ? this.nextLesson(r.mission.lesson) : { label: "Next flight", go: () => this.screens.charters() };
      this.screens.debrief(r, rewards, newStamp, next, () => this.startMission(r.mission), () => this.screens.home());
    }
    this.say(LINES.wingsEarned);
    if (newStamp) this.say(LINES.newStamp);
  }

  /** Free Flight: landing at an airport stamps the passport and pays a little. */
  private freeLanding(l: FreeLanding): void {
    const p = this.progress;
    const first = !p.airportsVisited.includes(l.airport.code);
    recordLanding(p, l.airport.code, true);
    const rewards = freeLandingRewards({
      from: l.from?.code ?? null,
      to: l.airport.code,
      distanceNm: l.distanceNm,
      stars: l.stars,
      butter: l.landing === "butter",
      newLanding: first,
    });
    if (first) {
      p.airportsVisited.push(l.airport.code);
      setTimeout(() => this.say(LINES.newStamp), 2500);
    }
    const wings = total(rewards);
    p.wings += wings;
    p.currentAirport = l.airport.code;
    if (l.landing === "butter") p.butterLandings++;
    this.saveProgress();
    const trip = l.from && l.from.code !== l.airport.code ? ` · ${Math.round(l.distanceNm)} nm trip` : "";
    setTimeout(() => this.hud.toast(`+${wings} Wings${trip}${first ? " · new stamp!" : ""}`, "good"), 2800);
  }

  /** First takeoff from an airport (any mode): one-time bonus. */
  private takeoff(code: string): number {
    const bonus = takeoffBonus(this.progress, code);
    if (bonus > 0) {
      this.flightBonuses.push({ label: `First takeoff from ${code}`, wings: bonus });
      this.saveProgress();
    }
    return bonus;
  }

  storeFreeSave(snap: FreeSnapshot | null): void {
    if (!snap) return;
    this.freeSave = snap;
    this.freeSaveHidden = null;
    try {
      localStorage.setItem(FREE_SAVE_KEY, JSON.stringify(snap));
    } catch {
      /* storage unavailable */
    }
  }

  clearFreeSave(): void {
    this.freeSave = null;
    try {
      localStorage.removeItem(FREE_SAVE_KEY);
    } catch {
      /* storage unavailable */
    }
  }

  private flownSince = 0;
  /** Phones and iPads: "a flight is on", with what the map holds (stopped.ts). */
  private leaveNote(): void {
    if (navigator.maxTouchPoints <= 1) return;
    this.flownSince ||= Date.now();
    this.stoppedLast = false;
    const held = (this.world?.engine as { glLostDetail?: () => string } | undefined)?.glLostDetail?.() ?? "";
    noteFlying({ from: this.flownSince, t: Date.now(), d: `${this.progress.selectedPlane}, ${held || this.world?.kind}` });
  }

  private endFlight(): void {
    this.flownSince = 0;
    flightOver();
    this.perfEl?.remove();
    this.perfEl = null;
    if (this.flight && !this.speedTesting) this.storeFreeSave(this.flight.snapshot());
    if (this.flight?.mission.kind === "sandbox" && !this.speedTesting) this.noteWhereYouAre(this.flight.position);
    if (this.flight?.mission.kind === "sandbox") this.net.leftFlight();
    this.flight?.destroy();
    this.flight = null;
    this.world?.placeNames?.setVisible(false);
    this.showFlyingWorld(false);
    this.hidePause();
  }

  /** Leaving Free Flight: the airport nearest the playne becomes where you are, so the home
   *  screen, the menus' map and "Near you" show where you last flew (owner, 20 Dec 2026: it
   *  kept saying Boulder after flights elsewhere). */
  private noteWhereYouAre(pos: { lat: number; lon: number } | null): void {
    if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lon)) return;
    const near = nearestAirport(pos, AIRPORTS);
    if (!near || near.code === this.progress.currentAirport) return;
    this.progress.currentAirport = near.code;
    this.saveProgress();
  }

  private breakDue(): boolean {
    const mins = this.settings.sessionMinutes;
    if (!mins) return false;
    if ((performance.now() - this.sessionStart) / 60000 < mins) return false;
    this.screens.breakTime(() => {
      this.sessionStart = performance.now();
      this.screens.home();
    });
    return true;
  }

  // ----- pause -----

  private pauseEl: HTMLElement | null = null;

  private togglePause(): void {
    if (!this.flight || this.touring) return;
    if (this.pauseEl?.classList.contains("arrival")) return;
    if (this.flight.paused) return this.hidePause();
    this.flight.setPaused(true);
    this.audio.stopVoice();
    const el = document.createElement("div");
    el.className = "pause-overlay";
    const free = this.flight.mission.kind === "sandbox";
    el.innerHTML = `<div class="pause-card"><h1>Paused</h1>${free ? '<p class="pause-note">Your free flight is saved. You can come back to it from the Free Flight menu.</p>' : ""}<div class="pause-actions"><button type="button" class="btn secondary" data-a="home">${free ? "Save &amp; go home" : "Go home"}</button><button type="button" class="btn primary" data-a="go">Keep flying</button></div></div>`;
    el.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest("button")?.dataset.a;
      if (a === "go") this.hidePause();
      if (a === "home") {
        this.endFlight();
        this.screens.home();
      }
    });
    app.append(el);
    this.pauseEl = el;
  }

  /** The stunt biplane's list: figures, smoke and the airshow. The flight waits behind it. */
  private openStunts(): void {
    const flight = this.flight, st = flight?.stunt;
    if (!flight || !st || this.pauseEl || this.touring) return;
    flight.setPaused(true);
    const close = () => {
      this.audio.sfx("click");
      this.hidePause();
    };
    const el = stuntPanel({
      color: st.color, showing: !!st.clock, best: this.progress.stunts ?? {}, showBest: this.progress.showBest ?? 0,
      onColor: (i) => {
        this.audio.sfx("click");
        flight.stuntAsk({ color: i });
        this.settings.smokeColor = i;
        saveSettings(this.settings);
      },
      onFigure: (id) => {
        close();
        flight.stuntAsk({ figure: id });
      },
      onShow: () => {
        close();
        flight.stuntAsk(st.clock ? "stop" : "show");
      },
      onClose: close,
    });
    app.append(el);
    this.pauseEl = el;
  }

  /** A stunt flown: keep the best stars; Wings the first time. */
  private stuntDone(d: StuntDone): number {
    const p = this.progress, had = p.stunts?.[d.id] ?? 0, wings = had ? 0 : FIRST_STUNT;
    if (d.stars <= had) return 0;
    p.stunts = { ...p.stunts, [d.id]: d.stars };
    if (wings) {
      p.wings += wings;
      this.flightBonuses.push({ label: `First ${figure(d.id).name.toLowerCase()}`, wings });
    }
    this.saveProgress();
    return wings;
  }

  private showOver(r: ShowResult): void {
    const flight = this.flight, p = this.progress;
    if (!flight) return;
    const best = r.score > (p.showBest ?? 0), won = r.medal && !(p.medals ?? []).includes(r.medal) ? MEDAL_WINGS[r.medal] : 0;
    if (best) p.showBest = r.score;
    if (r.medal && won) {
      p.medals = [...(p.medals ?? []), r.medal];
      p.wings += won;
      this.flightBonuses.push({ label: `Airshow: ${r.medal} medal`, wings: won });
    }
    if (best || won) this.saveProgress();
    if (r.landed || this.pauseEl) {
      this.hud.toast(`Airshow over: ${r.score} points${r.medal ? `, ${r.medal}` : ""}${won ? `. +${won} Wings` : ""}`, "big");
      return;
    }
    flight.setPaused(true);
    this.pauseEl = showCard(r, best, won, {
      go: () => this.hidePause(),
      again: () => {
        this.hidePause();
        flight.stuntAsk("show");
      },
    });
    app.append(this.pauseEl);
  }

  /** The "?" button: with a game controller connected, the screen tour or the controller guide. */
  private async showHelp(): Promise<void> {
    const flight = this.flight;
    if (!pad.connected) return this.showTour();
    if (!flight || this.touring || this.pauseEl) return;
    this.touring = true;
    flight.setPaused(true);
    this.audio.stopVoice();
    const pick = await helpChoice(app);
    if (pick === "pad") await openPadGuide(app, this.controls, this.flight?.walking ? "walk" : "fly");
    this.touring = false;
    if (pick === "tour") return this.showTour();
    if (this.flight === flight && !this.pauseEl) flight.setPaused(false);
  }

  /** Interface tour (paused while it runs). */
  private touring = false;
  private async showTour(): Promise<void> {
    const flight = this.flight;
    if (!flight || this.touring || this.pauseEl) return;
    this.touring = true;
    flight.setPaused(true);
    this.audio.stopVoice();
    const heli = isHelicopter(aircraftById(this.flightPlane));
    // The first time ever, the general tour comes first; the Chinook's own tour after it.
    const steps = aircraftById(this.flightPlane).biplane ? STUNT_TOUR : aircraftById(this.flightPlane).tiltrotor ? TILT_TOUR : heli && this.progress.tourDone ? HELI_TOUR : heli ? [...TOUR.filter((st) => st.target !== ".yoke" && st.target !== ".lever" && st.line !== LINES.tourDone && st.line !== LINES.tourKeys), ...HELI_TOUR.slice(1)] : TOUR;
    // Seen once is enough: even if the flight is left mid-tour it won't pop up again
    // (the ? button brings it back any time; ✕ closes it).
    this.progress.tourDone = true;
    if (aircraftById(this.flightPlane).biplane) this.progress.stuntTourDone = true;
    else if (aircraftById(this.flightPlane).tiltrotor) this.progress.tiltTourDone = true;
    else if (heli) this.progress.heliTourDone = true;
    this.saveProgress();
    await this.hud.runTour(steps, (line) => void this.audio.say(line, { interrupt: true }));
    this.audio.stopVoice();
    this.touring = false;
    if (this.flight === flight && !this.pauseEl) flight.setPaused(false);
  }

  /** Free Flight: stopped safely on the runway. Welcome, and what next? */
  private showArrival(a: Airport): void {
    const flight = this.flight;
    if (!flight) return;
    this.pauseEl?.remove();
    const el = document.createElement("div");
    el.className = "pause-overlay arrival";
    el.innerHTML = `<div class="pause-card">${closeX}<div class="arrival-icon">${a.icon}</div><h1>Welcome to ${a.spoken}!</h1><p class="pause-note">You landed safely at ${a.name}. What would you like to do next?</p><div class="pause-actions arrival-actions"><button type="button" class="btn secondary" data-a="home">Go home</button><button type="button" class="btn secondary" data-a="pick">Pick another airport</button><button type="button" class="btn secondary" data-a="walk">Get out and walk</button><button type="button" class="btn secondary" data-a="stay">Stay right here</button><button type="button" class="btn primary" data-a="again">Fly again from here</button></div></div>`;
    el.addEventListener("click", (e) => {
      const act = (e.target as HTMLElement).closest("button")?.dataset.a;
      if (!act) return;
      this.audio.sfx("click");
      el.remove();
      this.pauseEl = null;
      if (act === "again") {
        flight.flyAgainFromHere();
        return;
      }
      if (act === "stay") {
        // Carry on from the very spot: taxi, turn round, take off (owner, 23 Dec 2026).
        flight.setPaused(false);
        return;
      }
      if (act === "walk") {
        flight.setPaused(false);
        void flight.getOut();
        return;
      }
      // The trip is over: no "keep flying" save for it.
      this.endFlight();
      this.clearFreeSave();
      if (act === "pick") this.screens.freeFlight();
      else this.screens.home();
    });
    app.append(el);
    this.pauseEl = el;
  }

  /** Free Flight: crashed. Start again right here (in the air above the crash), or at the nearest airport. */
  private showCrashChoice(nearest: Airport, why: string): void {
    const flight = this.flight;
    if (!flight) return;
    this.pauseEl?.remove();
    const el = document.createElement("div");
    el.className = "pause-overlay arrival crash-choice";
    el.innerHTML = `<div class="pause-card"><div class="arrival-icon">💥</div><h1>Oops, a crash!</h1><p class="pause-note">${why ? `${why}<br>` : ""}Everyone is fine. Want to try again?</p><div class="pause-actions arrival-actions"><button type="button" class="btn secondary" data-a="home">Go home</button><button type="button" class="btn secondary" data-a="nearest">Fly from ${nearest.spoken}</button><button type="button" class="btn primary" data-a="here">Start again here</button></div></div>`;
    el.addEventListener("click", (e) => {
      const act = (e.target as HTMLElement).closest("button")?.dataset.a;
      if (!act) return;
      this.audio.sfx("click");
      el.remove();
      this.pauseEl = null;
      if (act === "here") flight.startAgainHere();
      else if (act === "nearest") flight.flyFromNearest();
      else {
        this.endFlight();
        this.clearFreeSave();
        this.screens.home();
      }
    });
    app.append(el);
    this.pauseEl = el;
  }

  /** Free Flight: stopped safely after an emergency landing in a field. Small reward; what next? */
  private showFieldStop(nearest: Airport, earned: boolean): void {
    const flight = this.flight;
    if (!flight) return;
    this.pauseEl?.remove();
    const wings = earned ? REWARDS.emergencyLanding : 0;
    if (wings) {
      this.progress.wings += wings;
      this.saveProgress();
      this.audio.sfx("cash");
    }
    const el = document.createElement("div");
    el.className = "pause-overlay arrival";
    const heli = isHelicopter(aircraftById(this.flightPlane));
    const note = heli ? `You landed the ${aircraftById(this.flightPlane).spoken} out in the open. Helicopters can land almost anywhere!` : "You landed safely in a field, just like a real pilot in an emergency. Great flying!";
    el.innerHTML = `<div class="pause-card">${closeX}<div class="arrival-icon">${heli ? "🚁" : "🌾"}</div><h1>Safe landing!</h1><p class="pause-note">${note}</p>${wings ? `<p class="arrival-reward"><span class="wing-icon">${ICONS.wing}</span> +${wings} Wings</p>` : ""}<div class="pause-actions arrival-actions"><button type="button" class="btn secondary" data-a="home">Go home</button><button type="button" class="btn secondary" data-a="field">Take off from here</button><button type="button" class="btn secondary" data-a="walk">Get out and walk</button><button type="button" class="btn primary" data-a="nearest">Fly from ${nearest.spoken}</button></div></div>`;
    el.addEventListener("click", (e) => {
      const act = (e.target as HTMLElement).closest("button")?.dataset.a;
      if (!act) return;
      this.audio.sfx("click");
      el.remove();
      this.pauseEl = null;
      if (act === "nearest") flight.flyFromNearest();
      else if (act === "field" || act === "stay") flight.continueFromField();
      else if (act === "walk") {
        flight.setPaused(false);
        void flight.getOut();
      }
      else {
        this.endFlight();
        this.clearFreeSave();
        this.screens.home();
      }
    });
    app.append(el);
    this.pauseEl = el;
  }

  private hidePause(): void {
    this.pauseEl?.remove();
    this.pauseEl = null;
    this.flight?.setPaused(false);
  }

  // ----- parent corner -----

  private openParent(): void {
    this.screens.parentGate(
      () => this.screens.parentCorner(() => this.screens.home()),
      () => this.screens.home(),
    );
  }
}

/** Google's own error message for a refused Map Tiles request ("" if none). */
async function googleRefusal(key: string): Promise<string> {
  if (!key) return "No key is set.";
  try {
    const r = await fetch(`https://tile.googleapis.com/v1/3dtiles/root.json?key=${encodeURIComponent(key)}`);
    if (r.ok) return "";
    const body = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
    return (body?.error?.message ?? `HTTP ${r.status}`).slice(0, 300);
  } catch {
    return "";
  }
}

const FREE_SAVE_KEY = "playnes.freeSave.v1";
/** The still menu view: looking at the airport from this compass bearing (degrees). */
const MENU_STILL_BEARING = 215;

function loadFreeSave(): FreeSnapshot | null {
  try {
    const raw = localStorage.getItem(FREE_SAVE_KEY);
    const snap = raw ? (JSON.parse(raw) as FreeSnapshot) : null;
    return snap && snap.v === 1 && Number.isFinite(snap.lat) ? snap : null;
  } catch {
    return null;
  }
}

function recordFrameError(err: unknown): void {
  try {
    const msg = err instanceof Error ? `${err.name}: ${err.message} @ ${(err.stack ?? "").split("\n")[1]?.trim() ?? ""}` : String(err);
    localStorage.setItem("playnes.lastFrameError", msg.slice(0, 400));
  } catch {
    /* storage unavailable */
  }
}

if (__ENGINE__ === "three") applyPageSize(loadSettings().uiSize);
fillStandaloneScreen();
const game = new Game();
(window as unknown as { playnes: Game }).playnes = game;
const page = window as unknown as { playnesStarted?: () => void; playnesTryAgain?: () => void };
page.playnesStarted?.();
// A part of the game that isn't there any more (a new version came out while this page was open): start the new one.
window.addEventListener("vite:preloadError", () => {
  if (!game.flight && navigator.onLine) page.playnesTryAgain?.();
});

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  const keepFiles = () => {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => reg.update())
      .catch(() => {});
    // When a new version's service worker takes over, reload once to run the new code
    // (only from the title screen, never mid-flight).
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloaded || game.flight) return;
      reloaded = true;
      location.reload();
    });
  };
  // (Test2 and Test3 start this file after the page's own "load": waiting for it then, nothing was ever kept.)
  if (document.readyState === "complete") keepFiles();
  else window.addEventListener("load", keepFiles);
}
