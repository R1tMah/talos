import { GROUP_ICON_NAMES, type GroupIconName } from "./groupIconNames";
import { GROUP_ICON_OPTIONS } from "./groupIconOptions";

/**
 * The icons matching what was typed. Names that start with it come first, then names containing
 * it, then icons found only through a search word, each tier in the picker's own order.
 * Blank shows every icon.
 */
export function searchGroupIcons(query: string): GroupIconName[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...GROUP_ICON_NAMES];
  const rank = (name: GroupIconName) => {
    const { label, words } = GROUP_ICON_OPTIONS[name];
    const l = label.toLowerCase();
    if (l.startsWith(q) || l.split(/\W+/).some((w) => w.startsWith(q))) return 0;
    if (l.includes(q)) return 1;
    if (words.some((w) => w.startsWith(q) || w.split(" ").some((part) => part.startsWith(q)))) return 2;
    return -1;
  };
  return GROUP_ICON_NAMES
    .map((name) => ({ name, r: rank(name) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.name);
}
