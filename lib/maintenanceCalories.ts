import { ACTIVITY_LEVELS, type ActivityLevel } from "./activityLevels";

export interface BodyStats {
  weightLb: number;
  heightFt: number;
  heightIn: number;
  age: number;
  sex: "male" | "female";
  activity: ActivityLevel;
}

/**
 * Calories a day to hold weight: Mifflin-St Jeor's resting rate times the activity factor,
 * rounded to a whole calorie. Takes pounds and feet + inches, which is how Talos logs and
 * how its users know their height; the formula itself is metric.
 */
export function maintenanceCalories(s: BodyStats): number {
  const kg = s.weightLb * 0.45359237;
  const cm = (s.heightFt * 12 + s.heightIn) * 2.54;
  const resting = 10 * kg + 6.25 * cm - 5 * s.age + (s.sex === "male" ? 5 : -161);
  return Math.round(resting * ACTIVITY_LEVELS.find((a) => a.key === s.activity)!.factor);
}
