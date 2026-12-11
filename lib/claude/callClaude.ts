import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { assertUnderCap } from "./assertUnderCap";

type Reply = Pick<Anthropic.Message, "model" | "usage"> | Pick<Anthropic.Beta.BetaMessage, "model" | "usage">;

const clients = new Map<number, Anthropic>();

/**
 * The one way the app calls Claude, for the user `db` acts as (a session, userClient or
 * serviceClientFor): checks their spending cap, hands `call` the client, and records the reply's
 * tokens in api_usage under their id. Over the cap it throws OverCapError and Claude isn't
 * called. The check counts what's recorded so far, so a call that starts under the cap may end
 * over it; nothing is cut off mid-reply. `call` must return the final message (for a stream,
 * `finalMessage()`), since that's what carries the usage. Each call of a multi-turn exchange
 * goes through here on its own, so the cap is checked before every one.
 *
 * The budget read fails closed: if it can't be read, no call is made (it throws).
 */
export async function callClaude<T extends Reply>(db: SupabaseClient<Database>, timeout: number, call: (client: Anthropic) => Promise<T>): Promise<T> {
  const budget = await assertUnderCap(db);
  let client = clients.get(timeout);
  if (!client) clients.set(timeout, (client = new Anthropic({ timeout, maxRetries: 1 })));
  const reply = await call(client);
  try {
    const u = reply.usage;
    const { error } = await db.from("api_usage").insert({
      user_id: budget.user_id,
      model: reply.model,
      input_tokens: u.input_tokens ?? 0,
      output_tokens: u.output_tokens ?? 0,
      cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
      cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
    });
    if (error) console.error(`[claude] usage not recorded: ${error.message}`);
  } catch (e) {
    console.error(`[claude] usage not recorded: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
  }
  return reply;
}
