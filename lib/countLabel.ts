// No "use client": pure, so it's unit tested.

// Every counted noun a Home row's label (lib/useCardRows.ts, lib/examples/cardExamples.ts) starts
// its count with. Labels are written for the row, plural; only a group's big number needs "1 interview".
const SINGULAR: Record<string, string> = {
  applications: "application",
  interviews: "interview",
  assessments: "assessment",
  screens: "screen",
  opportunities: "opportunity",
  offers: "offer",
  entries: "entry",
  meals: "meal",
  foods: "food",
  runs: "run",
  days: "day",
  mocks: "mock",
  reminders: "reminder",
};

/**
 * A row's label as it reads after its value ("5 interviews held, all time"), lowercased, with
 * the counted noun made singular when the value is 1. The noun is the last listed word before any
 * number, so a custom journal called "Runs" says "1 runs entry".
 */
export function countLabel(label: string, value: unknown): string {
  const lower = label.toLowerCase();
  if (value !== 1) return lower;
  const words = lower.split(/(\W+)/);
  // A word after a number ("Applied, last 30 days") is that number's, not the value's.
  const end = words.findIndex((w) => /\d/.test(w));
  for (let i = (end === -1 ? words.length : end) - 1; i >= 0; i--) {
    const one = SINGULAR[words[i]];
    if (one) {
      words[i] = one;
      return words.join("");
    }
  }
  return lower;
}
