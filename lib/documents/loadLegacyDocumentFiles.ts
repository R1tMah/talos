"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { DocumentLoad } from "./DocumentLoad";
import type { LegacyDocumentFile } from "./LibraryDocument";
import { legacyDocumentFileFrom } from "./legacyDocumentFileFrom";

/** "Files already on your applications": resume PDFs and job attachment files, newest first, read-only. */
export async function loadLegacyDocumentFiles(db: SupabaseClient<Database> = createClient()): Promise<DocumentLoad<LegacyDocumentFile[]>> {
  const { data, error } = await db.rpc("list_legacy_document_files");
  if (isMissingDbObject(error)) return { status: "unavailable" };
  if (error || !data) return { status: "failed", reason: "Couldn't read list_legacy_document_files." };
  return { status: "ready", data: data.map(legacyDocumentFileFrom) };
}
