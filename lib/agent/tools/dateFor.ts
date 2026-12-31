import { addDays } from "@/lib/date";
import type { ToolInput } from "./ToolInput";

export function dateFor(input: ToolInput, today: string) {
  const n = input.days_ago;
  return typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 60 ? addDays(today, -n) : today;
}
