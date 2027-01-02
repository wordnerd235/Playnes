// Test3: where things are in the new playne models (seats, doors, eyes). Replaces
// src/data/rigs.ts in that build; playnes without a new model yet keep the old numbers.

import { RIGS as OLD, type Rig } from "../data/rigs.ts";
export type { Rig };
import type { RoomFile } from "./room.ts";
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
import { S2B } from "./rig-s2b.ts";
import { SR71 } from "./rig-sr71.ts";
import { V22 } from "./rig-v22.ts";

import ch47Room from "./rooms/ch47.ts";
import challenger3500Room from "./rooms/challenger3500.ts";
import falcon8xRoom from "./rooms/falcon8x.ts";
import g650erRoom from "./rooms/g650er.ts";
import g700Room from "./rooms/g700.ts";
import global8000Room from "./rooms/global8000.ts";
import hondajetRoom from "./rooms/hondajet.ts";
import latitudeRoom from "./rooms/latitude.ts";
import pc12Room from "./rooms/pc12.ts";
import pc24Room from "./rooms/pc24.ts";
import phenom100Room from "./rooms/phenom100.ts";
import phenom300Room from "./rooms/phenom300.ts";
import praetor600Room from "./rooms/praetor600.ts";
import v22Room from "./rooms/v22.ts";

/** A walk-in cabin with the free space inside it (room.ts). */
const withRoom = (r: Rig, room: RoomFile): Rig => ({ ...r, cabin: { ...r.cabin!, room } });

export const RIGS: Record<string, Rig> = {
  ...OLD,
  c172: C172,
  challenger3500: withRoom(CHALLENGER3500, challenger3500Room),
  ch47: withRoom(CH47, ch47Room),
  f16: F16,
  falcon8x: withRoom(FALCON8X, falcon8xRoom),
  g650er: withRoom(G650ER, g650erRoom),
  g700: withRoom(G700, g700Room),
  global8000: withRoom(GLOBAL8000, global8000Room),
  hondajet: withRoom(HONDAJET, hondajetRoom),
  latitude: withRoom(LATITUDE, latitudeRoom),
  pc12: withRoom(PC12, pc12Room),
  pc24: withRoom(PC24, pc24Room),
  phenom100: withRoom(PHENOM100, phenom100Room),
  phenom300: withRoom(PHENOM300, phenom300Room),
  praetor600: withRoom(PRAETOR600, praetor600Room),
  s2b: S2B,
  sr71: SR71,
  v22: withRoom(V22, v22Room),
};
