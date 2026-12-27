import { createClient } from "@/utils/supabase/client";
import type { Notice } from "./Notice";

/**
 * Turns a user's AI on or off (account_access.ai_enabled): off, Talos makes no Claude call for
 * them. Turning it off asks first. Null when the owner cancels.
 */
export async function setUserAi(userId: string, who: string, on: boolean): Promise<Notice | null> {
  if (!on && !window.confirm(`Turn AI off for ${who}? Chat becomes Quick log (its rules only), and the connector, label scan and Inbox updates stop for them.`)) return null;
  const { error } = await createClient().rpc("set_user_ai", { p_user: userId, p_on: on });
  return error ? { text: `Couldn't change AI: ${error.message}`, ok: false } : { text: on ? `AI on for ${who}.` : `AI off for ${who}.`, ok: true };
}
