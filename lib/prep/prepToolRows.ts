import type { CardRowDef } from "../homeCards";
import { PREP_TOOL_CARDS } from "./PREP_TOOL_CARDS";

const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

/**
 * The rows Preparation's card offers for its sections: every row their old cards had, named
 * `<tool>.<key>` and on by default when it showed on the old card (its big number included), and
 * a mocks-this-week count each mock tool didn't have, off.
 */
export const prepToolRows: readonly CardRowDef[] = PREP_TOOL_CARDS.flatMap((t) => [
  ...t.rows.map((r) => ({ key: `${t.key}.${r.key}`, label: `${t.title}: ${lower(r.label)}`, on: r.on || ("headline" in r && !!r.headline) })),
  ...(t.key === "sysdesign" || t.key === "aiassisted" ? [{ key: `${t.key}.week`, label: `${t.title}: mocks this week`, on: false }] : []),
]);
