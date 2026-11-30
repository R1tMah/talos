import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/agent/server";
import { removeLetterPictures, sweepDeletedLetterPictures } from "@/lib/letterPictures";
import { createAdminClient } from "@/utils/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Deletes a future letter and its pictures, as the owner.
 *
 * { id } deletes the letter (through the owner's own session, so the database's rules
 * apply). The database records the deletion (future_letter_ids), and the pictures of every
 * deleted letter still holding some are then removed, this one's included. If that part
 * fails, the letter is still deleted ({ pending: true }); its pictures stay unreadable (its
 * id can never be used again) and go on a later call or delivery tick.
 *
 * { id, discard: true } is the cleanup after a seal that failed: it removes the folder's
 * pictures only when no letter has (or had) that id, and never deletes a letter (an insert
 * that did go through, with its reply lost, stays).
 *
 * The pictures go through the service role because the owner can't remove a sealed
 * letter's pictures directly: the Storage API's remove needs SELECT on them, and that's
 * exactly what stays shut until the letter opens (migration 20261127100000). Nothing is
 * ever read or returned here.
 */
export async function POST(req: Request) {
  const db = await ownerDb();
  if (!db) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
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
      return NextResponse.json({ removed: await removeLetterPictures(admin, id) });
    } catch {
      return NextResponse.json({ error: "couldn't remove the pictures" }, { status: 500 });
    }
  }

  const del = await db.from("future_letters").delete().eq("id", id);
  if (del.error) return NextResponse.json({ error: "couldn't delete the letter" }, { status: 500 });
  const left = await admin.from("future_letters").select("id").eq("id", id).maybeSingle();
  if (left.error || left.data) return NextResponse.json({ error: "couldn't delete the letter" }, { status: 500 });
  try {
    const pending = await sweepDeletedLetterPictures(admin);
    return NextResponse.json({ deleted: true, pending: pending.includes(id) });
  } catch {
    return NextResponse.json({ deleted: true, pending: true });
  }
}
