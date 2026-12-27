import { importSummary } from "./liftoff";
import type { WorkoutCsv } from "./parseWorkoutCsv";

/** importSummary, saying which app's export it read and what it converted: "Hevy export: 3 workouts, …. Weights converted from kg." */
export function workoutImportSummary(parsed: WorkoutCsv, replaced: number, fmtDay: (d: string) => string): ReturnType<typeof importSummary> {
  const sum = importSummary(parsed.sets, replaced, fmtDay);
  const converted = [parsed.converted.kg && "Weights converted from kg to lb.", parsed.converted.km && "Distances converted from km to miles."].filter(Boolean);
  return { ...sum, text: [`${parsed.app} export: ${sum.text}`, ...converted].join(" ") };
}
