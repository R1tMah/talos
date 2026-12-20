import type { CardMenuItem } from "./CardMenuItem";

const ADVANCED = new Set(["editGroup", "customize", "ungroup"]);

/**
 * A card's ⋯ menu as onboarding's editor shows it: the everyday actions (reorder, hide, in and out
 * of a group) at the top, and naming groups, choosing statistics and ungrouping one step further, in
 * a "More options…" list at the end. Nothing is dropped. Home's own editor shows every item flat.
 */
export function simpleCardMenu(items: readonly CardMenuItem[]): CardMenuItem[] {
  const more = items.filter((i) => ADVANCED.has(i.key));
  const everyday = items.filter((i) => !ADVANCED.has(i.key));
  return more.length ? [...everyday, { key: "more", label: "More options…", hint: more.map((i) => i.label).join(", "), items: more }] : everyday;
}
