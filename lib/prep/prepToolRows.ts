import type { CardRowDef } from "../homeCards";
import { PREP_TOOL_CARDS } from "./PREP_TOOL_CARDS";

const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

/** Of the sections' rows, the ones Preparation's card shows by default (with its own prep time): four rows in all. */
const DEFAULT_ON = new Set(["leetcode.week", "leetcode.redo", "mocks.week"]);

/**
 * The rows Preparation's card offers for its sections: every row their old cards had, named
 * `<tool>.<key>`, a mocks-this-week count each mock tool didn't have, and `mocks.week`, every
 * kind of mock this week in one line. Only DEFAULT_ON shows by default, so a card with every
 * section on stays short; the rest are in its row options.
 */
export const prepToolRows: readonly CardRowDef[] = [
  ...PREP_TOOL_CARDS.flatMap((t) => [
    ...t.rows.map((r) => ({ key: `${t.key}.${r.key}`, label: `${t.title}: ${lower(r.label)}` })),
    ...(t.key === "sysdesign" || t.key === "aiassisted" ? [{ key: `${t.key}.week`, label: `${t.title}: mocks this week` }] : []),
  ]),
  { key: "mocks.week", label: "Mocks this week (system design, AI-assisted and behavioral)" },
].map((r) => ({ ...r, on: DEFAULT_ON.has(r.key) }));
