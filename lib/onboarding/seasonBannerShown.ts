import type { OnboardingState } from "./types";

export interface SeasonBannerInput {
  onboarding: Pick<OnboardingState, "step" | "firstLogAt" | "seasonBannerDismissed"> | null;
  /** Live (non-deleted) season count; null while loading or when the read failed. */
  seasonsCount: number | null;
  /** Archived tab keys; null until the first read succeeds. */
  archived: ReadonlySet<string> | null;
}

/**
 * Whether the TALOS page shows the "CREATE YOUR SEASON" banner: only once the user is past
 * their first log (firstLogAt set or step = "done"), has zero live seasons, has not dismissed
 * the banner, and has not archived Long Term. Returns false while any input is unresolved so
 * the banner never flashes in.
 */
export function seasonBannerShown({ onboarding, seasonsCount, archived }: SeasonBannerInput): boolean {
  if (!onboarding || seasonsCount !== 0 || archived === null) return false;
  if (onboarding.step === "install" || onboarding.step === "signup") return false;
  if (onboarding.seasonBannerDismissed || archived.has("longterm")) return false;
  return onboarding.firstLogAt !== null || onboarding.step === "done";
}
