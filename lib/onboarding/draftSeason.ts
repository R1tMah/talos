import { seasonProblem } from "@/lib/seasons";
import { goalsPlan } from "./goalsPlan";
import { goalsProblem } from "./goalsProblem";
import { planGoals } from "./planGoals";
import type { SeasonDraft } from "./SeasonDraft";
import { seasonWritten } from "./seasonWritten";

/**
 * The season the form saves, or why it can't yet. The plan is kept as typed: only whitespace at
 * its ends goes. Intentions are optional, so an empty plan is fine; what's refused is no name,
 * an end before the start, or more goals than a season takes.
 */
export function draftSeason(d: SeasonDraft):
  | { problem: string }
  | { season: { name: string; plan: string; starts: string | null; ends: string | null }; goals: number; written: ReturnType<typeof seasonWritten> } {
  const problem = seasonProblem({ name: d.name, starts: d.starts, ends: d.ends });
  if (problem) return { problem };
  const season = (plan: string) => ({ name: d.name.trim(), plan, starts: d.starts || null, ends: d.ends || null });
  const { existing } = d;
  if (d.mode === "free") {
    const trimmed = d.freeText.trim();
    const plan = existing && trimmed === existing.plan.trim() ? existing.plan : trimmed;
    const parsed = planGoals(plan);
    return { season: season(plan), goals: parsed.goals.length, written: seasonWritten(parsed.opening, parsed.goals) };
  }
  const texts = d.goals.map((g) => g.text);
  const tooMany = texts.some((t) => t.trim()) ? goalsProblem(texts) : null;
  if (tooMany) return { problem: tooMany };
  // A plan that reads back as what's on screen is kept as it is, so opening a season written
  // another way (by hand, in Long Term) and pressing Continue doesn't reformat it.
  const built = goalsPlan(texts, d.opening);
  const was = existing && planGoals(existing.plan);
  const plan = was && goalsPlan(was.goals, was.opening) === built ? existing.plan : built;
  return { season: season(plan), goals: texts.filter((t) => t.trim()).length, written: seasonWritten(d.opening, texts) };
}
