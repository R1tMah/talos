"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { DocumentLoad } from "./DocumentLoad";
import type { LibraryDocument } from "./LibraryDocument";
import { libraryFrom } from "./libraryFrom";

/** The signed-in user's library: every document not removed (archived included, flagged), with its live versions. */
export async function loadDocumentLibrary(db: SupabaseClient<Database> = createClient()): Promise<DocumentLoad<LibraryDocument[]>> {
  const [docs, versions] = await Promise.all([
    db.from("documents").select("*").is("deleted_at", null),
    db.from("document_versions").select("*").is("deleted_at", null),
  ]);
  if (isMissingDbObject(docs.error) || isMissingDbObject(versions.error)) return { status: "unavailable" };
  if (docs.error || !docs.data) return { status: "failed", reason: "Couldn't read documents." };
  if (versions.error || !versions.data) return { status: "failed", reason: "Couldn't read document_versions." };
  return { status: "ready", data: libraryFrom(docs.data, versions.data) };
}
