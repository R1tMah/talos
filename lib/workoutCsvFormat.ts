import { isHevyCsv } from "./hevy";
import { isLiftoffCsv } from "./liftoff";

/** Which app exported this text, told by its header line; null when it's neither (an ordinary message). */
export function workoutCsvFormat(text: string): "Liftoff" | "Hevy" | null {
  if (isLiftoffCsv(text)) return "Liftoff";
  if (isHevyCsv(text)) return "Hevy";
  return null;
}
