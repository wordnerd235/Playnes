// Test3: where things are in the new playne models (seats, doors, eyes). Replaces
// src/data/rigs.ts in that build; playnes without a new model yet keep the old numbers.

import { RIGS as OLD, type Rig } from "../data/rigs.ts";
export type { Rig };
import { C172 } from "./rig-c172.ts";
import { CHALLENGER3500 } from "./rig-challenger3500.ts";
import { CH47 } from "./rig-ch47.ts";
import { F16 } from "./rig-f16.ts";
import { FALCON8X } from "./rig-falcon8x.ts";
import { G650ER } from "./rig-g650er.ts";
import { G700 } from "./rig-g700.ts";
import { GLOBAL8000 } from "./rig-global8000.ts";
import { HONDAJET } from "./rig-hondajet.ts";
import { LATITUDE } from "./rig-latitude.ts";
import { PC12 } from "./rig-pc12.ts";
import { PC24 } from "./rig-pc24.ts";
import { PHENOM100 } from "./rig-phenom100.ts";
import { PHENOM300 } from "./rig-phenom300.ts";
import { PRAETOR600 } from "./rig-praetor600.ts";

export const RIGS: Record<string, Rig> = {
  ...OLD,
  c172: C172,
  challenger3500: CHALLENGER3500,
  ch47: CH47,
  f16: F16,
  falcon8x: FALCON8X,
  g650er: G650ER,
  g700: G700,
  global8000: GLOBAL8000,
  hondajet: HONDAJET,
  latitude: LATITUDE,
  pc12: PC12,
  pc24: PC24,
  phenom100: PHENOM100,
  phenom300: PHENOM300,
  praetor600: PRAETOR600,
};
