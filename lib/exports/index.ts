// Every export, in Settings > Export's order (which also orders the combined document).
// Adding one: write its file here, add it to this list, and put <ExportButton tab="key" />
// on its screen.

import { aiassisted } from "./aiassisted";
import { applications } from "./applications";
import { beta_candidates } from "./beta_candidates";
import { callbacks } from "./callbacks";
import { chess } from "./chess";
import { contacts } from "./contacts";
import { content } from "./content";
import { finances } from "./finances";
import { journals } from "./journals";
import { journal } from "./journal";
import { leetcode } from "./leetcode";
import { lifts } from "./lifts";
import { longterm } from "./longterm";
import { nutrition } from "./nutrition";
import { personal } from "./personal";
import { prep } from "./prep";
import { runs } from "./runs";
import { sysdesign } from "./sysdesign";
import { talos } from "./talos";
import { weight } from "./weight";

export const EXPORTS = [
  weight, lifts, nutrition, runs, finances, applications, callbacks, contacts, prep,
  leetcode, sysdesign, aiassisted, journals, personal, journal, content, longterm, chess, talos, beta_candidates,
] as const;

export type ExportKey = (typeof EXPORTS)[number]["key"];
