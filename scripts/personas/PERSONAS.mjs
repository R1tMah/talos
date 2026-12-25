import { dupesPersona } from "./dupesPersona.mjs";
import { freshPersona } from "./freshPersona.mjs";
import { noaiPersona } from "./noaiPersona.mjs";
import { nontechPersona } from "./nontechPersona.mjs";
import { otherPersona } from "./otherPersona.mjs";
import { swePersona } from "./swePersona.mjs";

/** Every 9I persona, in the order `--persona all` seeds them. */
export const PERSONAS = [freshPersona, nontechPersona, swePersona, dupesPersona, noaiPersona, otherPersona];
