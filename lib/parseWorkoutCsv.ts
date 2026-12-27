import { parseHevy } from "./hevy";
import { parseLiftoff, type ParseResult } from "./liftoff";
import { workoutCsvFormat } from "./workoutCsvFormat";

export interface WorkoutCsv extends ParseResult {
  app: "Liftoff" | "Hevy" | null;
  converted: { kg: boolean; km: boolean };
}

/** A Liftoff or Hevy export, parsed by whichever app's header it starts with. */
export function parseWorkoutCsv(text: string): WorkoutCsv {
  const app = workoutCsvFormat(text);
  if (app === "Hevy") return { app, ...parseHevy(text) };
  if (app === "Liftoff") return { app, ...parseLiftoff(text), converted: { kg: false, km: false } };
  return {
    app,
    sets: [],
    errors: ["The first line isn't a Liftoff or Hevy header. Export your workouts as CSV from either app and paste the whole file."],
    converted: { kg: false, km: false },
  };
}
