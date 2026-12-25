import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { findCaptureDuplicates, type DuplicateMatch } from "./findCaptureDuplicates";
import { loadDuplicateCandidates } from "./loadDuplicateCandidates";

/**
 * Contract §3 for a path that reads and checks in one step (Chat, MCP): the capture's matches
 * among the user's live applications and open to-apply rows. Null when the read failed, which a
 * path must treat as "ask", never as "no duplicate".
 */
export async function readCaptureDuplicates(
  db: SupabaseClient<Database>,
  capture: { employer: string; role: string; url: string },
): Promise<DuplicateMatch[] | null> {
  const rows = await loadDuplicateCandidates(db);
  return rows ? findCaptureDuplicates(capture, rows) : null;
}
