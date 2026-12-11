import { NextResponse } from "next/server";
import { accountDeleteSteps } from "@/lib/account/accountDeleteSteps";
import { deleteAccount } from "@/lib/account/deleteAccount";
import { sessionUser } from "@/lib/agent/server";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Deletes the signed-in user's account: their rows, files, Google and Plaid grants, and the
 * sign-in. The body must say {"confirm": "DELETE"}, as typed in the sheet, so nothing deletes
 * an account by posting here by accident.
 */
export async function POST(req: Request) {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ status: "failed", detail: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { confirm?: unknown };
  if (body.confirm !== "DELETE") return NextResponse.json({ status: "failed", detail: "Type DELETE to confirm." }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ status: "failed", detail: "Nothing was deleted: the server isn't set up for this." }, { status: 500 });

  const r = await deleteAccount(s.userId, accountDeleteSteps(admin));
  return NextResponse.json(r, { status: r.status === "deleted" ? 200 : r.status === "refused" ? 403 : 500 });
}
