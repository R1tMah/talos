import type { OnboardingStep } from "./types";

/**
 * The step a signed-in user resumes at.
 *
 * - `saved`: the step recorded for them, or null if none ever was.
 * - `hasEntries`: whether they have any entry at all; null when that read failed.
 *
 * With nothing saved, anyone who already has entries is finished: that is how the owner,
 * whose data predates onboarding, is never routed into it. A failed read also counts as
 * finished, since sending an established user through signup steps is the worse mistake;
 * nothing is saved for it, so the next open checks again.
 */
export function resumeStep(saved: OnboardingStep | null, hasEntries: boolean | null): OnboardingStep {
  if (saved === "done" || saved === "first_log") return "done";
  if (saved === "season") return "tabs";
  if (saved && saved !== "install" && saved !== "signup") return saved;
  if (hasEntries !== false) return "done";
  return "intent";
}
