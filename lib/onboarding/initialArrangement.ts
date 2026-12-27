import { careerFocused } from "@/lib/careerSetup/careerFocused";
import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import { customJournalOf } from "@/lib/customJournalCard";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import { groupableCard } from "@/lib/groupableCards";
import { groupCardShown } from "@/lib/groupCardShown";
import { SEEDS } from "@/lib/SEEDS";
import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";
import type { TrackerGroup } from "@/lib/trackerGroup";
import { ungroupDraftGroup } from "@/lib/ungroupDraftGroup";
import { arrangeRecruiting } from "./arrangeRecruiting";

/**
 * Onboarding's first dashboard, made once from the freshly seeded layout and the picks already in
 * `draft.archived` (pickDraftTrackers runs first). Of `among`, the trackers not archived are the picks.
 *
 * Weight and Lifts always get a card each when both show, whatever the number of picks: the owner's
 * call, because they're different trackers with different numbers.
 * Many picks: the other seeded groups stay as they are, so related trackers share one card each.
 * Few picks: individual cards, each with its own stats. A seeded group comes apart when it would show
 * one card alone, or when everything it shows is the user's own picks from different trackers (Weight
 * with Weight and Lifts on). A group whose shown cards all come from one tracker stays, so a tracker's
 * own cards are never split (Food log, Saved meals and Foods are all Nutrition), and so does one holding
 * cards that aren't picks, such as the letters, which would otherwise
 * crowd a short dashboard with cards nobody asked for.
 *
 * With Career picked in onboarding (`career`, its setup's answers) and Applications on, Recruiting
 * follows a rule of its own instead (arrangeRecruiting): its own cards for a focused job search, one
 * compact group for a broad dashboard (careerFocused).
 *
 * Only groups still exactly as seeding made them (a seed's name, its members or fewer) are touched:
 * a group the user made or renamed is theirs. `canHave` is whether the account has a card at all
 * (owner-only and feature-off ones are out).
 */
export function initialArrangement(draft: DashboardDraft, among: readonly string[], canHave: (card: string) => boolean, customJournalIds: readonly string[] = [], career: CareerSetup | null = null): DashboardDraft {
  // A section of Preparation the picker didn't offer (Behavioral, for anyone but the owner) is off:
  // it mustn't keep Preparation's card on a first dashboard.
  const archived = new Set([...draft.archived, ...SPECIALIST_TABS.filter((t) => !among.includes(t))]);
  const picks = among.filter((t) => !archived.has(t));
  // Each area of life turns on at most three trackers (INTENT_OPTIONS), so four
  // is one area of life plus one more; two answers (six) are already the "many trackers across
  // several areas" that groups are for.
  const few = picks.length <= 4;
  const shown = (card: string) => canHave(card) && groupCardShown(card, archived, true);
  const trackerOf = (card: string) => groupableCard(card)?.tab;
  const apart = (g: TrackerGroup) => {
    const on = g.memberIds.filter(shown);
    if (g.name === "Weight" && on.includes("weight") && on.includes("lifts")) return true;
    if (!few) return false;
    if (on.length === 1) return true;
    const trackers = new Set(on.map(trackerOf));
    return trackers.size > 1 && on.every((c) => picks.includes(trackerOf(c) ?? ""));
  };
  const recruiting = career && picks.includes("applications") ? draft.groups.find((g) => g.name === "Recruiting" && seeded(g)) : undefined;
  const arranged = draft.groups
    .filter((g) => g !== recruiting && seeded(g) && apart(g))
    .reduce((d, g) => ungroupDraftGroup(d, g.id, customJournalIds), draft);
  return recruiting && career
    ? arrangeRecruiting(arranged, recruiting, careerFocused(picks), shown, customJournalIds)
    : arranged;
}

function seeded(g: TrackerGroup): boolean {
  const seed = SEEDS.find((s) => s.name === g.name);
  return !!seed && g.memberIds.every((m) => seed.members.includes(m) || (!!seed.customJournals && !!customJournalOf(m)));
}
