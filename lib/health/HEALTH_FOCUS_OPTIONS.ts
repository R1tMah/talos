import type { GroupIconName } from "@/lib/groupIconNames";
import type { HealthFocus } from "./HealthFocus";

/** Health setup's "What do you want to track?" answers, in the order shown. */
export const HEALTH_FOCUS_OPTIONS: { key: HealthFocus; label: string; icon: GroupIconName; description: string }[] = [
  { key: "weight", icon: "scale", label: "Weight management", description: "Pick a direction for your weight, or just watch it. Uses Weight." },
  { key: "strength", icon: "dumbbell", label: "Strength", description: "Your lifts over time. Uses Lifts." },
  { key: "activity", icon: "run", label: "Activity", description: "Your runs and how far you go. Uses Runs." },
  { key: "nutrition", icon: "utensils", label: "Nutrition", description: "Daily calorie and protein targets. Uses Nutrition." },
  { key: "general", icon: "grid", label: "General health", description: "A bit of everything, no targets to set. Uses the trackers you picked." },
  { key: "logging", icon: "list", label: "Logging only", description: "Just record things. No targets or settings." },
];
