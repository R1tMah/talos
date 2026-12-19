// 4C stub: 4c-health-settings owns this file. Drop this copy at merge and keep theirs.
import type { HealthFocus } from "./HealthFocus";

export const HEALTH_FOCUS_OPTIONS: { key: HealthFocus; label: string; description: string }[] = [
  { key: "weight", label: "Weight", description: "Log your weight and see the trend." },
  { key: "nutrition", label: "Nutrition", description: "Calories and protein against daily targets." },
  { key: "strength", label: "Strength", description: "Lifts and sets." },
  { key: "activity", label: "Activity", description: "Runs and other exercise." },
  { key: "general", label: "General health", description: "A bit of everything." },
  { key: "logging", label: "Logging only", description: "Keep a record, with no targets." },
];
