import { dupesPersona } from "./dupesPersona.mjs";
import { freshPersona } from "./freshPersona.mjs";
import { noaiPersona } from "./noaiPersona.mjs";
import { nontechPersona } from "./nontechPersona.mjs";
import { otherPersona } from "./otherPersona.mjs";
import { swePersona } from "./swePersona.mjs";
import { weightEmptyPersona } from "./weightEmptyPersona.mjs";
import { weightHistoryPersona } from "./weightHistoryPersona.mjs";

/** Every 9I persona, then 10F's Weight ones, in the order `--persona all` seeds them. */
export const PERSONAS = [freshPersona, nontechPersona, swePersona, dupesPersona, noaiPersona, otherPersona, weightEmptyPersona, weightHistoryPersona];
