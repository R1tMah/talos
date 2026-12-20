import { fmtNum } from "@/lib/date";
import type { CalorieGoal } from "./calorieGoal";

const lb = (pace: number) => `${pace} lb a week`;

/** How a calorie goal was reached, in one plain line: "Maintenance 2,450 minus 500 a day for 1 lb a week." */
export function calorieGoalNote(maintenance: number, goal: CalorieGoal, pace: number | null): string {
  if (!goal.change || !pace) return `Maintenance ${fmtNum(maintenance)} a day.`;
  const how = `Maintenance ${fmtNum(maintenance)} ${goal.change < 0 ? "minus" : "plus"} ${fmtNum(Math.abs(goal.change))} a day for ${lb(pace)}`;
  if (goal.floor === null) return `${how}.`;
  if (goal.floor === maintenance) return `Maintenance ${fmtNum(maintenance)} is already under the usual minimum, so it stays at ${fmtNum(maintenance)}.`;
  return `${how} would be under ${fmtNum(goal.floor)}, so it stops at ${fmtNum(goal.floor)}.`;
}
