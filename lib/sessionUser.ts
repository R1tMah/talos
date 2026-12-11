import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

/**
 * Whoever is signed in, owner or not, with their own session client (RLS applies), or null
 * when no one is. For the few routes every beta user may call; owner-only ones use ownerDb().
 */
export async function sessionUser() {
  const db = createClient(await cookies());
  const { data } = await db.auth.getClaims();
  const c = data?.claims;
  if (!c?.sub) return null;
  const meta = (c.user_metadata ?? {}) as { full_name?: unknown; name?: unknown };
  const name = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null;
  return { db, userId: c.sub, email: typeof c.email === "string" ? c.email : null, name };
}
