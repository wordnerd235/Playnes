// The stunt biplane's list (the "Stunts" button, F, or the controller's D-pad up / down): every figure with how to fly it and
// "Show me", the colour of the smoke, and the airshow. And the card at the end of an airshow.
import { FIGURES, figure, type FigureId } from "../sim/figures.ts";
import { SMOKES } from "../game/smoke.ts";
import { SHOW, type Medal } from "../game/stunts.ts";
import type { ShowResult } from "../game/stuntFlight.ts";

export interface StuntPanelOptions {
  color: number;
  /** An airshow is going on. */
  showing: boolean;
  best: Record<string, number>;
  showBest: number;
  onColor(i: number): void;
  onFigure(id: FigureId): void;
  onShow(): void;
  onClose(): void;
}

const stars = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);
const paint = (colors: string[]) => (colors.length === 1 ? colors[0] : `linear-gradient(90deg, ${colors.map((c, i) => `${c} ${(i * 100) / colors.length}% ${((i + 1) * 100) / colors.length}%`).join(", ")})`);

export function stuntPanel(o: StuntPanelOptions): HTMLElement {
  const el = document.createElement("div");
  el.className = "pause-overlay stunt-list";
  const rows = FIGURES.map((f) => `<div class="stunt-row"><div><b>${f.name}</b>${o.best[f.id] ? `<i aria-label="${o.best[f.id]} of 3 stars">${stars(o.best[f.id])}</i>` : ""}<p>${f.how}</p></div><button type="button" data-f="${f.id}">Show me</button></div>`).join("");
  el.innerHTML = `<div class="pause-card stunt-card"><div class="stunt-head"><h1>Stunts</h1><button type="button" class="btn big primary" data-a="go">Keep flying</button></div><div class="stunt-scroll">${matchMedia("(any-hover: hover) and (any-pointer: fine)").matches ? '<p class="stunt-keys">On a keyboard: arrows turn and climb. Hold <b>X</b> with an arrow for the whole stick, Q and E for the pedals.</p>' : ""}
<div class="stunt-show"><div><b>Airshow</b>${o.showBest ? `<i> Best: ${o.showBest}</i>` : ""}<p>Three minutes of stunts over the airfield. Fly a different one each time for the most points, and stay above ${SHOW.floorFt} feet.</p></div><button type="button" data-a="show">${o.showing ? "End it" : "Start"}</button></div>
<div class="smoke-row"><b>Smoke</b>${SMOKES.map((s, i) => `<button type="button" data-c="${i}" class="${i === o.color ? "on" : ""}" aria-label="${s.name} smoke" title="${s.name}" style="background:${paint(s.colors)}"></button>`).join("")}</div>
${rows}</div></div>`;
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    if (b.dataset.c !== undefined) {
      for (const x of el.querySelectorAll("[data-c]")) x.classList.toggle("on", x === b);
      o.onColor(Number(b.dataset.c));
    } else if (b.dataset.f) o.onFigure(b.dataset.f as FigureId);
    else if (b.dataset.a === "show") o.onShow();
    else o.onClose();
  });
  return el;
}

const MEDALS: Record<Exclude<Medal, null>, [string, string]> = { gold: ["🥇", "Gold medal!"], silver: ["🥈", "Silver medal!"], bronze: ["🥉", "Bronze medal!"] };

export function showCard(r: ShowResult, best: boolean, wings: number, on: { again(): void; go(): void }): HTMLElement {
  const el = document.createElement("div");
  el.className = "pause-overlay show-over";
  const [icon, title] = r.medal ? MEDALS[r.medal] : ["🎪", "What a show!"];
  const lines = r.lines.map((l) => `<div><span>${figure(l.id).name} ${stars(l.stars)}</span><span>${l.points}</span></div>`).join("") || "<div><span>No stunts this time. Open the list and tap \u201cShow me\u201d to see how they go.</span></div>";
  const next = r.medal === "gold" ? "" : ` ${SHOW[r.medal === "silver" ? "gold" : r.medal === "bronze" ? "silver" : "bronze"]} points wins ${r.medal === "silver" ? "gold" : r.medal === "bronze" ? "silver" : "bronze"}.`;
  el.innerHTML = `<div class="pause-card"><div class="arrival-icon">${icon}</div><h1>${title}</h1><p class="pause-note">${r.score} points${best ? ", your best yet" : ""}.${wings ? ` +${wings} Wings.` : ""}${next}</p><div class="show-lines">${lines}${r.low ? `<div><span>Too low, ${r.low} time${r.low > 1 ? "s" : ""}</span><span>−${25 * r.low}</span></div>` : ""}</div><div class="pause-actions"><button type="button" class="btn big primary" data-a="go">Keep flying</button><button type="button" class="btn big" data-a="again">Another show</button></div></div>`;
  el.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest("button")?.dataset.a;
    if (a === "go") on.go();
    if (a === "again") on.again();
  });
  return el;
}
