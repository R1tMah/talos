import { createClient } from "@/utils/supabase/client";
import type { JournalEntry } from "./JournalEntry";
import { openJournalEntries } from "./privateJournals/openJournalEntries";

export async function loadJournalEntries(
  kind: string,
  journalId: string | undefined,
  owner: boolean,
  all: boolean,
  signal: AbortSignal,
): Promise<JournalEntry[]> {
  const client = createClient();
  const rows: JournalEntry[] = [];
  const kinds = owner ? ["personal", "custom", "journal", "content", "uncategorized"] : ["personal", "custom", "uncategorized"];
  for (;;) {
    let query = client.from("notes")
      .select("id,journal_id,kind,title,body,body_format,logical_date,created_at")
      .is("deleted_at", null);
    query = all ? query.in("kind", kinds) : query.eq("kind", kind);
    if (!all && journalId) query = query.eq("journal_id", journalId);
    const { data, error } = await query
      .order("logical_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(rows.length, rows.length + 499)
      .abortSignal(signal);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) return openJournalEntries(rows);
  }
}
