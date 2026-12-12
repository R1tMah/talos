import type { ActivityLevel } from "./activityLevels";
import type { BodyStats } from "./maintenanceCalories";

export interface BodyStatsForm {
  heightFt: string;
  heightIn: string;
  weightLb: string;
  age: string;
  sex: BodyStats["sex"] | "";
  activity: ActivityLevel | "";
}

const within = (v: string, min: number, max: number) => {
  const n = Number(v);
  return v.trim() !== "" && Number.isFinite(n) && n >= min && n <= max ? n : null;
};

/** The calculator's typed answers as stats, or null until every one is filled in and plausible. */
export function bodyStatsFrom(f: BodyStatsForm): BodyStats | null {
  const heightFt = within(f.heightFt, 3, 8);
  const heightIn = f.heightIn.trim() === "" ? 0 : within(f.heightIn, 0, 11.99);
  const weightLb = within(f.weightLb, 60, 700);
  const age = within(f.age, 13, 110);
  if (heightFt === null || heightIn === null || weightLb === null || age === null || !f.sex || !f.activity) return null;
  return { heightFt, heightIn, weightLb, age, sex: f.sex, activity: f.activity };
}
