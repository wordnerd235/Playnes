// Entry point of Test2 (the three.js engine copy): the real game, drawn with three.js (the
// build swaps in engine/three/world3.ts for the Cesium worlds). ?spike opens the Phase 0
// measuring test instead (?spike&map=cartoon|google|speedtest).
import "../../testCopy.ts";
import "../../styles.css";
import "./t2.css";

const root = document.getElementById("app") ?? document.body;
const badge = document.createElement("div");
badge.className = "t2-badge";
badge.textContent = __TEST3__ ? "TEST3 · new models" : "TEST2 · three.js";
document.body.append(badge);

const q = new URLSearchParams(location.search);
if (!q.has("spike") && !q.has("map")) {
  void import("../../main.ts");
} else root.classList.add("t2-root");
if (!q.has("spike") && !q.has("map")) {
  /* the game */
} else if (!q.has("map")) {
  // A small start screen: one tap per test (the owner tests on an iPad).
  const depth = (localStorage.getItem("playnes.t2depth") ?? "B") as "A" | "B" | "C";
  const card = document.createElement("div");
  card.className = "t2-menu";
  card.innerHTML = `
    <h1>Test2: the new 3D engine</h1>
    <p>A measuring test. Same Cessna, same controls; new sky, haze and map drawing.</p>
    <button class="btn primary" data-map="cartoon">Fly at Tri-Cities (cartoon map)</button>
    <button class="btn primary" data-map="google">Fly at LaGuardia (Google 3D)</button>
    <button class="btn secondary" data-map="speedtest">Run the speed test (5 to 8 minutes)</button>
    <div class="t2-depth">Depth method:
      <label><input type="radio" name="d" value="A"> A</label>
      <label><input type="radio" name="d" value="B"> B</label>
      <label><input type="radio" name="d" value="C"> C</label>
    </div>
    <p class="t2-small">Leave the depth method on B unless asked to compare. The speed overlay is in the top left.</p>`;
  (card.querySelector(`input[value=${depth}]`) as HTMLInputElement).checked = true;
  card.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button[data-map]") as HTMLElement | null;
    if (!b) return;
    const d = (card.querySelector("input[name=d]:checked") as HTMLInputElement | null)?.value ?? "B";
    try {
      localStorage.setItem("playnes.t2depth", d);
    } catch {
      /* private mode */
    }
    location.search = `?spike&map=${b.dataset.map}&depth=${d}`;
  });
  root.append(card);
} else {
  import("./spike.ts").then((m) => m.startSpike(root)).catch((e: unknown) => {
    console.error(e);
    const m = document.createElement("div");
    m.className = "t2-status";
    m.textContent = `Test2 couldn't start: ${e instanceof Error ? e.message : String(e)}`;
    root.append(m);
  });
}
