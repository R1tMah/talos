import type { ChatCard } from "./cards";
import type { Ctx } from "./tools/Ctx";
import type { ChatTab } from "@/lib/tabs";

/**
 * Quick log's one reply to a message its rules can't settle, for a user whose AI is off: nothing
 * is saved or guessed, and the card points to the + form. Counted as an onboarding event with
 * the tab only, never the message. A failed count doesn't hold up the reply.
 */
export async function quickLogRedirect(db: Ctx["db"], tab: ChatTab | null): Promise<ChatCard> {
  try {
    const { error } = await db.rpc("log_onboarding_event", { p_name: "quick_log_redirect", p_value: { tab } });
    if (error) console.error(`[quick log] redirect not counted: ${error.message}`);
  } catch (e) {
    console.error(`[quick log] redirect not counted: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
  }
  return tab ? { kind: "quick_log", tab } : { kind: "quick_log" };
}
