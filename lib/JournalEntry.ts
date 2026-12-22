export interface JournalEntry {
  id: string;
  journal_id: string | null;
  kind: string;
  title: string | null;
  body: string;
  body_format?: string | null;
  logical_date: string;
  created_at: string;
}
