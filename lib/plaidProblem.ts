// No "use client": pure, so it's unit tested.

import type { Connection } from "./finances";

/** What a connection that needs the owner says instead of when it last synced; null when it's fine. */
export const plaidProblem: Record<Connection["status"], string | null> = {
  ok: null,
  login_required: "Sign in again",
  pending_expiration: "Access expiring soon",
  error: "Sync failed",
};
