import type { WeightDirection } from "./WeightDirection";

export interface CalorieGoal {
  calories: number;
  /** What the direction and pace asked for a day, before any floor: negative to lose. */
  change: number;
  /** The floor the goal stopped at, when losing would have gone under it. */
  floor: number | null;
}

/**
 * A daily calorie goal from maintenance, as MyFitnessPal works it out: about 3,500 kcal per lb,
 * so 500 a day for each lb a week. A loss stops at 1,200 for women and 1,500 for men, the least
 * MyFitnessPal recommends, but never above maintenance itself.
 */
export function calorieGoal(maintenance: number, sex: "male" | "female", direction: WeightDirection | null, pace: number | null): CalorieGoal {
  if ((direction !== "lose" && direction !== "gain") || !pace) return { calories: maintenance, change: 0, floor: null };
  const change = Math.round((direction === "lose" ? -500 : 500) * pace);
  const floor = Math.min(sex === "male" ? 1500 : 1200, maintenance);
  if (maintenance + change < floor) return { calories: floor, change, floor };
  return { calories: maintenance + change, change, floor: null };
}
