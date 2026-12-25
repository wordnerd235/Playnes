// Pilatus PC-12 NGX, measured from a near side-on photo (lengths scaled by its published 14.4 m
// to the tailplane tip, heights by its 4.26 m): a PT6 turboprop with a five-blade propeller in
// a long nose, a big windshield, a flat-floored cabin 1.52 m wide and 1.47 m tall, the large
// cargo door with airstair at the rear on the left, a straight wing with winglets, trailing-
// link gear, a T-tail and two small strakes under the tail.
export const PC12 = {
  fus: [
    [4.8, 0.27, 2.28, 1.58, 2], [4.6, 0.42, 2.38, 1.44, 2], [4.2, 0.55, 2.45, 1.27, 2.05], [3.6, 0.63, 2.49, 1.12, 2.1],
    [3, 0.69, 2.53, 1.03, 2.15], [2.6, 0.73, 2.62, 0.98, 2.2], [2.2, 0.77, 2.8, 0.94, 2.2], [1.8, 0.79, 2.94, 0.91, 2.2],
    [1.4, 0.8, 3, 0.89, 2.2], [-1.5, 0.8, 3, 0.86, 2.2], [-2.5, 0.76, 2.98, 0.99, 2.2], [-3.5, 0.66, 2.94, 1.19, 2.15],
    [-4.6, 0.52, 3.03, 1.39, 2.1], [-5.8, 0.36, 3.06, 1.64, 2.05], [-7.0, 0.22, 2.9, 1.86, 2], [-8.15, 0.07, 2.68, 2.06, 2],
  ],
  floor: 1.32,
  aisleDrop: 0,
  windows: { w: 0.3, h: 0.36, yc: 2.23, r: 0.15, left: [0.55, -0.15, -0.85, -1.75], right: [0.55, -0.15, -0.85, -1.75, -2.6] },
  cockpitWindows: [{ z0: 0.95, z1: 1.5, y0: 2.1, y1: 2.6, r: 0.08 }],
  windshield: { z1: 2.6, lower: [[1.55, 2.32], [1.85, 2.28], [2.1, 2.27], [2.35, 2.26], [2.55, 2.26]] },
  lining: { z0: 1.55, z1: -3.6 },
  cockpit: { bulkheadZ: 0.45, panelZ: 1.45, seatX: 0.33, seatWidth: 0.46, floorDrop: 0.05 },
  cabin: { lavZ: -3.5, rows: [{ z: 0.05, facing: "aft" }, { z: -1.15 }, { z: -2.25 }], tables: [-0.55], galleyZ: -2.95, windowSeat: -0.85, aisleHalf: 0.32, seatWidth: 0.46, headroom: 1.47, backLen: 0.58 },
  door: { z0: -3.35, z1: -2.55, y0: 1.22, y1: 2.7 },
  wing: { dihedral: 6, sweep: 2, span: 7.97, y0: 0.9, rootChord: 2.6, tipChord: 1.15, le0: 1.35, flap: [0.9, 4.8], aileron: [5.0, 7.2], thickness: 0.14, winglet: { out: 0.15, height: 0.75, back: 0.6, tipChord: 0.4 } },
  // A long keel fairing (checked from below against photos), not a pod under the wing.
  fairing: { top: 1.1, e: 2.3, keys: [[2.6, 0.02, 1.02], [2.0, 0.3, 0.92], [1.2, 0.5, 0.84], [0.3, 0.58, 0.8], [-0.6, 0.55, 0.81], [-1.5, 0.42, 0.88], [-2.5, 0.26, 1.02, 1.25], [-3.5, 0.1, 1.22, 1.4], [-4.0, 0.02, 1.32, 1.48]] },
  // Tail close-ups: the fin's trailing edge is nearly upright and the tail cone runs back under the rudder.
  fin: { rootLE: [3.05, -5.25], tipLE: [4.04, -7.4], rootChord: 3.2, tipChord: 1.5 },
  dorsal: { z0: -4.9, z1: -5.6, ze: -6.0, width: 0.14 },
  strakes: { z0: -6.9, z1: -7.5 },
  tailplane: { y: 4.07, rootLE: -6.65, root: 1.5, tipX: 2.6, tipLE: -8.3, tip: 0.8 },
  prop: { r: 1.33, blades: 5, spinner: 0.27, spinnerLen: 0.55, y: 1.9, z: 4.78, exhaustZ: 4.25 },
  registration: { on: "fuselage", y: 2.3, z: -4.6, h: 0.2 },
  stripe: { y: 1.85, riseFrom: -1.0, rise: 0.06, z0: 4.2, z1: -6.5, width: 0.07 },
  antennas: [[0.0, 0.15], [-3.0, 0.13]],
  pitot: [3.4, 1.4],
  gear: { mainX: 2.25, pivotY: 0.85, mainR: 0.3, mainW: 0.18, noseZ: 3.51, noseR: 0.18, noseW: 0.12, nosePivotY: 1.1 },
};
