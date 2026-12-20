import type { HealthScreen } from "./HealthScreen";
import type { HealthSetup } from "./HealthSetup";

/**
 * The screen health setup opens on: an in-progress setup's own screen while that is still one
 * this user sees (the focus decides which settings are left), the last screen when Back comes
 * into a finished setup, and otherwise the first.
 */
export function resumeHealthScreen<Screen extends HealthScreen>(setup: HealthSetup, screens: readonly Screen[], fromAfter = false): Screen {
  if (setup.status === "in_progress") {
    const saved = screens.find((screen) => screen === setup.screen);
    if (saved) return saved;
  }
  if (fromAfter && setup.status === "done") return screens[screens.length - 1];
  return screens[0];
}
