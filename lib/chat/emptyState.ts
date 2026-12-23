import type { ChatTab } from "@/lib/tabs";

export interface EmptyStatePill {
  text: string;
  label: string;
}

export interface EmptyStateInput {
  enabledTrackers: ReadonlySet<ChatTab>;
  aiOff: boolean;
  isNewUser: boolean;
  savedMeals: readonly { name: string }[];
  customJournals: readonly { name: string; lastUsed?: string }[];
  personalLastUsed?: string;
  messages?: Partial<Record<ChatTab, string>>;
}

export interface EmptyStateResult {
  heading?: string;
  subtext?: string;
  placeholder: string;
  pills: EmptyStatePill[];
}

const MAX_PILLS = 4;

function pushUnique(out: EmptyStatePill[], pill: EmptyStatePill | null) {
  if (!pill || out.length >= MAX_PILLS) return;
  const key = pill.text.trim().toLowerCase();
  if (out.some((p) => p.text.trim().toLowerCase() === key)) return;
  out.push(pill);
}

/**
 * Pure selector for the empty Chat screen and its input placeholder. Tailored to the user's
 * enabled trackers, AI kill switch, onboarding state, saved meals, and journals.
 */
export function emptyState(input: EmptyStateInput): EmptyStateResult {
  const { enabledTrackers, aiOff, isNewUser, savedMeals, customJournals, personalLastUsed, messages = {} } = input;
  const hasWeight = enabledTrackers.has("weight");
  const hasNutrition = enabledTrackers.has("nutrition");
  const hasSpending = enabledTrackers.has("spending");
  // These are the trackers read by readTodayStatus, including in Quick log.
  const hasTotals = hasWeight || hasNutrition || hasSpending;
  const totalsPill = hasTotals ? { text: "today", label: "Today's totals" } : null;

  const custom = customJournals[0];
  const usePersonal = enabledTrackers.has("personal") &&
    (!custom?.lastUsed || Date.parse(personalLastUsed ?? "1970-01-01") >= Date.parse(custom.lastUsed));
  const journalPill: EmptyStatePill | null = usePersonal
    ? { text: "personal journal: ", label: "Personal Journal" }
    : custom?.name.trim()
      ? { text: `${custom.name.trim()}: `, label: custom.name.trim() }
      : null;

  const placeholder = "Type an entry…";
  const subtext = "Chat entries appear in the matching tracker. You can also add an entry manually in each tracker.";

  if (aiOff) {
    const pills: EmptyStatePill[] = [];
    if (hasWeight) pushUnique(pills, { text: messages.weight ?? "168.4", label: "Weight" });
    if (hasNutrition) {
      for (const m of savedMeals.slice(0, 2)) {
        if (m.name.trim()) pushUnique(pills, { text: m.name.trim(), label: "Saved meal" });
      }
    }
    pushUnique(pills, journalPill);
    pushUnique(pills, totalsPill);

    return {
      heading: isNewUser ? "Quick log" : undefined,
      subtext: "Quick log saves to the matching tracker without AI. You can also add an entry manually in each tracker.",
      placeholder,
      pills,
    };
  }

  const nonFoodTabPills: EmptyStatePill[] = [];
  if (hasWeight) nonFoodTabPills.push({ text: messages.weight ?? "168.4", label: "Weigh-in" });
  if (enabledTrackers.has("applications")) nonFoodTabPills.push({ text: messages.applications ?? "applied to Stripe", label: "Application" });
  if (enabledTrackers.has("leetcode")) nonFoodTabPills.push({ text: messages.leetcode ?? "two sum 15 min solved", label: "LeetCode" });
  if (journalPill) nonFoodTabPills.push(journalPill);
  if (enabledTrackers.has("experiences")) nonFoodTabPills.push({ text: messages.experiences ?? "add Atomic Habits to books", label: "Recommendation" });
  if (hasSpending) nonFoodTabPills.push({ text: messages.spending ?? "$14.50 lunch", label: "Spending" });

  const pills: EmptyStatePill[] = [];

  if (!isNewUser) {
    if (hasNutrition) {
      for (const m of savedMeals.slice(0, 2)) {
        if (m.name.trim()) pushUnique(pills, { text: m.name.trim(), label: "Saved meal" });
      }
    }
    pushUnique(pills, totalsPill);
    for (const p of nonFoodTabPills) pushUnique(pills, p);
    if (hasNutrition && savedMeals.length === 0) {
      pushUnique(pills, { text: messages.nutrition ?? "chipotle chicken bowl", label: messages.nutrition ? "Food" : "Estimate" });
    }
    return { subtext, placeholder, pills };
  }

  // New user (AI on): pick at most 1 pill per active tab first (putting Nutrition right after Weight).
  if (hasWeight) pushUnique(pills, { text: messages.weight ?? "168.4", label: "Weigh-in" });
  if (hasNutrition) pushUnique(pills, { text: messages.nutrition ?? "chipotle chicken bowl", label: messages.nutrition ? "Food" : "Estimate" });
  for (const p of nonFoodTabPills) {
    if (p.label !== "Weigh-in") pushUnique(pills, p);
  }
  // Allow a second Nutrition pill (exact + estimate) when fewer than 3 other candidate tabs are active.
  const otherActiveCount = nonFoodTabPills.length;
  if (hasNutrition && otherActiveCount < 3) {
    pushUnique(pills, { text: "2 eggs 140 cal 12g protein", label: "Exact food" });
  }
  pushUnique(pills, totalsPill);

  return {
    heading: "Log an entry with Chat",
    subtext: hasNutrition ? `${subtext} You can review and confirm food estimates before saving.` : subtext,
    placeholder,
    pills,
  };
}
