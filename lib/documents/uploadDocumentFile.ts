"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { sessionUserId } from "../sessionUserId";
import { documentFilePath } from "./documentFilePath";

/** Uploads a checked file to '{user}/{documentId}/{uuid}'. The path, or why not. */
export async function uploadDocumentFile(db: SupabaseClient<Database>, documentId: string, body: Blob, name: string, type: string): Promise<{ path: string } | { refused: string } | { failed: true }> {
  const userId = await sessionUserId(db);
  if (!userId) return { failed: true };
  const path = documentFilePath(userId, documentId, crypto.randomUUID());
  // As a Blob of the checked type: a phone's DOCX or HEIC often has no type, and Storage would refuse it.
  const up = await db.storage.from("documents").upload(path, new Blob([body], { type }), {
    contentType: type,
    upsert: false,
    // Not kept in browser or CDN caches, so an opened link doesn't outlive its 60 seconds there.
    cacheControl: "0",
  });
  if (!up.error) return { path };
  const msg = `${up.error.message ?? ""}`;
  if (/size|too large|413/i.test(msg)) return { refused: `${name} is over 10 MB.` };
  if (/mime|type/i.test(msg)) return { refused: `${name} isn't a type that can be added.` };
  return { failed: true };
}
