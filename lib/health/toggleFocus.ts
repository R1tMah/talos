import type { HealthFocus } from "./HealthFocus";

/** Taps an answer to "What do you want to track?": "Logging only" clears the others, and any other clears it. */
export function toggleFocus(picked: readonly HealthFocus[], key: HealthFocus): HealthFocus[] {
  if (picked.includes(key)) return picked.filter((k) => k !== key);
  if (key === "logging") return ["logging"];
  return [...picked.filter((k) => k !== "logging"), key];
}
