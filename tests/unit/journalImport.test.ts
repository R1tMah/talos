import { describe, expect, it } from "vitest";
import { journalImportKey } from "@/lib/journalImportKey";
import { parseJournalArchive } from "@/lib/parseJournalArchive";

describe("parseJournalArchive: Markdown", () => {
  it("splits on dated headings and keeps each body's wording exactly", () => {
    const md = "## 2025-03-04 21:15 — Flying\n\n  I was flying.\n\n\tOver the sea.  \n## Not a date, still body\n\n# 2025-03-05\nNo title, no time.\n\n\n### 2025-03-06: Colon title\nBody";
    const { entries, errors } = parseJournalArchive(md);
    expect(errors).toEqual([]);
    expect(entries).toEqual([
      { date: "2025-03-04", title: "Flying", body: "  I was flying.\n\n\tOver the sea.  \n## Not a date, still body", created_at: new Date(2025, 2, 4, 21, 15).toISOString() },
      { date: "2025-03-05", title: null, body: "No title, no time.", created_at: null },
      { date: "2025-03-06", title: "Colon title", body: "Body", created_at: null },
    ]);
  });

  it("accepts a hyphen before the title, and Windows line endings", () => {
    const { entries } = parseJournalArchive("## 2025-03-04 9:05 - Morning\r\nText\r\n");
    expect(entries).toEqual([{ date: "2025-03-04", title: "Morning", body: "Text", created_at: new Date(2025, 2, 4, 9, 5).toISOString() }]);
  });

  it("reports text before the first heading, impossible dates and times, and empty entries", () => {
    expect(parseJournalArchive("Intro\n## 2025-03-04\nx").errors).toEqual(['Line 1 comes before the first dated heading (like "## 2025-03-04").']);
    expect(parseJournalArchive("## 2025-02-30\nx").errors[0]).toBe("Line 1: 2025-02-30 isn't a date.");
    expect(parseJournalArchive("## 2025-02-03 25:00\nx").errors[0]).toBe("Line 1: 25:00 isn't a time.");
    expect(parseJournalArchive("## 2025-02-03\n\n## 2025-02-04\nx").errors).toEqual(["Line 1 (2025-02-03) has no text."]);
    expect(parseJournalArchive("just some notes").errors).toHaveLength(1);
    expect(parseJournalArchive("").errors).toEqual(['No dated headings found (like "## 2025-03-04").']);
  });
});

describe("parseJournalArchive: JSON", () => {
  it("keeps body and timestamp exactly, as an array or under entries", () => {
    const entry = { date: "2025-03-04", title: " Flying ", body: "  I was flying.\n", created_at: "2025-03-04T21:15:00-05:00" };
    const want = [{ date: "2025-03-04", title: "Flying", body: "  I was flying.\n", created_at: "2025-03-04T21:15:00-05:00" }];
    expect(parseJournalArchive(JSON.stringify([entry]))).toEqual({ entries: want, errors: [] });
    expect(parseJournalArchive(JSON.stringify({ entries: [entry] }))).toEqual({ entries: want, errors: [] });
    expect(parseJournalArchive('[{"date":"2025-03-04","body":"b"}]').entries).toEqual([{ date: "2025-03-04", title: null, body: "b", created_at: null }]);
  });

  it("refuses ambiguous or broken entries", () => {
    expect(parseJournalArchive("[").errors).toEqual(["This isn't valid JSON."]);
    expect(parseJournalArchive('{"x":1}').errors).toHaveLength(1);
    expect(parseJournalArchive("[]").errors).toEqual(["The file has no entries."]);
    const bad = parseJournalArchive(JSON.stringify([
      { date: "03/04/2025", body: "x" },
      { date: "2025-03-04", body: 5 },
      { date: "2025-03-04", body: "x", created_at: "2025-03-04T21:15:00" },
      { date: "2025-03-04", body: "  " },
      { date: "2025-03-04", body: "x", title: 3 },
      "nope",
    ]));
    expect(bad.entries).toEqual([]);
    expect(bad.errors).toHaveLength(6);
  });
});

describe("journalImportKey", () => {
  const base = { date: "2025-03-04", title: "Flying", body: "Text", created_at: null };
  it("matches the same date, title and body, whatever the timestamp", () => {
    expect(journalImportKey({ ...base, created_at: "2025-03-04T21:15:00Z" })).toBe(journalImportKey(base));
    expect(journalImportKey({ ...base, title: " Flying " })).toBe(journalImportKey(base));
    expect(journalImportKey({ ...base, title: "" })).toBe(journalImportKey({ ...base, title: null }));
  });
  it("tells apart any change in date, title or body", () => {
    expect(journalImportKey({ ...base, date: "2025-03-05" })).not.toBe(journalImportKey(base));
    expect(journalImportKey({ ...base, title: null })).not.toBe(journalImportKey(base));
    expect(journalImportKey({ ...base, body: "Text " })).not.toBe(journalImportKey(base));
  });
});
