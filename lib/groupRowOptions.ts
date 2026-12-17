import { cardDef } from "./homeCards";
import { GROUPS } from "./tabGroups";

/** The rows a member card can show on its group's card, for the picker: key and what it says. */
export function groupRowOptions(card: string): { key: string; label: string }[] {
  if (card === "interviews") return GROUPS.interviews.map((t) => ({ key: t.key, label: t.label }));
  return cardDef(card)?.rows.map((r) => ({ key: r.key, label: r.label })) ?? [];
}
