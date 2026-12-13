import { describe, expect, it } from "vitest";
import { goalPlaceholders } from "@/lib/onboarding/goalPlaceholders";
import { goalsPlan } from "@/lib/onboarding/goalsPlan";
import { goalsProblem } from "@/lib/onboarding/goalsProblem";
import { MAX_GOALS } from "@/lib/onboarding/maxGoals";
import { planGoals } from "@/lib/onboarding/planGoals";
import { seasonWritten } from "@/lib/onboarding/seasonWritten";

const roundTrip = (goals: string[], opening = "") => planGoals(goalsPlan(goals, opening));

describe("the season's plan: opening note and goals", () => {
  it("gives back the opening note and every goal exactly, line breaks included", () => {
    const opening = "Dear future me,\n\nThis is the summer it clicks.\n  - no excuses\n- even this line";
    const goals = [
      "Lift 3x a week\nBecause last spring I felt strong.\n\n  Indented thought, kept.",
      "- Starts with a dash",
      "Apply to 5 jobs a week\n\n\nthree blank lines above",
    ];
    expect(roundTrip(goals, opening)).toEqual({ opening, goals });
  });

  it("reads a plan with no opening note as only goals", () => {
    expect(goalsPlan(["Read daily", "Walk"])).toBe("- Read daily\n- Walk");
    expect(roundTrip(["Read daily\nwhy: calm", "Walk"])).toEqual({ opening: "", goals: ["Read daily\nwhy: calm", "Walk"] });
  });

  it("keeps a note that ends in its own - list apart from the goals", () => {
    const opening = "Things I'm done with:\n- doomscrolling\n- skipping breakfast";
    expect(roundTrip(["Eat breakfast"], opening)).toEqual({ opening, goals: ["Eat breakfast"] });
  });

  it("still reads plans onboarding wrote before there was a note", () => {
    expect(planGoals("- Lose 10 lb\n  by cutting snacks\n  and walking\n- Bench 225")).toEqual({
      opening: "",
      goals: ["Lose 10 lb\nby cutting snacks\nand walking", "Bench 225"],
    });
  });

  it("gives a hand-written Long Term plan back whole, as the note", () => {
    const plan = "Fall 2025 goals:\n1. Get an internship\n   - apply to 100 places\n2. Run a half marathon\n\nNotes: stay sane.";
    expect(planGoals(plan)).toEqual({ opening: plan, goals: [] });
    expect(planGoals("")).toEqual({ opening: "", goals: [] });
  });

  it("refuses zero goals and more than seven, and counts only boxes with something in them", () => {
    expect(goalsProblem([])).toMatch(/at least one/);
    expect(goalsProblem(["", "  \n "])).toMatch(/at least one/);
    expect(goalsProblem(["Read"])).toBeNull();
    const seven = Array.from({ length: MAX_GOALS }, (_, i) => `Goal ${i + 1}`);
    expect(MAX_GOALS).toBe(7);
    expect(goalsProblem([...seven, ""])).toBeNull();
    expect(goalsProblem([...seven, "Goal 8"])).toMatch(/7 goals at most/);
  });

  it("logs how much was written, never the text", () => {
    const value = seasonWritten("  Secret note  ", ["Private goal\nwhy", "", "Another"]);
    expect(value).toEqual({ goals: 2, opening_note: true, characters: "Secret note".length + "Private goal\nwhy".length + "Another".length });
    expect(JSON.stringify(value)).not.toMatch(/Secret|Private|Another|why/);
    expect(seasonWritten(" \n", ["Read"]).opening_note).toBe(false);
  });

  it("picks goal placeholders from the intents, the original three with none", () => {
    expect(goalPlaceholders([]).slice(0, 3)).toEqual(["Log what I eat every day", "Apply to 5 jobs a week", "Journal for 10 minutes before bed"]);
    expect(goalPlaceholders(["nonsense"]).slice(0, 3)).toEqual(goalPlaceholders([]).slice(0, 3));
    const both = goalPlaceholders(["job", "journal"]);
    expect(both.slice(0, 2)).toEqual(["Apply to 5 jobs a week", "Journal for 10 minutes before bed"]);
    for (const intents of [[], ["shape"], ["shape", "job", "journal", "habits", "other"]]) {
      const p = goalPlaceholders(intents);
      expect(p).toHaveLength(MAX_GOALS);
      expect(new Set(p).size).toBe(MAX_GOALS);
    }
  });
});
