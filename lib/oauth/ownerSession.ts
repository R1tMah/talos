import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export type OwnerSession = { status: "signed_out" } | { status: "not_owner" } | { status: "owner"; userId: string };

/** Who is signed in to TALOS in this browser: no one, someone who isn't the owner (is_owner()), or the owner. */
export async function ownerSession(): Promise<OwnerSession> {
  const db = createClient(await cookies());
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return { status: "signed_out" };
  const { data: owner, error } = await db.rpc("is_owner");
  return owner && !error ? { status: "owner", userId } : { status: "not_owner" };
}
