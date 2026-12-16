import { orderedDashboardIds } from "./orderedDashboardIds";
import { reorderDashboardSection } from "./reorderDashboardSection";

// Plain IDs retain their legacy order. A separate marker follows the card across
// reorders and archive/restore without requiring a list of currently hidden cards.
export function dashboardSections(daily: string[], occasional: string[], order: string[]) {
  const saved = new Set(order);
  const marker = (id: string) => `@swap/${id}`;
  const moved = (id: string) => saved.has(marker(id));
  const section = (home: string[], other: string[]) =>
    orderedDashboardIds([...home.filter(id => !moved(id)), ...other.filter(moved)], order);
  const main = section(daily, occasional);
  const once = section(occasional, daily);

  function transfer(id: string) {
    const destination = main.includes(id) ? once : main;
    const next = reorderDashboardSection(order, [...destination, id]);
    return moved(id) ? next.filter(entry => entry !== marker(id)) : [...next, marker(id)];
  }

  return { main, once, transfer };
}
