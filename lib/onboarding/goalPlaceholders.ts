import { MAX_GOALS } from "./maxGoals";

// Things to do, not results to reach: a habit can be logged every day, a result only at the end.
const BY_INTENT: Record<string, string[]> = {
  shape: ["Log what I eat every day", "Lift three times a week", "Weigh in every morning"],
  job: ["Apply to 5 jobs a week", "Practice for interviews twice a week", "Reach out to one person a week"],
  journal: ["Journal for 10 minutes before bed", "Write down one thing that went well each day"],
  habits: ["Be in bed by 11 on weeknights", "Walk 8,000 steps a day", "Read 20 pages a day"],
  other: ["Spend an hour a week on the thing I keep putting off", "Read 20 pages a day"],
};
const DEFAULT = ["Log what I eat every day", "Apply to 5 jobs a week", "Journal for 10 minutes before bed"];
const FILL = ["Read 20 pages a day", "Walk 8,000 steps a day", "Be in bed by 11 on weeknights", "Call home once a week"];

/**
 * A placeholder for each goal box, from what the user said they're here for: each intent's
 * first idea, then each one's second, and so on, so the first boxes cover every intent. With
 * no intents (or none known) it's the original three. Every box up to MAX_GOALS gets one.
 */
export function goalPlaceholders(intents: string[]): string[] {
  const lists = intents.map((i) => BY_INTENT[i]).filter(Boolean);
  const picked: string[] = [];
  for (let round = 0; lists.some((l) => l[round]); round++) for (const l of lists) if (l[round]) picked.push(l[round]);
  const all = [...new Set([...(picked.length ? picked : DEFAULT), ...DEFAULT, ...FILL])];
  return all.slice(0, MAX_GOALS);
}
