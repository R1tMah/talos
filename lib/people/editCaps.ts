import type { Budget } from "@/lib/claude/Budget";
import { createClient } from "@/utils/supabase/client";
import type { Notice } from "./Notice";
import { parseCap } from "./parseCap";

/** Asks for a daily then a monthly Claude cap and saves both. Null when the owner cancels. */
export async function editCaps(userId: string, who: string, b: Budget): Promise<Notice | null> {
  const daily = window.prompt(`Daily Claude cap for ${who}, in dollars (blank for no cap):`, b.daily_cap == null ? "" : String(b.daily_cap));
  if (daily === null) return null;
  const monthly = window.prompt(`Monthly Claude cap for ${who}, in dollars (blank for no cap):`, b.monthly_cap == null ? "" : String(b.monthly_cap));
  if (monthly === null) return null;
  const d = parseCap(daily), m = parseCap(monthly);
  if (d === null || m === null) return { text: "A cap is a dollar amount, 0 or more, or blank for no cap.", ok: false };
  const { error } = await createClient().rpc("set_api_caps", { p_user: userId, p_daily: d === "none" ? null : d, p_monthly: m === "none" ? null : m });
  return error ? { text: `Couldn't save the caps: ${error.message}`, ok: false } : { text: "Caps saved.", ok: true };
}
