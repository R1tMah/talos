import { fmtDuration } from "./duration";

// Soft range checks shared by the agent and (later) the manual forms. A value that
// trips one is never silently saved or rejected: the owner gets "are you sure?".
// Hard limits (negative values, bad enums) live in the database constraints.

export const LIMITS = {
  weightMin: 90,
  weightMax: 400,
  weightJump: 10, // lb from the previous weigh-in
  foodCalories: 3000,
  foodProtein: 300,
  foodEstimateMaxCalories: 10000,
  foodEstimateMaxProtein: 1000,
  leetcodeMinutes: 180,
  portions: 10,
  runMiles: 30,
  runPaceFast: 4 * 60, // seconds per mile
  runPaceSlow: 20 * 60,
};

export interface FoodEstimateRange {
  calories_low: unknown;
  calories_high: unknown;
  protein_low: unknown;
  protein_high: unknown;
}

/** Validates food estimate ranges for both Chat and MCP; returns an error message or null. */
export function foodEstimateError(r: FoodEstimateRange): string | null {
  const nums = [r.calories_low, r.calories_high, r.protein_low, r.protein_high];
  if (nums.some((v) => typeof v !== "number" || !Number.isFinite(v))) {
    return "An estimate needs calorie and protein ranges.";
  }
  const [cl, ch, pl, ph] = nums as number[];
  if (cl < 0 || ch < 0 || pl < 0 || ph < 0) return "Estimate ranges can't be negative.";
  if (cl > ch) return "Calorie low end must be at or below its high end.";
  if (pl > ph) return "Protein low end must be at or below its high end.";
  if (ch > LIMITS.foodEstimateMaxCalories) return `Calorie estimate can't exceed ${LIMITS.foodEstimateMaxCalories} cal.`;
  if (ph > LIMITS.foodEstimateMaxProtein) return `Protein estimate can't exceed ${LIMITS.foodEstimateMaxProtein} g.`;
  return null;
}

export function weightWarnings(lb: number, previous: number | null): string[] {
  const out: string[] = [];
  if (lb < LIMITS.weightMin || lb > LIMITS.weightMax) out.push(`${lb} lb is outside ${LIMITS.weightMin}–${LIMITS.weightMax} lb.`);
  else if (previous != null && Math.abs(lb - previous) > LIMITS.weightJump)
    out.push(`${lb} lb is ${Math.abs(lb - previous).toFixed(1)} lb from your last weigh-in (${previous} lb).`);
  return out;
}

export function foodWarnings(calories: number, protein: number): string[] {
  const out: string[] = [];
  if (calories > LIMITS.foodCalories) out.push(`${calories} cal is over ${LIMITS.foodCalories} for one entry.`);
  if (protein > LIMITS.foodProtein) out.push(`${protein} g protein is over ${LIMITS.foodProtein} g for one entry.`);
  return out;
}

export function portionWarnings(portions: number): string[] {
  return portions > LIMITS.portions ? [`${portions} portions is a lot for one entry.`] : [];
}

export function leetcodeWarnings(minutes: number | null): string[] {
  return minutes != null && minutes > LIMITS.leetcodeMinutes ? [`${minutes} minutes is over ${LIMITS.leetcodeMinutes}.`] : [];
}

export function runWarnings(miles: number, seconds: number): string[] {
  const out: string[] = [];
  if (miles > LIMITS.runMiles) out.push(`${miles} mi is over ${LIMITS.runMiles} mi for one run.`);
  const pace = seconds / miles;
  if (pace < LIMITS.runPaceFast || pace > LIMITS.runPaceSlow) out.push(`That's ${fmtDuration(pace)} per mile.`);
  return out;
}
