// No "use client": pure, so it's unit tested.

import type { Connection } from "../finances";
import { plaidProblem } from "../plaidProblem";

/**
 * Finances' Connections fold: "PNC Checking · Connected", or the first problem ("PNC Checking ·
 * Sign in again"), which also opens it, since only the owner can fix that. `labels` names a bank
 * whose institution Plaid didn't give.
 */
export function connectionsFold(connections: readonly Connection[], labels: Partial<Record<Connection["kind"], string>>) {
  if (!connections.length) return { summary: "Not connected", open: false };
  const name = (c: Connection) => c.institution ?? labels[c.kind] ?? "Bank";
  const bad = connections.find((c) => plaidProblem[c.status]);
  if (bad) return { summary: `${name(bad)} · ${plaidProblem[bad.status]}`, open: true };
  return { summary: `${[...new Set(connections.map(name))].join(", ")} · Connected`, open: false };
}
