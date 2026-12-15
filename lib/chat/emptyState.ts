export interface EmptyStatePill {
  text: string;
  label: string;
}

export interface EmptyStateInput {
  archivedTabs: ReadonlySet<string>;
  aiOff: boolean;
  isNewUser: boolean;
  hasPlaid: boolean;
  savedMeals: readonly { name: string }[];
  customJournals: readonly { name: string }[];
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
 * unarchived tabs, Plaid access, AI kill switch, onboarding state, saved meals, and journals.
 */
export function emptyState(input: EmptyStateInput): EmptyStateResult {
  const { archivedTabs, aiOff, isNewUser, hasPlaid, savedMeals, customJournals } = input;
  const hasWeight = !archivedTabs.has("weight");
  const hasNutrition = !archivedTabs.has("nutrition");
  const hasApps = !archivedTabs.has("applications");
  const hasCallbacks = !archivedTabs.has("callbacks");
  const hasLeetCode = !archivedTabs.has("leetcode");
  const hasPersonal = !archivedTabs.has("personal");
  const hasRecs = !archivedTabs.has("experiences");
  const hasRuns = !archivedTabs.has("runs");

  const journalPill: EmptyStatePill | null = hasPersonal
    ? { text: "journal: ", label: aiOff ? "Personal journal" : "Journal" }
    : customJournals[0]?.name.trim()
      ? { text: `${customJournals[0].name.trim()}: `, label: customJournals[0].name.trim() }
      : null;

  if (aiOff) {
    const pills: EmptyStatePill[] = [];
    if (hasWeight) pushUnique(pills, { text: "168.4", label: "Weight" });
    if (hasNutrition) {
      for (const m of savedMeals.slice(0, 2)) {
        if (m.name.trim()) pushUnique(pills, { text: m.name.trim(), label: "Saved meal" });
      }
    }
    pushUnique(pills, journalPill);
    pushUnique(pills, { text: "today", label: "Today's totals" });

    return {
      heading: isNewUser ? "Quick log" : undefined,
      subtext: isNewUser ? "Type a weigh-in, a saved meal name, or a prefixed note. Use + in any tab for everything else." : undefined,
      placeholder: "168.4, a saved meal, or journal: ...",
      pills,
    };
  }

  const placeholder = hasNutrition
    ? "Log weight, food, or a note..."
    : hasApps || hasCallbacks
      ? "Log weight, an application, or a note..."
      : "Log weight, a reminder, or a note...";

  const nonFoodTabPills: EmptyStatePill[] = [];
  if (hasWeight) nonFoodTabPills.push({ text: "168.4", label: "Weigh-in" });
  if (hasApps) nonFoodTabPills.push({ text: "applied to Stripe", label: "Application" });
  if (hasLeetCode) nonFoodTabPills.push({ text: "two sum 15 min solved", label: "LeetCode" });
  if (journalPill) nonFoodTabPills.push(journalPill);
  if (hasRecs) nonFoodTabPills.push({ text: "add Atomic Habits to books", label: "Recommendation" });
  if (hasPlaid) nonFoodTabPills.push({ text: "$14.50 lunch", label: "Spending" });

  const pills: EmptyStatePill[] = [];

  if (!isNewUser) {
    if (hasNutrition) {
      for (const m of savedMeals.slice(0, 2)) {
        if (m.name.trim()) pushUnique(pills, { text: m.name.trim(), label: "Saved meal" });
      }
    }
    const anyDailyTracker =
      hasWeight || hasNutrition || hasRuns || hasApps || hasCallbacks || hasLeetCode || hasPersonal || hasRecs || hasPlaid || customJournals.length > 0;
    if (anyDailyTracker) pushUnique(pills, { text: "today", label: "Today's totals" });
    for (const p of nonFoodTabPills) pushUnique(pills, p);
    if (hasNutrition && savedMeals.length === 0) {
      pushUnique(pills, { text: "chipotle chicken bowl", label: "Estimate" });
    }
    pushUnique(pills, { text: "remind me to call dentist tomorrow", label: "Reminder" });
    return { placeholder, pills };
  }

  // New user (AI on): pick at most 1 pill per active tab first (putting Nutrition right after Weight).
  if (hasWeight) pushUnique(pills, { text: "168.4", label: "Weigh-in" });
  if (hasNutrition) pushUnique(pills, { text: "chipotle chicken bowl", label: "Estimate" });
  for (const p of nonFoodTabPills) {
    if (p.label !== "Weigh-in") pushUnique(pills, p);
  }
  // Allow a second Nutrition pill (exact + estimate) when fewer than 3 other candidate tabs are active.
  const otherActiveCount = nonFoodTabPills.length;
  if (hasNutrition && otherActiveCount < 3) {
    pushUnique(pills, { text: "2 eggs 140 cal 12g protein", label: "Exact food" });
  }
  pushUnique(pills, { text: "today", label: "Today's totals" });
  pushUnique(pills, { text: "remind me to call dentist tomorrow", label: "Reminder" });

  return {
    heading: "Tell TALOS what happened",
    subtext: hasNutrition
      ? "Not a search bar—type a number, meal, or note. No calories? TALOS will suggest an estimate range."
      : "Not a search bar—just type what you want to log.",
    placeholder,
    pills,
  };
}
