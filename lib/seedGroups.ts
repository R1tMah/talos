import { customJournalCard } from "./customJournalCard";
import { groupCardsIntoOrder } from "./groupCardsIntoOrder";
import { expandLegacyIds, expandLegacyOrder } from "./legacyCards";
import { removeFromOrder } from "./removeFromOrder";
import { sectionsWith } from "./sectionsWith";
import type { TrackerGroup } from "./trackerGroup";

/** Saved in the dashboard order once the old multi-tab screens have been turned into groups: never seeded twice. */
export const SEED_MARKER = "@seeded/v1";

/** The groups an account starts with: the old multi-tab screens, as ordinary custom groups. */
const SEEDS: { name: string; icon: string; members: readonly string[]; customJournals?: true }[] = [
  { name: "Weight", icon: "scale", members: ["weight", "lifts"] },
  { name: "Recruiting", icon: "briefcase", members: ["applications", "callbacks"] },
  { name: "Interviews", icon: "briefcase", members: ["leetcode", "sysdesign", "aiassisted", "behavioral"] },
  { name: "Resume", icon: "list", members: ["resume-base", "resume-bank", "resume-templates", "resume-files"] },
  { name: "Journals", icon: "book", members: ["personal", "journal", "content"], customJournals: true },
  { name: "Nutrition", icon: "utensils", members: ["nutrition", "meals", "foods"] },
  { name: "Recommendations", icon: "star", members: ["experiences", "experiences-done"] },
  { name: "Future Letters", icon: "mail", members: ["letters", "letters-opened"] },
  { name: "Portfolio", icon: "globe", members: ["portfolio", "portfolio-timeline", "portfolio-experience"] },
];

export interface SeedStep {
  /** A group to create, or an existing group whose old-card members were replaced by the new cards. */
  id: string;
  values: { name: string; icon: string; memberIds: string[]; rows: TrackerGroup["rows"] };
  /** The whole dashboard order once this step is saved. */
  order: string[];
}

/**
 * What the first Home load does for an account without the marker: every old multi-tab screen
 * becomes a group of its new cards, sitting where the old card sat, in that card's section.
 * The steps run in order, each one saving its group and the order together. `order` is what ends
 * up saved: the last step's order, or just the converted order when there is nothing to group.
 * It carries the marker, so only the last step (or the lone save) marks the account done, and a
 * run that stops midway is picked up again on the next load.
 *
 * `canHave` says whether this account has a card at all (owner-only and feature-off cards are
 * out; archived ones stay in, so restoring one puts it back in its group). A group of fewer
 * than two cards isn't made. A card already inside a group stays there, which is what makes a
 * second run (another device, or a retry) leave things alone.
 *
 * Groups made before the split whose members include an old card (Recruiting, Journals…) get
 * that card's new ones instead.
 */
export function seedPlan({ order, groups, customJournalIds, canHave, newId }: {
  order: string[];
  groups: TrackerGroup[];
  customJournalIds: string[];
  canHave: (card: string) => boolean;
  newId: () => string;
}): { steps: SeedStep[]; order: string[] } {
  let current = expandLegacyOrder(order, customJournalIds).filter((id) => id !== SEED_MARKER);
  let all = groups;
  const steps: SeedStep[] = [];

  for (const g of groups) {
    const expanded = expandLegacyIds(g.memberIds, customJournalIds);
    if (expanded.length === g.memberIds.length && expanded.every((m, i) => m === g.memberIds[i])) continue;
    const taken = new Set(all.filter((o) => o.id !== g.id).flatMap((o) => o.memberIds));
    const memberIds = expanded.filter((m) => !taken.has(m));
    const rows = Object.fromEntries(Object.entries(g.rows).filter(([card]) => memberIds.includes(card)));
    current = removeFromOrder(current, memberIds.filter((m) => !g.memberIds.includes(m)));
    all = all.map((o) => (o.id === g.id ? { ...o, memberIds, rows } : o));
    steps.push({ id: g.id, values: { name: g.name, icon: g.icon, memberIds, rows }, order: current });
  }

  for (const seed of SEEDS) {
    const wanted = seed.customJournals ? [...seed.members, ...customJournalIds.map(customJournalCard)] : seed.members;
    const inGroups = new Set(all.flatMap((g) => g.memberIds));
    const memberIds = wanted.filter((m) => canHave(m) && !inGroups.has(m));
    if (memberIds.length < 2) continue;
    const id = newId();
    const sections = sectionsWith(current, all, customJournalIds);
    const main = sections.main.includes(memberIds[0]);
    current = groupCardsIntoOrder(current, id, memberIds, main ? "main" : "once", main ? sections.main : sections.once);
    all = [...all, { id, name: seed.name, icon: seed.icon, memberIds, rows: {} }];
    steps.push({ id, values: { name: seed.name, icon: seed.icon, memberIds, rows: {} }, order: current });
  }

  const final = [...current, SEED_MARKER];
  if (steps.length) steps[steps.length - 1].order = final;
  return { steps, order: final };
}
