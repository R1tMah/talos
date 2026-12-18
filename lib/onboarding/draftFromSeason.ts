import type { Season } from "@/lib/seasonsData";
import { planGoals } from "./planGoals";
import type { SeasonDraft } from "./SeasonDraft";

const withIds = (texts: string[]) => texts.map((text, id) => ({ id, text }));

/**
 * The form filled in from a saved season. A plan that reads back as goals opens in goals mode;
 * anything else opens as the free text it was written as.
 */
export function draftFromSeason(s: Season, d: SeasonDraft): SeasonDraft {
  const restored = planGoals(s.plan);
  const free = !restored.goals.length;
  return {
    ...d,
    existing: s,
    name: s.name,
    starts: s.startsOn ?? "",
    ends: s.endsOn ?? "",
    mode: free ? "free" : "goals",
    freeText: free ? s.plan : d.freeText,
    opening: free ? d.opening : restored.opening,
    goals: free ? d.goals : withIds(restored.goals),
  };
}
