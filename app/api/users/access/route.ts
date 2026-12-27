import { NextResponse } from "next/server";
import { changeAccess } from "@/lib/access/changeAccess";
import { ownerDb } from "@/lib/access/ownerDb";
import { createAdminClient } from "@/utils/supabase/admin";

// A ban long enough to mean "until re-enabled"; "none" lifts it.
const FOREVER = "876000h";

/** Settings > People: Revoke tokens, Disable or Re-enable a user. Owner only. */
export async function POST(req: Request) {
  const owner = await ownerDb();
  if (owner instanceof NextResponse) return owner;
  const body = await req.json().catch(() => null);
  const out = await changeAccess(owner.db, owner.userId, body, async (userId, banned) => {
    const admin = createAdminClient();
    if (!admin) return "SUPABASE_SECRET_KEY is not set";
    const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: banned ? FOREVER : "none" });
    return error ? error.message : null;
  });
  return NextResponse.json(out.body, { status: out.status });
}
