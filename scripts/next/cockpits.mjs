// Test3: what is where in each business jet's cockpit (owner, 25 Dec 2026: "need to make cockpit control
// layouts specific to the real aircraft"). cockpit.mjs builds it, cockpit_paint.py paints it.
//
// Where it comes from. The makers' own photos: Phenom 100EX and 300E (Embraer's brochures), Praetor 600
// (Embraer), PC-12 NGX (the flight test Pilatus hosts), PC-24 (Pilatus), Citation Latitude (Textron), Falcon 8X
// (Dassault). Published descriptions and pilot reports, no maker's photo to hand: HondaJet, Challenger 3500,
// G650ER, G700, Global 8000 (screens, sticks or yokes and controllers are as published; the exact place of the
// small switches is our best reading).
//
// Metres. x: + is the captain's side. y: above the cockpit floor. On the centre stack s runs from the panel
// (0) down and back between the seats. Screens: [picture, x, y, w, h].
const knob = (x, y, r = 0.009, s = "", up = true) => ({ t: "knob", x, y, r, s, up });
const btns = (x, y, w, h, n, m, l = [], o = {}) => ({ t: "btns", x, y, w, h, n, m, l, ...o });
const sub = (x, y, w, h, o = {}) => ({ t: "sub", x, y, w, h, ...o });
const txt = (x, y, s, h = 0.0055, o = {}) => ({ t: "txt", x, y, s, h, ...o });
const sws = (x, y, w, n, l = [], o = {}) => ({ t: "sws", x, y, w, n, l, ...o });
const both = (f) => [...f(1), ...f(-1)];
const vent = (x, y, r = 0.03) => ({ t: "vent", x, y, r });

/** The autopilot's row under the hood: knobs with their windows and buttons. */
const guidance = (x, y, w, h, { lcd = false, small = false } = {}) => [
  sub(x, y, w, h),
  ...["CRS", "SPD", "HDG", "ALT", "VS", "CRS"].flatMap((s, i) => {
    const u = x + w / 2 - (w * (i + 0.5)) / 6, k = small ? 0.007 : 0.0085;
    return [knob(u, y - h * 0.12, k, ""), txt(u, y + h * 0.36, s, 0.005), ...(lcd ? [{ t: "lcd", x: u, y: y + h * 0.14, w: (w / 6) * 0.6, h: h * 0.2, s: ["041", "250", "360", "12000", "1800", "041"][i] }] : []),
      ...(i < 5 ? [btns(u - w / 12, y - h * 0.05, (w / 12) * 0.62, h * 0.62, 1, 2, [["FD", "SPD", "HDG", "ALT", "VS"][i], ["AP", "AT", "NAV", "VNAV", "APR"][i]], { lit: i === 0 ? [1] : [] })] : [])];
  }),
];
/** An audio and radio-tuning panel. */
const audio = (x, y, w = 0.1, h = 0.05) => [sub(x, y, w, h), btns(x, y + h * 0.12, w * 0.88, h * 0.56, 5, 2, ["COM1", "COM2", "NAV1", "NAV2", "HF", "SPKR", "PA", "ICS", "MKR", "ADF"], { lit: [0, 3] }), knob(x + w * 0.3, y - h * 0.34, 0.005, "", false), knob(x - w * 0.3, y - h * 0.34, 0.005, "", false)];
const keyboard = (x, s, w = 0.115, h = 0.075) => [sub(x, s, w, h), { t: "kb", x, y: s, w: w * 0.92, h: h * 0.88 }];

/* A Phenom: one hood with a raised box in the middle (standby instrument, then the autopilot's controls), three
 * wide screens, two Garmin touch controllers at the top of the centre stack, ram's-horn yokes out of the panel,
 * two silver thrust levers, the flap lever to their right and the red parking brake behind it. */
const phenom = (dw, dh, px, trim) => ({
  top: { y: 0.945, hump: 0.055, hw: 0.26, drop: 0.02 }, bottom: 0.535, base: "#3a3c40", hood: "#202225",
  screens: [["pfd", px, 0.79, dw, dh], ["mfd", 0, 0.79, dw, dh], ["pfd", -px, 0.79, dw, dh]], inset: "left", keys: "bottom",
  small: [["stby", 0.165, 0.945, 0.062, 0.066]],
  yoke: "embraer", gear: [0.176, 0.625],
  panel: [
    ...guidance(-0.045, 0.945, 0.33, 0.052),
    ...both((s) => [btns(s * (px + 0.015), 0.925, 0.09, 0.016, 3, 1, ["WARN", "CAUT", "PUSH"], { lit: [], col: ["#7a1c14", "#8a5a10", "#26282c"] }), vent(s * (px + dw / 2 + 0.075), 0.7)]),
    sub(0.42, 0.63, 0.1, 0.066), txt(0.42, 0.655, "FUEL"), sws(0.42, 0.622, 0.08, 3, ["XFR", "PUMP 1", "PUMP 2"], { red: 1 }),
    sub(0.255, 0.63, 0.11, 0.076), txt(0.255, 0.66, "ICE PROTECTION"), sws(0.255, 0.644, 0.09, 3, ["ENG 1", "ENG 2", "WING"]), sws(0.255, 0.612, 0.09, 3, ["WSHLD", "ADS", "INSP"]),
    sub(-0.225, 0.63, 0.1, 0.076), txt(-0.225, 0.66, "PRESSURIZATION"), knob(-0.2, 0.632, 0.009, "ALT"), { t: "guard", x: -0.245, y: 0.632, w: 0.024, h: 0.026, s: "DUMP" },
    sub(-0.37, 0.63, 0.13, 0.076), txt(-0.37, 0.66, "AIR CONDITIONING"), knob(-0.33, 0.632, 0.009, "CKPT"), knob(-0.37, 0.632, 0.009, "CABIN"), knob(-0.41, 0.632, 0.009, "FAN"),
  ],
  stack: {
    pts: [[0, 0.695], [-0.05, 0.535], [-0.085, 0.475], [-0.565, 0.415]], w: [0.152, 0.152, 0.145, null], rim: trim,
    screens: [["gtc", 0.069, 0.083, 0.098, 0.125], ["gtc", -0.069, 0.083, 0.098, 0.125]],
    items: [
      ...both((s) => [-0.034, 0, 0.034].map((d) => knob(s * 0.069 + d, 0.156, 0.007))),
      sub(0, 0.202, 0.24, 0.046), txt(0, 0.186, "TRIM"), knob(0.085, 0.206, 0.008, "YAW"), sws(0, 0.206, 0.07, 2, ["PITCH", "BKP"]), knob(-0.085, 0.206, 0.008, "ROLL"),
      sub(0, 0.262, 0.2, 0.04), sws(0.055, 0.264, 0.05, 1, ["ELEC EMER"], { red: 0 }), btns(0, 0.264, 0.05, 0.022, 2, 1, ["ATTCS", "A/T"]), sws(-0.055, 0.264, 0.05, 1, ["BATT"], { red: 0 }),
    ],
    levers: { kind: "embraer", s: 0.41, flap: [-0.07, 0.36, ["0", "1", "2", "3", "FULL"]], brake: [-0.066, 0.485] },
    aft: [{ t: "eng2", y: 0.585 }],
  },
  console: { top: 0.47, colour: trim, items: "ox" },
});

/* The Pilatus pair (Honeywell's "Advanced Cockpit Environment"): two pilots' screens and two more in the middle, one
 * above the other; a touch controller under them; the standby instrument outboard of the captain's screen. */
const pilatus = (dw, dh, px, o) => ({
  top: { y: 0.935, hump: o.hump, hw: 0.2, drop: o.drop, arch: o.arch }, bottom: 0.53, base: "#3b3e43", hood: "#26282b",
  screens: [["pfd", px, 0.785, dw, dh], ["mfd", 0, 0.805, dw, dh], ["pfd", -px, 0.785, dw, dh]], inset: "engines", keys: "sides",
  small: [["stby", px + dw / 2 + 0.06, 0.8, 0.07, 0.07]],
  yoke: "pilatus", gear: [px - 0.215 > 0.17 ? 0.185 : 0.172, 0.6],
  panel: [
    ...guidance(0, 0.93, 0.33, 0.04, { small: true }),
    ...both((s) => [...audio(s * (px - 0.005), 0.905, 0.12, 0.036), vent(s * (px + dw / 2 + 0.11), 0.7, 0.028)]),
    { t: "band", y: 0.592, h: 0.085, colour: o.band },
    ...both((s) => [sub(s * (px - 0.115), 0.592, 0.075, 0.07), btns(s * (px - 0.115), 0.6, 0.064, 0.042, 3, 2, s > 0 ? ["PROBES", "ICE", "WIPER", "GEAR", "HORN", "LAMP"] : ["CPCS", "ECS", "DUMP", "FAN", "HEAT", "COOL"], { lit: [0] })]),
    { t: "guard", x: -px + 0.02, y: 0.6, w: 0.03, h: 0.03, s: "" },
  ],
  stack: {
    pts: [[0, 0.71], [-0.03, 0.525], [-0.115, 0.435], [-0.565, 0.41]], w: [0.135, 0.135, 0.11, null], rim: o.band,
    screens: [["low", 0, 0.098, dw, dh], ["tsc", 0, 0.247, 0.105, 0.085]],
    items: o.items, levers: o.levers, aft: o.aft,
  },
  console: { top: 0.43, colour: o.side, items: o.con },
  overhead: o.overhead,
});

/** The big jets' ceiling panel: a block of lit push buttons for each system. */
const bigOverhead = (w, h, groups, o = {}) => ({ w, h, base: "#3b3e43", groups, ...o });
const SYSTEMS = ["FUEL", "HYDRAULICS", "ELECTRICAL", "BLEED AIR", "ENGINE START", "ANTI-ICE", "PRESSURIZATION", "FIRE", "EXTERIOR LIGHTS"];

export const COCKPITS = {
  phenom100: phenom(0.262, 0.172, 0.292, "#cfcac0"),
  phenom300: phenom(0.3, 0.19, 0.332, "#d6d0c6"),

  // Garmin G3000: three 14-inch screens (the pilots' always split 60/40 with a map), two touch controllers.
  hondajet: {
    top: { y: 0.95, hump: 0.035, hw: 0.27, drop: 0.03 }, bottom: 0.535, base: "#3a3d42", hood: "#1e2022",
    screens: [["pfd", 0.33, 0.79, 0.3, 0.188], ["mfd", 0, 0.79, 0.3, 0.188], ["pfd", -0.33, 0.79, 0.3, 0.188]], inset: "right", keys: "bottom",
    small: [["stby", 0.195, 0.93, 0.055, 0.055]], yoke: "honda", gear: [0.172, 0.62],
    panel: [
      ...guidance(-0.03, 0.93, 0.36, 0.044),
      ...both((s) => [vent(s * 0.55, 0.7), btns(s * 0.36, 0.915, 0.07, 0.016, 2, 1, ["WARN", "CAUT"], { col: ["#7a1c14", "#8a5a10"] })]),
      sub(0.41, 0.625, 0.12, 0.066), txt(0.41, 0.65, "LIGHTS"), sws(0.41, 0.617, 0.1, 4, ["LDG", "TAXI", "NAV", "STRB"]),
      sub(0.265, 0.625, 0.1, 0.066), txt(0.265, 0.65, "ANTI-ICE"), sws(0.265, 0.617, 0.08, 3, ["ENG", "WING", "WSHLD"]),
      sub(-0.27, 0.625, 0.12, 0.066), txt(-0.27, 0.65, "CABIN PRESS"), knob(-0.24, 0.62, 0.009, "ALT"), { t: "guard", x: -0.295, y: 0.62, w: 0.024, h: 0.024, s: "DUMP" },
      sub(-0.41, 0.625, 0.1, 0.066), txt(-0.41, 0.65, "AIR COND"), knob(-0.39, 0.62, 0.009, "TEMP"), knob(-0.43, 0.62, 0.009, "FAN"),
    ],
    stack: {
      pts: [[0, 0.69], [-0.07, 0.535], [-0.12, 0.465], [-0.565, 0.415]], w: [0.152, 0.152, 0.13, null], rim: "#8d9298",
      screens: [["gtc", 0.069, 0.083, 0.098, 0.125], ["gtc", -0.069, 0.083, 0.098, 0.125]],
      items: [...both((s) => [-0.034, 0, 0.034].map((d) => knob(s * 0.069 + d, 0.157, 0.007))), sub(0, 0.21, 0.2, 0.05), txt(0, 0.192, "ENGINE START"), knob(0.06, 0.214, 0.011, "1"), btns(0, 0.214, 0.05, 0.022, 2, 1, ["GEN 1", "GEN 2"], { lit: [0, 1] }), knob(-0.06, 0.214, 0.011, "2")],
      levers: { kind: "two", s: 0.4, colour: "#2a2d31", flap: [-0.068, 0.36, ["UP", "TO/A", "LDG"]], speed: [0.068, 0.36, ["IN", "", "EXT"]], brake: [-0.05, 0.5] },
      aft: [{ t: "trim", y: 0.585 }],
    },
    console: { top: 0.44, colour: "#6f747a", items: "ox" },
  },

  pc12: pilatus(0.213, 0.165, 0.33, {
    arch: true, hump: 0, drop: 0.09, band: "#8f9398", side: "#4a4d52", con: "breakers",
    items: [sub(0, 0.345, 0.19, 0.06), txt(0.06, 0.327, "TRIM INTR"), btns(0.06, 0.35, 0.028, 0.024, 1, 1, [""]), txt(0.012, 0.327, "ALT STAB"), sws(0.012, 0.352, 0.03, 1, [""]), txt(-0.034, 0.327, "FLAP INTR"), sws(-0.034, 0.352, 0.03, 1, [""]), txt(-0.074, 0.327, "PROP LOW"), btns(-0.074, 0.35, 0.026, 0.024, 1, 1, [""])],
    // One power lever does it all (no condition lever): the big padded grip, and the flap lever to its right.
    levers: { kind: "single", s: 0.455, flap: [-0.055, 0.43, ["0°", "15°", "30°", "40°"]] },
    aft: [{ t: "dim", y: 0.55 }, { t: "ccd", y: 0.62 }],
    overhead: { kind: "pc12", w: 0.34, h: 0.24, base: "#a9adb1" },
  }),
  pc24: pilatus(0.24, 0.185, 0.405, {
    arch: false, hump: 0.05, drop: 0.04, band: "#c9ccd0", side: "#5a5e63", con: "ox",
    items: [btns(0, 0.325, 0.18, 0.02, 7, 1, [], { round: true })],
    levers: { kind: "pair", s: 0.42, colour: "#d5d8db", flap: [-0.066, 0.41, ["0", "8", "15", "33"]], speed: [0.066, 0.41, ["IN", "AUTO", "OUT"]], brake: [0.06, 0.575] },
    aft: [{ t: "ccd", y: 0.585 }],
    overhead: { kind: "pc24", w: 0.36, h: 0.28, base: "#8f9296" },
  }),

  // Garmin G5000: three wide screens, two touch controllers on the centre stack and one beside each pilot.
  latitude: {
    top: { y: 0.955, hump: 0.05, hw: 0.23, drop: 0.12, arch: true }, bottom: 0.53, base: "#2c2e32", hood: "#1c1d20",
    screens: [["pfd", 0.385, 0.775, 0.31, 0.2], ["mfd", 0, 0.775, 0.31, 0.2], ["pfd", -0.385, 0.775, 0.31, 0.2]], keys: "",
    small: [["stby", 0, 0.913, 0.052, 0.052], ["gtc", 0.645, 0.665, 0.09, 0.13], ["gtc", -0.645, 0.665, 0.09, 0.13]],
    yoke: "citation", gear: [0.205, 0.612],
    panel: [
      ...guidance(0, 0.968, 0.4, 0.036),
      ...both((s) => [sub(s * 0.275, 0.915, 0.13, 0.03), btns(s * 0.275, 0.915, 0.12, 0.016, 6, 1, ["WARN", "CAUT", "FD", "AP", "YD", "PUSH"], { col: ["#7a1c14", "#8a5a10"] }), knob(s * 0.17, 0.914, 0.007)]),
      sub(0.29, 0.612, 0.1, 0.06), btns(0.29, 0.612, 0.09, 0.044, 5, 3, ["COM1", "COM2", "NAV", "SPKR", "PA"], { lit: [0, 7] }),
      sub(-0.275, 0.612, 0.1, 0.06), btns(-0.275, 0.612, 0.09, 0.044, 5, 3, ["COM1", "COM2", "NAV", "SPKR", "PA"], { lit: [0, 7] }),
    ],
    stack: {
      pts: [[0, 0.665], [-0.13, 0.52], [-0.2, 0.445], [-0.565, 0.415]], w: [0.165, 0.165, 0.16, null], rim: "#b9bcc0",
      screens: [["gtc", 0.073, 0.098, 0.108, 0.15], ["gtc", -0.073, 0.098, 0.108, 0.15]],
      items: [...both((s) => [-0.03, 0.03].map((d) => knob(s * 0.073 + d, 0.185, 0.007))),
        sub(0.1, 0.4, 0.075, 0.2), txt(0.1, 0.312, "ELECTRICAL"), btns(0.1, 0.4, 0.062, 0.15, 2, 5, ["L GEN", "R GEN", "L BATT", "R BATT", "EMER", "EXT", "APU", "START", "L ENG", "R ENG"], { col: ["#c79a20", "#c79a20"], lit: [2, 3] }),
        sub(-0.1, 0.4, 0.075, 0.2), txt(-0.1, 0.312, "FUEL / HYD"), btns(-0.1, 0.4, 0.062, 0.15, 2, 5, ["L BST", "R BST", "XFLO", "XFR", "HYD A", "HYD B", "PTCU", "SOV", "L FIRE", "R FIRE"], { col: ["#26282c", "#26282c", "#26282c", "#26282c", "#26282c", "#26282c", "#26282c", "#26282c", "#8a2018", "#8a2018"], lit: [4, 5] })],
      levers: { kind: "two", s: 0.4, colour: "#8d9196", flap: [-0.04, 0.5, ["0", "1", "2", "FULL"]], speed: [0.046, 0.35, ["RET", "", "EXT"]] },
      aft: [{ t: "ccd2", y: 0.6 }],
    },
    console: { top: 0.44, colour: "#54575c", items: "ox" },
  },

  // Collins Pro Line Fusion: four 15-inch screens in a T, side-sticks, keyboards either side of the thrust levers, an
  // almost empty ceiling.
  praetor600: {
    top: { y: 0.965, hump: 0, hw: 0.3, drop: 0.13, arch: true }, bottom: 0.545, base: "#242629", hood: "#cdbfa6",
    screens: [["pfd", 0.475, 0.785, 0.31, 0.2], ["mfd", 0, 0.785, 0.31, 0.2], ["pfd", -0.475, 0.785, 0.31, 0.2]], keys: "",
    small: [["stby", 0.237, 0.845, 0.052, 0.06]], stick: true, gear: [-0.237, 0.77],
    panel: [
      ...guidance(0, 0.925, 0.4, 0.036),
      ...both((s) => [sub(s * 0.33, 0.918, 0.16, 0.03), btns(s * 0.33, 0.918, 0.14, 0.017, 6, 1, ["", "", "", "", "WARN", "CAUT"], { col: ["#26282c", "#26282c", "#26282c", "#26282c", "#a8481c", "#a87a1c"] }), sub(s * 0.7, 0.735, 0.1, 0.08), btns(s * 0.7, 0.735, 0.09, 0.062, 5, 4, ["COM1", "COM2", "NAV1", "NAV2", "PA"], { lit: [0, 6, 13] }), knob(s * 0.68, 0.87, 0.008), vent(s * 0.83, 0.74, 0.024)]),
      sub(0.237, 0.755, 0.062, 0.08), knob(0.237, 0.755, 0.012, "REV"), btns(-0.237, 0.86, 0.036, 0.05, 1, 2, ["GND", "WARN"], { col: ["#26282c", "#7a1c14"] }), { t: "guard", x: -0.237, y: 0.705, w: 0.03, h: 0.022, s: "EMER" },
    ],
    stack: {
      pts: [[0, 0.68], [-0.1, 0.475], [-0.16, 0.445], [-0.565, 0.42]], w: [0.178, 0.178, 0.172, null], rim: "#cdbfa6",
      screens: [["low", 0, 0.116, 0.31, 0.205]], low: "chart",
      items: [...keyboard(0.1, 0.32, 0.115, 0.09), ...keyboard(-0.1, 0.32, 0.115, 0.09), ...both((s) => [sub(s * 0.1, 0.44, 0.115, 0.1), btns(s * 0.1, 0.43, 0.1, 0.05, 4, 2, ["APU", "GEN", "BATT", "GPU", "FUEL", "HYD", "BLEED", "ICE"], { lit: [1, 2] }), knob(s * 0.125, 0.472, 0.008), knob(s * 0.075, 0.472, 0.008)])],
      levers: { kind: "two", s: 0.34, colour: "#9b9ea3", tight: true, flap: [-0.03, 0.5, ["0", "1", "2", "3", "FULL"]], speed: [0.03, 0.5, ["CLS", "", "OPEN"]] },
      aft: [{ t: "trim", y: 0.6 }],
    },
    console: { top: 0.6, colour: "#cdbfa6", items: "stick" },
  },

  // Collins Pro Line 21 Advanced: four upright 10 x 12 inch screens side by side, yokes on columns from the
  // floor, two FMS keypads, a full ceiling panel.
  challenger3500: {
    top: { y: 0.965, hump: 0, hw: 0.3, drop: 0.05, arch: true }, bottom: 0.545, base: "#4a4e54", hood: "#222427",
    screens: [["pfd", 0.41, 0.765, 0.225, 0.28], ["mfd", 0.135, 0.765, 0.225, 0.28], ["eng", -0.135, 0.765, 0.225, 0.28], ["pfd", -0.41, 0.765, 0.225, 0.28]], tall: true, keys: "sides",
    small: [["stby", 0, 0.585, 0.06, 0.06]], yoke: "column", gear: [-0.09, 0.59],
    panel: [
      ...guidance(0, 0.93, 0.44, 0.036, { lcd: true }),
      ...both((s) => [btns(s * 0.33, 0.93, 0.09, 0.02, 2, 1, ["WARN", "CAUT"], { col: ["#7a1c14", "#8a5a10"] }), ...audio(s * 0.6, 0.72, 0.1, 0.09), vent(s * 0.7, 0.82, 0.028), sub(s * 0.41, 0.585, 0.2, 0.05), btns(s * 0.41, 0.59, 0.18, 0.026, 6, 1, ["REV", "ADC", "IRS", "FMS", "BARO", "CHR"], {})]),
      sub(0.11, 0.585, 0.1, 0.05), txt(0.11, 0.603, "NOSE STEER"), sws(0.11, 0.58, 0.08, 2, ["ANTISKID", "STEER"]),
    ],
    stack: {
      pts: [[0, 0.58], [-0.125, 0.455], [-0.16, 0.445], [-0.565, 0.42]], w: [0.17, 0.17, 0.17, null], rim: "#5b6066",
      screens: [["cdu", 0.078, 0.09, 0.125, 0.165], ["cdu", -0.078, 0.09, 0.125, 0.165]],
      items: [...both((s) => [sub(s * 0.115, 0.31, 0.08, 0.15), btns(s * 0.115, 0.29, 0.068, 0.06, 3, 3, ["PFD", "NAV", "MAP", "RDR", "TCAS", "TERR", "SYS", "CHART", "MENU"], { lit: [2] }), knob(s * 0.115, 0.35, 0.012, "TUNE")])],
      levers: { kind: "two", s: 0.34, colour: "#26282c", flap: [-0.05, 0.36, ["0", "10", "20", "30"]], speed: [0.05, 0.36, ["RET", "", "FULL"]], brake: [-0.09, 0.46] },
      aft: [{ t: "trim", y: 0.53 }, { t: "radio", y: 0.455, w: 0.13 }],
    },
    console: { top: 0.44, colour: "#565a60", items: "ox" },
    overhead: bigOverhead(0.44, 0.34, SYSTEMS),
  },

  // Dassault's EASy: four 14-inch screens in a T, a tablet each side, side-sticks, three slim thrust levers with
  // trackballs either side, a full ceiling panel, a head-up glass for each pilot.
  falcon8x: {
    top: { y: 0.975, hump: 0, hw: 0.3, drop: 0.12, arch: true }, bottom: 0.56, base: "#2d3035", hood: "#24262a",
    screens: [["pfd", 0.49, 0.785, 0.28, 0.21], ["mfd", 0, 0.785, 0.28, 0.21], ["pfd", -0.49, 0.785, 0.28, 0.21]], keys: "",
    small: [["stby", 0.225, 0.84, 0.055, 0.055], ["tab", 0.76, 0.79, 0.135, 0.19], ["tab", -0.76, 0.79, 0.135, 0.19]], stick: true, gear: [-0.225, 0.765],
    panel: [
      ...guidance(0, 0.932, 0.42, 0.04, { lcd: true }),
      ...both((s) => [sub(s * 0.32, 0.927, 0.17, 0.03), btns(s * 0.32, 0.927, 0.16, 0.017, 7, 1, [], { col: ["#c9ccd0", "#c9ccd0", "#c9ccd0", "#c79a20", "#c9ccd0", "#c9ccd0", "#26282c"] }), knob(s * 0.665, 0.78, 0.01)]),
      sub(0.225, 0.74, 0.06, 0.09), knob(0.225, 0.752, 0.009, "REV"), { t: "handle", x: 0.225, y: 0.66, colour: "#d9b414", s: "" },
    ],
    stack: {
      pts: [[0, 0.665], [-0.1, 0.475], [-0.17, 0.45], [-0.565, 0.425]], w: [0.17, 0.17, 0.19, null], rim: "#5e6369",
      screens: [["low", 0, 0.11, 0.28, 0.205]], low: "chart",
      items: [...keyboard(0.11, 0.3, 0.13, 0.08), ...keyboard(-0.11, 0.3, 0.13, 0.08), ...both((s) => [sub(s * 0.11, 0.375, 0.13, 0.06), btns(s * 0.11, 0.375, 0.115, 0.044, 6, 2, ["COM1", "COM2", "NAV", "ADF", "HF", "SAT"], { lit: [0, 4] })])],
      levers: { kind: "three", s: 0.33, flap: [-0.028, 0.53, ["CLEAN", "SF1", "SF2", "SF3"]], blue: [0.028, 0.53, ["0", "1", "2"]], brake: [-0.09, 0.565] },
      balls: 0.46, aft: [{ t: "engs3", y: 0.46 }, { t: "trim", y: 0.605 }],
    },
    console: { top: 0.6, colour: "#4b4f55", items: "stick" },
    overhead: bigOverhead(0.48, 0.4, SYSTEMS, { amber: true }), hud: [1, -1],
  },

  // Gulfstream's PlaneView II: four 14-inch screens in a row, a standby controller above each pilot's side, yokes on
  // columns from the floor, three keypads on the pedestal, cursor controllers on the outboard armrests.
  g650er: {
    top: { y: 0.965, hump: 0, hw: 0.4, drop: 0.05, arch: true }, bottom: 0.555, base: "#565b61", hood: "#26282b",
    screens: [["pfd", 0.51, 0.775, 0.3, 0.215], ["mfd", 0.168, 0.775, 0.3, 0.215], ["eng", -0.168, 0.775, 0.3, 0.215], ["pfd", -0.51, 0.775, 0.3, 0.215]], keys: "",
    small: [["stby", 0.335, 0.925, 0.085, 0.052], ["stby", -0.335, 0.925, 0.085, 0.052]], yoke: "column", gear: [-0.27, 0.605],
    panel: [
      ...guidance(0, 0.927, 0.5, 0.044, { lcd: true }),
      ...both((s) => [btns(s * 0.44, 0.927, 0.09, 0.022, 2, 1, ["WARN", "CAUT"], { col: ["#7a1c14", "#8a5a10"] }), ...audio(s * 0.76, 0.74, 0.12, 0.09), vent(s * 0.74, 0.85, 0.028), sub(s * 0.5, 0.605, 0.2, 0.06), btns(s * 0.5, 0.605, 0.18, 0.034, 6, 1, ["HUD", "EVS", "ADC", "IRS", "FMS", "DISP"], {})]),
      sub(0.2, 0.605, 0.16, 0.06), txt(0.2, 0.627, "BRAKES / STEERING"), sws(0.2, 0.598, 0.13, 3, ["AUTO BRK", "NOSE", "ANTISKID"]),
    ],
    stack: {
      pts: [[0, 0.6], [-0.125, 0.46], [-0.17, 0.45], [-0.565, 0.425]], w: [0.19, 0.19, 0.19, null], rim: "#6b7077",
      screens: [["cdu", 0.12, 0.095, 0.112, 0.16], ["cdu", 0, 0.095, 0.112, 0.16], ["cdu", -0.12, 0.095, 0.112, 0.16]],
      items: [...both((s) => [sub(s * 0.13, 0.32, 0.095, 0.17), btns(s * 0.13, 0.29, 0.08, 0.07, 3, 3, ["PFD", "MAP", "SYS", "CAS", "CHART", "WX", "TCAS", "TERR", "VID"], { lit: [1] }), knob(s * 0.13, 0.365, 0.012, "RADAR")])],
      levers: { kind: "two", s: 0.34, colour: "#1c1e21", flap: [-0.062, 0.35, ["0", "10", "20", "39"]], speed: [0.062, 0.35, ["RET", "ARM", "EXT"]], brake: [0.12, 0.47] },
      aft: [{ t: "radio", y: 0.47, w: 0.16 }, { t: "trim", y: 0.57 }],
    },
    console: { top: 0.46, colour: "#595e64", items: "ccd" },
    overhead: bigOverhead(0.5, 0.4, SYSTEMS), hud: [1],
  },

  // The Symmetry flight deck: ten touch screens (two beside the pilots, two on the pedestal, two standbys under the
  // hood, three on the ceiling...) round four big displays, and side-sticks that move together.
  g700: {
    top: { y: 0.965, hump: 0, hw: 0.4, drop: 0.05, arch: true }, bottom: 0.56, base: "#33363b", hood: "#1f2124",
    screens: [["pfd", 0.5, 0.775, 0.3, 0.2], ["mfd", 0.165, 0.775, 0.3, 0.2], ["eng", -0.165, 0.775, 0.3, 0.2], ["pfd", -0.5, 0.775, 0.3, 0.2]], keys: "",
    small: [["stby", 0.335, 0.925, 0.085, 0.052], ["stby", -0.335, 0.925, 0.085, 0.052], ["tsc", 0.755, 0.76, 0.125, 0.165], ["tsc", -0.755, 0.76, 0.125, 0.165]], stick: true, gear: [-0.27, 0.61],
    panel: [
      ...guidance(0, 0.927, 0.5, 0.044, { lcd: true }),
      ...both((s) => [btns(s * 0.44, 0.927, 0.09, 0.022, 2, 1, ["WARN", "CAUT"], { col: ["#7a1c14", "#8a5a10"] }), vent(s * 0.76, 0.6, 0.026)]),
      sub(0.2, 0.61, 0.16, 0.05), sws(0.2, 0.605, 0.13, 3, ["AUTO BRK", "NOSE", "ANTISKID"]),
    ],
    stack: {
      pts: [[0, 0.6], [-0.13, 0.475], [-0.19, 0.45], [-0.565, 0.425]], w: [0.185, 0.185, 0.185, null], rim: "#5b6067",
      screens: [["tsc", 0.09, 0.1, 0.16, 0.15], ["tsc", -0.09, 0.1, 0.16, 0.15]],
      items: [...both((s) => [sub(s * 0.13, 0.33, 0.09, 0.13), knob(s * 0.13, 0.315, 0.017, "CURSOR"), btns(s * 0.13, 0.372, 0.075, 0.02, 4, 1, ["PFD", "L", "R", "PFD"], { lit: [1] })])],
      levers: { kind: "two", s: 0.37, colour: "#1c1e21", flap: [-0.06, 0.38, ["0", "10", "20", "39"]], speed: [0.06, 0.38, ["RET", "ARM", "EXT"]], brake: [0.12, 0.49] },
      aft: [{ t: "trim", y: 0.57 }],
    },
    console: { top: 0.6, colour: "#4b4f55", items: "stick" },
    overhead: bigOverhead(0.5, 0.4, SYSTEMS, { touch: 3 }), hud: [1, -1],
  },

  // Bombardier's Vision flight deck (Collins Fusion): four 15-inch screens in a T, side-sticks, a tablet holder outboard
  // of each pilot, a keyboard and trackball each side of the levers, two head-up glasses.
  global8000: {
    top: { y: 0.97, hump: 0, hw: 0.4, drop: 0.09, arch: true }, bottom: 0.555, base: "#3d4147", hood: "#232529",
    screens: [["pfd", 0.51, 0.785, 0.325, 0.205], ["mfd", 0, 0.785, 0.325, 0.205], ["pfd", -0.51, 0.785, 0.325, 0.205]], keys: "",
    small: [["stby", 0.253, 0.845, 0.055, 0.055], ["tab", 0.8, 0.76, 0.13, 0.18], ["tab", -0.8, 0.76, 0.13, 0.18]], stick: true, gear: [-0.253, 0.77],
    panel: [
      ...guidance(0, 0.93, 0.46, 0.042, { lcd: true }),
      ...both((s) => [sub(s * 0.36, 0.925, 0.16, 0.03), btns(s * 0.36, 0.925, 0.14, 0.018, 5, 1, ["WARN", "CAUT", "BARO", "MIN", "RA"], { col: ["#7a1c14", "#8a5a10"] }), knob(s * 0.7, 0.88, 0.008)]),
      sub(0.253, 0.745, 0.06, 0.09), knob(0.253, 0.755, 0.01, "REV"), { t: "guard", x: -0.253, y: 0.7, w: 0.03, h: 0.022, s: "" },
    ],
    stack: {
      pts: [[0, 0.68], [-0.1, 0.48], [-0.17, 0.45], [-0.565, 0.425]], w: [0.185, 0.185, 0.19, null], rim: "#656a71",
      screens: [["low", 0, 0.115, 0.325, 0.2]], low: "chart",
      items: [...keyboard(0.115, 0.32, 0.12, 0.09), ...keyboard(-0.115, 0.32, 0.12, 0.09), ...both((s) => [sub(s * 0.115, 0.43, 0.12, 0.09), btns(s * 0.115, 0.42, 0.1, 0.044, 4, 2, ["MAP", "CHART", "SYS", "CAS", "RDR", "TERR", "TFC", "VID"], { lit: [0] })])],
      levers: { kind: "two", s: 0.34, colour: "#26282c", flap: [-0.032, 0.5, ["0", "1", "2", "3", "4"]], speed: [0.032, 0.5, ["RET", "", "MAX"]], brake: [-0.13, 0.58] },
      balls: 0.5, aft: [{ t: "trim", y: 0.605, w: 0.2 }],
    },
    console: { top: 0.6, colour: "#575c63", items: "stick" },
    overhead: bigOverhead(0.42, 0.32, SYSTEMS), hud: [1, -1],
  },
};
