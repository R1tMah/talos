import { NextResponse } from "next/server";
import { sessionUser } from "@/lib/agent/server";
import { clearDeletedLetterPictures, removeLetterPictures } from "@/lib/letterPictures";
import { createAdminClient } from "@/utils/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Deletes a future letter and its pictures, as the signed-in user.
 *
 * { id } deletes the letter (through the user's own session, so the database's rules
 * apply). The database records the deletion (future_letter_ids); this letter's pictures
 * are then removed (any left from earlier deletions go on the tick). If that fails, the letter
 * is still deleted ({ pending: true }); its pictures stay unreadable (its id can never be
 * used again) and the 15-minute tick retries them.
 *
 * { id, discard: true } is the cleanup after a seal that failed: it removes the pictures in
 * the user's own folder for that id, only when no letter has (or had) that id, and never
 * deletes a letter (an insert that did go through, with its reply lost, stays).
 *
 * The pictures go through the service role because the user can't remove a sealed
 * letter's pictures directly: the Storage API's remove needs SELECT on them, and that's
 * exactly what stays shut until the letter opens (migration 20261127100000). Nothing is
 * ever read or returned here.
 */
export async function POST(req: Request) {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { db } = s;
  const { id, discard } = (await req.json().catch(() => ({}))) as { id?: unknown; discard?: unknown };
  if (typeof id !== "string" || !UUID.test(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });

  if (discard === true) {
    const used = await admin.from("future_letter_ids").select("id").eq("id", id).maybeSingle();
    if (used.error) return NextResponse.json({ error: "couldn't check the letter" }, { status: 500 });
    // A letter was sealed with this id after all (or was, and was deleted: the sweep has it).
    if (used.data) return NextResponse.json({ removed: 0, kept: true });
    try {
      return NextResponse.json({ removed: await removeLetterPictures(admin, `${s.userId}/${id}`) });
    } catch {
      return NextResponse.json({ error: "couldn't remove the pictures" }, { status: 500 });
    }
  }

  // The delete's own reply says whether it happened (no second read that could fail after it did).
  const del = await db.from("future_letters").delete().eq("id", id).select("id");
  if (del.error) return NextResponse.json({ error: "couldn't delete the letter" }, { status: 500 });
  // This letter's pictures only; any left from earlier deletions go on the 15-minute tick.
  const pending = !(await clearDeletedLetterPictures(admin, id).catch(() => false));
  return NextResponse.json({ deleted: del.data.length > 0, pending });
}
