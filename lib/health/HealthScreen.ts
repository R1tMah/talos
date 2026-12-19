import type { HealthPanel } from "./HealthPanel";

/** A screen of health setup: what it sets up, "What do you want to track?", then each setting. Stored (health_setup.screen). */
export type HealthScreen = "intro" | "focus" | HealthPanel;
