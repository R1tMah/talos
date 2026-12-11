import { cookies } from "next/headers";
import { accountAccess } from "@/lib/access/accountAccess";
import { createClient } from "@/utils/supabase/server";

export type ConnectSession = { status: "signed_out" } | { status: "disabled" } | { status: "signed_in"; userId: string; email: string | null };

/**
 * Who is signed in to TALOS in this browser, for connecting an app to their account. A disabled
 * account's session stays valid until it expires, so account_access is read too; an unreadable
 * row counts as disabled (accountAccess lets the owner through regardless).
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
  const email = data.claims.email;
  return { status: "signed_in", userId, email: typeof email === "string" && email ? email : null };
}
