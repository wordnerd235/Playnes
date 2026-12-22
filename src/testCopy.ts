// The test copy of the game (published beside the stable one, at .../Playnes/test/) keeps its
// own saved progress and settings, so trying new things can never disturb the real game's.
// Both copies live on the same website, which means the same browser storage: here, every
// "playnes.*" key is quietly renamed "playnes-test.*". The first time the test copy runs it
// starts from a copy of the real game's progress and settings (including map keys).
// This file must be the first import in main.ts (other modules read storage as they load).

const REAL = "playnes.";
// Test2 (the three.js engine) keeps its own progress too: "playnes-test2.*".
const TEST2 = typeof __TEST2__ !== "undefined" && __TEST2__;
// Test3 (Test2 plus the new playne models and pilot): "playnes-test3.*".
const TEST3 = typeof __TEST3__ !== "undefined" && __TEST3__;
const TEST = TEST3 ? "playnes-test3." : TEST2 ? "playnes-test2." : "playnes-test.";

if (typeof __TEST__ !== "undefined" && __TEST__ && typeof Storage !== "undefined") {
  try {
    if (!localStorage.getItem(`${TEST}seeded`)) {
      // Test3 carries on from Test2's progress, if this device has flown Test2.
      const from = TEST3 && localStorage.getItem("playnes-test2.seeded") ? "playnes-test2." : REAL;
      const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
      for (const k of keys) if (k?.startsWith(from)) localStorage.setItem(TEST + k.slice(from.length), localStorage.getItem(k) ?? "");
      localStorage.setItem(`${TEST}seeded`, "1");
    }
    const map = (k: string) => (k.startsWith(REAL) ? TEST + k.slice(REAL.length) : k);
    const proto = Storage.prototype;
    const { getItem, setItem, removeItem } = proto;
    proto.getItem = function (k: string) {
      return getItem.call(this, map(k));
    };
    proto.setItem = function (k: string, v: string) {
      setItem.call(this, map(k), v);
    };
    proto.removeItem = function (k: string) {
      removeItem.call(this, map(k));
    };
  } catch {
    /* storage unavailable */
  }
  document.title = TEST3 ? "Playnes TEST3" : TEST2 ? "Playnes TEST2" : "Playnes TEST";
}

export const isTestCopy = typeof __TEST__ !== "undefined" && __TEST__;
