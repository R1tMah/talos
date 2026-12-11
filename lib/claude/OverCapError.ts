import type { Budget } from "./Budget";

/**
 * A Claude call refused because the user reached their daily or monthly cap. Routes answer it
 * with 429 and `message`; crons skip the user.
 */
export class OverCapError extends Error {
  readonly status = 429;
  readonly period: "day" | "month";
  readonly resetsAt: string;

  constructor(b: Budget, period: "day" | "month") {
    const cap = period === "day" ? b.daily_cap : b.monthly_cap;
    const at = new Date(period === "day" ? b.day_end : b.month_end);
    const when = period === "day"
      ? `at ${at.toLocaleTimeString("en-US", { timeZone: b.timezone, hour: "numeric", minute: "2-digit" })}`
      : `on ${at.toLocaleDateString("en-US", { timeZone: b.timezone, month: "long", day: "numeric" })}`;
    super(`You've reached your ${period === "day" ? "daily" : "monthly"} limit for Claude features ($${(cap ?? 0).toFixed(2)}). It resets ${when}.`);
    this.name = "OverCapError";
    this.period = period;
    this.resetsAt = at.toISOString();
  }
}
