import { cookies } from "next/headers";
import { accountAccess } from "@/lib/access/accountAccess";
import { aiEnabled } from "@/lib/access/aiEnabled";
import { createClient } from "@/utils/supabase/server";

export type ConnectSession = { status: "signed_out" } | { status: "disabled" } | { status: "ai_off" } | { status: "signed_in"; userId: string; email: string | null };

/**
 * Who is signed in to TALOS in this browser, for connecting an app to their account. A disabled
 * account's session stays valid until it expires, so account_access is read too; an unreadable
 * row counts as disabled (accountAccess lets the owner through regardless). A user whose AI the
 * owner switched off can't connect Claude or Gemini (lib/claude: no AI for them at all); an
 * unreadable flag counts as off.
 */
export async function connectSession(): Promise<ConnectSession> {
  const db = createClient(await cookies());
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return { status: "signed_out" };
  try {
    if ((await accountAccess(db, userId)).disabledAt) return { status: "disabled" };
  } catch (e) {
    console.error("connect session:", e instanceof Error ? e.message : e);
    return { status: "disabled" };
  }
  try {
    if (!(await aiEnabled(db, userId))) return { status: "ai_off" };
  } catch (e) {
    console.error("connect session:", e instanceof Error ? e.message : e);
    return { status: "ai_off" };
  }
  const email = data.claims.email;
  return { status: "signed_in", userId, email: typeof email === "string" && email ? email : null };
}
