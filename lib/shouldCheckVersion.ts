/** Throttle version checks on app resume and skip local builds with no commit SHA. */
export function shouldCheckVersion(
  commitSha: string,
  visibilityState: string,
  lastCheckedAt: number | null,
  now: number,
  intervalMs = 5 * 60 * 1000,
): boolean {
  if (!commitSha || visibilityState !== "visible") return false;
  if (lastCheckedAt === null) return true;
  return now - lastCheckedAt >= intervalMs;
}
