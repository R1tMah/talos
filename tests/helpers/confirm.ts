// The connector's confirm rule (confirmGate in lib/connector/args.ts): a question ends with
// "[confirm_token …]", and a yes is confirmed true with that token passed back.

import type { ToolOutcome } from "@/lib/connector/types";

/** The confirm_token a needs_input question carries. Throws when there's none. */
export function tokenOf(o: ToolOutcome): string {
  const m = o.status === "needs_input" ? o.question.match(/\[confirm_token ([0-9a-f]+)\]$/) : null;
  if (!m) throw new Error(`expected a question with a confirm_token, got ${JSON.stringify(o)}`);
  return m[1];
}

/** The owner's yes to that question: the arguments to add to the same call. */
export const yes = (o: ToolOutcome) => ({ confirmed: true, confirm_token: tokenOf(o) });

/**
 * A call the owner says yes to: made without confirmed first and, when that asks a confirm
 * question, again with its token. Any other first outcome (saved, refused, a question without a
 * token) is returned as it is.
 */
export async function confirming(call: (input: Record<string, unknown>) => Promise<ToolOutcome>, input: Record<string, unknown>): Promise<ToolOutcome> {
  const { confirmed: _c, confirm_token: _t, ...rest } = input;
  const q = await call(rest);
  if (q.status !== "needs_input" || !/\[confirm_token [0-9a-f]+\]$/.test(q.question)) return q;
  return call({ ...rest, ...yes(q) });
}
