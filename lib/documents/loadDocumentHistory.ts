"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { DocumentLoad } from "./DocumentLoad";
import type { LibraryDocument, OpportunityDocument } from "./LibraryDocument";
import { libraryFrom } from "./libraryFrom";
import { opportunityDocumentFrom } from "./opportunityDocumentFrom";

export interface DocumentHistory {
  document: LibraryDocument;
  /** Each version's live links to applications, by version id (versions no application uses are absent). */
  usedBy: Record<string, OpportunityDocument[]>;
}

/** One document (archived or not) with its live versions and where each is used. not_found when removed or not the caller's. */
export async function loadDocumentHistory(documentId: string, db: SupabaseClient<Database> = createClient()): Promise<DocumentLoad<DocumentHistory>> {
  const [doc, versions, links] = await Promise.all([
    db.from("documents").select("*").eq("id", documentId).is("deleted_at", null).maybeSingle(),
    db.from("document_versions").select("*").eq("document_id", documentId).is("deleted_at", null),
    db.from("opportunity_documents").select("*").eq("document_id", documentId).is("deleted_at", null).order("created_at"),
  ]);
  if ([doc.error, versions.error, links.error].some(isMissingDbObject)) return { status: "unavailable" };
  if (doc.error) return { status: "failed", reason: "Couldn't read documents." };
  if (versions.error || !versions.data) return { status: "failed", reason: "Couldn't read document_versions." };
  if (links.error || !links.data) return { status: "failed", reason: "Couldn't read opportunity_documents." };
  if (!doc.data) return { status: "not_found" };
  const usedBy: Record<string, OpportunityDocument[]> = {};
  for (const l of links.data.map(opportunityDocumentFrom)) usedBy[l.versionId] = [...(usedBy[l.versionId] ?? []), l];
  return { status: "ready", data: { document: libraryFrom([doc.data], versions.data)[0], usedBy } };
}
