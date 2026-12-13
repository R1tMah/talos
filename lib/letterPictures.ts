// Future Letters' pictures, server side, with the service-role client (it bypasses the
// bucket's policies, so these only run from route handlers that have already decided the
// letter may be emailed or removed). The browser can never read a sealed letter's
// pictures: migration 20261127100000.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { InlineImage } from "@/lib/email/InlineImage";
import { LETTER_PICTURES_BUCKET, letterParts, ownPicture } from "@/lib/letters";

type Admin = SupabaseClient<Database>;

/** Gmail takes up to 35 MB a message; base64 adds a third, so the pictures stop well short. */
const EMAIL_PICTURE_BUDGET = 24 * 1024 * 1024;

/**
 * An opened letter's pictures as inline email images, and which path each is attached as
 * (path -> Content-ID). Only the letter's own pictures are fetched: a marker naming another
 * letter's folder, or another user's, is never followed, so one letter can't pull out
 * another's sealed picture.
 * A picture that can't be downloaded, or doesn't fit, is left out (it reads "[picture
 * unavailable]" in the email). Never throws: the letter goes out either way.
 */
export async function letterEmailPictures(admin: Admin, letter: { id: string; user_id: string; body: string }) {
  const paths = [...new Set(letterParts(letter.body).flatMap((p) => (p.kind === "picture" && ownPicture(letter.id, p.path, letter.user_id) ? [p.path] : [])))];
  const inline: InlineImage[] = [];
  const cids = new Map<string, string>();
  let total = 0;
  for (const [i, path] of paths.entries()) {
    let bytes: Uint8Array;
    try {
      const { data, error } = await admin.storage.from(LETTER_PICTURES_BUCKET).download(path);
      if (error || !data) continue;
      bytes = new Uint8Array(await data.arrayBuffer());
    } catch {
      continue;
    }
    if (total + bytes.length > EMAIL_PICTURE_BUDGET) continue;
    total += bytes.length;
    const cid = `picture-${i + 1}@talos`;
    inline.push({ cid, contentType: "image/jpeg", filename: `picture-${i + 1}.jpg`, data: bytes });
    cids.set(path, cid);
  }
  return { inline, cids };
}

/**
 * Removes every picture in one folder: a letter's in a user's folder ("<user>/<letter>"), or
 * an old-path letter's ("<letter>"). Throws when the folder can't be listed or emptied.
 */
export async function removeLetterPictures(admin: Admin, folder: string): Promise<number> {
  const bucket = admin.storage.from(LETTER_PICTURES_BUCKET);
  let removed = 0;
  for (;;) {
    const { data, error } = await bucket.list(folder, { limit: 100 });
    if (error) throw new Error(`couldn't list pictures: ${error.message}`);
    const files = data.filter((f) => f.id != null).map((f) => `${folder}/${f.name}`);
    if (!files.length) return removed;
    const del = await bucket.remove(files);
    if (del.error) throw new Error(`couldn't remove pictures: ${del.error.message}`);
    if (!del.data.length) throw new Error("couldn't remove pictures"); // listed but not removed: don't loop
    removed += del.data.length;
  }
}

/**
 * Removes the pictures of deleted letters that still have them (the database records each
 * deletion, whichever way it was made). Returns the ids it couldn't finish; they're tried
 * again next time. At most `limit` letters per call.
 */
export async function sweepDeletedLetterPictures(admin: Admin, limit = 20): Promise<string[]> {
  const { data, error } = await admin.from("future_letter_ids").select("id")
    .not("deleted_at", "is", null).is("pictures_removed_at", null).order("deleted_at").limit(limit);
  if (error) throw new Error(`couldn't read deleted letters: ${error.message}`);
  const left: string[] = [];
  for (const { id } of data) if (!(await clearDeletedLetterPictures(admin, id).catch(() => false))) left.push(id);
  return left;
}

/**
 * One deleted letter's pictures: removed, and marked done. True when done. Only for an id
 * the database has recorded as deleted (its letter is gone and the id can't come back).
 */
export async function clearDeletedLetterPictures(admin: Admin, id: string): Promise<boolean> {
  const row = await admin.from("future_letter_ids").select("deleted_at, user_id").eq("id", id).maybeSingle();
  if (row.error || !row.data?.deleted_at) return false;
  await removeLetterPictures(admin, `${row.data.user_id}/${id}`);
  await removeLetterPictures(admin, id);
  const done = await admin.from("future_letter_ids").update({ pictures_removed_at: new Date().toISOString() }).eq("id", id);
  return !done.error;
}
