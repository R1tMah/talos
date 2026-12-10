"use client";

// Future Letters, read and written as the owner. The database won't hand a sealed
// letter's body to this role at all (migration 20261107110000): sealed letters are read
// as metadata only, and bodies come back only through opened_letters(). Their pictures
// are sealed the same way (20261127100000): this role can add them, and count a sealed
// letter's, but can read them only once the letter is open.

import { useCallback, useEffect, useState } from "react";
import { bindPictureMarkers, draftPictureNumbers, LETTER_PICTURES_BUCKET, picturePath } from "@/lib/letters";
import { createClient } from "@/utils/supabase/client";
import { sessionUserId } from "@/lib/sessionUserId";

export interface SealedLetter {
  id: string;
  createdAt: string;
  writtenAt: string;
  deliverAt: string;
  /** How many pictures it holds (counted in the database; the pictures stay unreadable). */
  pictures: number;
}

export interface OpenedLetter {
  id: string;
  writtenAt: string;
  openedAt: string;
  emailedAt: string | null;
  emailError: string | null;
  body: string;
}

/** A picture in the writer: its display number and the downscaled JPEG. */
export interface DraftPicture {
  n: number;
  blob: Blob;
  url: string; // object URL for the thumbnail
}

export function useLetters() {
  const [sealed, setSealed] = useState<SealedLetter[] | null>(null);
  const [opened, setOpened] = useState<OpenedLetter[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const db = createClient();
    // Opened first: it opens any letter that just came due, so it isn't also listed as sealed.
    const o = await db.rpc("opened_letters");
    // No body column here, on purpose.
    const [s, c] = await Promise.all([
      db.from("future_letters").select("id, created_at, written_at, deliver_at").is("opened_at", null).order("deliver_at"),
      db.rpc("letter_picture_counts"),
    ]);
    if (o.error || s.error) return setFailed(true);
    setFailed(false);
    // The counts are a nicety: without them a letter just shows no picture note.
    const counts = new Map((c.data ?? []).map((r) => [r.id, r.n]));
    setOpened(o.data.map((r) => ({
      id: r.id, writtenAt: r.written_at, openedAt: r.opened_at, emailedAt: r.emailed_at, emailError: r.email_error, body: r.body,
    })));
    setSealed(s.data.map((r) => ({
      id: r.id, createdAt: r.created_at, writtenAt: r.written_at, deliverAt: r.deliver_at, pictures: counts.get(r.id) ?? 0,
    })));
  }, []);

  useEffect(() => {
    load();
    // A letter that unlocks while the app is in the background opens on return.
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load]);

  return { sealed, opened, failed, reload: load };
}

/** The server deletes a letter's pictures (the owner can't read, so can't remove, sealed ones). */
async function removeOnServer(id: string, discard: boolean): Promise<boolean> {
  const res = await fetch("/api/letters/remove", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(discard ? { id, discard: true } : { id }),
  }).catch(() => null);
  return !!res?.ok;
}

export const lettersApi = {
  /**
   * Seals a letter: uploads its pictures to the user's folder under a new letter id, points each [[picture:n]]
   * at its file, then saves the letter with that id. Only the id is ever known here; the
   * body is never read back. On failure, whatever was uploaded is discarded (best effort).
   */
  /**
   * `id` is the writer's letter id, kept across retries: if an earlier try did save the
   * letter but its reply was lost, a retry finds it ({ already: true }) instead of sealing
   * a second copy.
   */
  async seal(id: string, body: string, deliverAt: Date, writtenAt: Date, pictures: DraftPicture[] = []): Promise<{ error: string } | { already: boolean }> {
    const db = createClient();
    const before = await db.from("future_letters").select("id").eq("id", id).maybeSingle();
    if (before.error) return { error: "Couldn't reach Talos. Try again." };
    if (before.data) return { already: true };
    const used = draftPictureNumbers(body);
    const paths = new Map<number, string>();
    const bucket = db.storage.from(LETTER_PICTURES_BUCKET);
    const userId = pictures.length ? await sessionUserId(db) : null;
    if (pictures.length && !userId) return { error: "Couldn't upload a picture." };
    let tried = false;
    for (const p of pictures) {
      if (!used.has(p.n)) continue; // its marker was deleted by hand: not part of the letter
      const path = picturePath(userId!, id, crypto.randomUUID());
      tried = true;
      const up = await bucket.upload(path, p.blob, { contentType: "image/jpeg", upsert: false }).catch(() => null);
      if (!up || up.error) {
        // Even a failed upload may have been stored (a lost reply), so clean up after any try.
        await removeOnServer(id, true);
        return { error: "Couldn't upload a picture." };
      }
      paths.set(p.n, path);
    }
    const { error } = await db.from("future_letters")
      .insert({ id, body: bindPictureMarkers(body, paths), deliver_at: deliverAt.toISOString(), written_at: writtenAt.toISOString() });
    if (error) {
      // Only when the database answered: then nothing was saved. With no answer (a dropped
      // connection) the insert may still land, so the pictures stay; a retry finds the letter.
      if (tried && error.code) await removeOnServer(id, true);
      return { error: error.message.includes("future") ? error.message : "Couldn't seal the letter." };
    }
    return { already: false };
  },
  async postpone(id: string, deliverAt: Date): Promise<string | null> {
    const { error } = await createClient().from("future_letters").update({ deliver_at: deliverAt.toISOString() }).eq("id", id);
    return error ? (error.message.includes("postponed") ? error.message : "Couldn't change the date.") : null;
  },
  /** Deletes a letter, sealed or open, with its pictures. */
  remove: (id: string): Promise<boolean> => removeOnServer(id, false),
  /** Short-lived links to an open letter's pictures (path -> URL). The database refuses a sealed one's. */
  async pictureUrls(paths: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (!paths.length) return out;
    const { data } = await createClient().storage.from(LETTER_PICTURES_BUCKET).createSignedUrls(paths, 3600);
    for (const r of data ?? []) if (r.path && r.signedUrl && !r.error) out.set(r.path, r.signedUrl);
    return out;
  },
};

/** At most this many pixels on the long side, as JPEG. */
const LONG_SIDE = 2000;

/** A picked image, downscaled in the browser to a JPEG. Throws when it can't be decoded. */
export async function downscalePicture(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#fff"; // transparent PNGs get a white background, not black
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("couldn't encode");
    return blob;
  } finally {
    bitmap.close();
  }
}
