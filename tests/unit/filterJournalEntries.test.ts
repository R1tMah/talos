import { describe, expect, it } from "vitest";
import { filterJournalEntries } from "@/lib/filterJournalEntries";
import type { JournalEntry } from "@/lib/JournalEntry";

const entries: JournalEntry[] = [
  { id: "1", kind: "personal", journal_id: null, title: null, body: "Picked up 100% cotton.\nGood day.\n", logical_date: "2026-12-01", created_at: "2026-12-02T03:05:00Z" },
  { id: "2", kind: "journal", journal_id: null, title: "Cotton delivery", body: "Arrived early.", logical_date: "2026-11-30", created_at: "2026-12-01T01:00:00Z" },
  { id: "3", kind: "content", journal_id: null, title: null, body: "Patterns", logical_date: "2026-11-29", created_at: "2026-11-29T01:00:00Z" },
  { id: "4", kind: "custom", journal_id: "4", title: "Ideas", body: "More cotton", logical_date: "2026-11-28", created_at: "2026-11-28T01:00:00Z" },
];

describe("journal search", () => {
  it("matches body and optional title case-insensitively and treats punctuation literally", () => {
    expect(filterJournalEntries(entries, " COTTON ", "", "").map((row) => row.id)).toEqual(["1", "2", "4"]);
    expect(filterJournalEntries(entries, "%", "", "")).toEqual([entries[0]]);
    expect(filterJournalEntries(entries, "", "", "")).toEqual(entries);
  });

  it("uses inclusive logical dates and returns original entries in list order", () => {
    expect(filterJournalEntries(entries, "", "2026-11-29", "2026-12-01")).toEqual(entries.slice(0, 3));
    expect(filterJournalEntries(entries, "cotton", "2026-12-01", "2026-12-01")[0]).toBe(entries[0]);
    expect(filterJournalEntries(entries, "", "", "2026-11-01")).toEqual([]);
  });
});
