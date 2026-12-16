import type { PushPayload } from "./types";

/** The once-a-day nudge, on a day with nothing logged by the user's chosen hour. */
export const nudgePayload = (): PushPayload => ({
  title: "Nothing logged yet today",
  body: "One thing is enough: a meal, your weight, a problem you solved.",
  tag: "nudge",
  url: "/chat",
});
