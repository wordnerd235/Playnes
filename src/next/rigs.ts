// Test3: where things are in the new playne models (seats, doors, eyes). Replaces
// src/data/rigs.ts in that build; playnes without a new model yet keep the old numbers.

import { RIGS as OLD, type Rig } from "../data/rigs.ts";
export type { Rig };
import { C172 } from "./rig-c172.ts";

export const RIGS: Record<string, Rig> = { ...OLD, c172: C172 };
