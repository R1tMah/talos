import { cardDef } from "./homeCards";

/** The rows a member card can show on its group's card, for the picker: key and what it says. */
export function groupRowOptions(card: string): { key: string; label: string }[] {
  return cardDef(card)?.rows.map((r) => ({ key: r.key, label: r.label })) ?? [];
}
