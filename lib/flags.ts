// Feature flags. Each reads a NEXT_PUBLIC_ variable, inlined at build time, so
// flipping one on Vercel needs a redeploy. The second argument is what ships when
// the variable is unset. Values: on / off (also true / false, 1 / 0).
const flag = (v: string | undefined, fallback: boolean) =>
  v == null || v.trim() === "" ? fallback : ["on", "true", "1"].includes(v.trim().toLowerCase());

export const FLAGS = {
  get watchPolling() {
    return this.automaticRequests && flag(process.env.NEXT_PUBLIC_FLAG_WATCH_POLLING, false);
  },
  betaWatch: flag(process.env.NEXT_PUBLIC_FLAG_BETA_WATCH, false),
  get automaticRequests() {
    return flag(process.env.NEXT_PUBLIC_FLAG_AUTOMATIC_REQUESTS, process.env.NEXT_PUBLIC_ENV !== "staging");
  },
  /** Workout tab, Lifts progress page, Lifts card on Tabs, workout settings. Off for now. */
  workout: flag(process.env.NEXT_PUBLIC_FLAG_WORKOUT, false),
  /** Vanguard inside Finances (itself behind the Plaid switch): the total, holdings and its Plaid connection. Off for now. */
  vanguard: flag(process.env.NEXT_PUBLIC_FLAG_VANGUARD, false),
  /** Beta onboarding (install, signup, season, first log, nudge). Off until the multi-user backend is ready. */
  onboarding: flag(process.env.NEXT_PUBLIC_ONBOARDING, false),
};
