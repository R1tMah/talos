import type { AppRow } from "./AppRow";
import { roleMatches } from "./roleMatches";
import { roleWords } from "./roleWords";
import { sameRole } from "./sameRole";

/**
 * Which of a company's applications the owner means. A named role keeps the ones whose
 * position has every word of it (by prefix: "ml" ~ "ML Engineer", "swe" ~ "SWE Intern");
 * a status change prefers ones not already in that status. Never narrows to nothing.
 */
export function narrowApps<T extends Pick<AppRow, "position" | "status">>(apps: T[], which: string | null, status: string | null): T[] {
  let out = apps;
  const words = which ? roleWords(which) : [];
  if (words.length) {
    const hit = out.filter((a) => roleMatches(a.position, which!));
    // "SWE" means the SWE application over "SWE II, AI/ML" when both exist.
    const exact = hit.filter((a) => sameRole(a.position, which!));
    if (exact.length) out = exact;
    else if (hit.length) out = hit;
  }
  if (status && out.length > 1) {
    const open = out.filter((a) => a.status !== status);
    if (open.length) out = open;
  }
  return out;
}
