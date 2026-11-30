import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/agent/server";
import { removeLetterPictures } from "@/lib/letterPictures";
import { createAdminClient } from "@/utils/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Deletes a future letter and its pictures, as the owner.
 *
 * { id } deletes the letter (through the owner's own session, so the database's rules
 * apply) and then every picture in its folder. { id, discard: true } is the cleanup after
 * a seal that failed: it removes the folder's pictures only when no letter has that id,
 * and never deletes a letter (an insert that did go through, with its reply lost, stays).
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

  if (discard !== true) {
    const del = await db.from("future_letters").delete().eq("id", id);
    if (del.error) return NextResponse.json({ error: "couldn't delete the letter" }, { status: 500 });
  }
  const left = await admin.from("future_letters").select("id").eq("id", id).maybeSingle();
  if (left.error) return NextResponse.json({ error: "couldn't check the letter" }, { status: 500 });
  if (left.data) {
    return discard === true
      ? NextResponse.json({ removed: 0, kept: "the letter exists" })
      : NextResponse.json({ error: "couldn't delete the letter" }, { status: 500 });
  }
  try {
    return NextResponse.json({ removed: await removeLetterPictures(admin, id) });
  } catch {
    // The letter is gone either way; its pictures stay until a retry.
    return NextResponse.json({ error: "the letter is deleted, but its pictures couldn't be removed" }, { status: 500 });
  }
}
