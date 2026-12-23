import { describe, expect, it } from "vitest";
import type { JournalEntry } from "@/lib/JournalEntry";
import type { SeasonJournalPick } from "@/lib/SeasonJournalPick";
import { seasonJournalChoices } from "@/lib/seasonJournalChoices";
import { seasonJournalEntries } from "@/lib/seasonJournalEntries";
import { seasonJournalSources } from "@/lib/seasonJournalSources";
import { seasonJournalWindow } from "@/lib/seasonJournalWindow";

const entry = (id: string, logical_date: string, kind = "personal", journal_id: string | null = null, created_at = `${logical_date}T12:00:00Z`): JournalEntry =>
  ({ id, kind, journal_id, title: null, body: `Entry ${id}`, logical_date, created_at });

describe("seasonJournalWindow", () => {
  it("uses both saved dates, inclusive", () => {
    expect(seasonJournalWindow({ startsOn: "2026-09-01", endsOn: "2026-12-15" }, false, "2027-01-01")).toEqual({ from: "2026-09-01", through: "2026-12-15" });
    expect(seasonJournalWindow({ startsOn: "2026-09-01", endsOn: "2026-12-15" }, true, "2026-10-01")).toEqual({ from: "2026-09-01", through: "2026-12-15" });
  });

  it("reports a missing date instead of guessing one", () => {
    expect(seasonJournalWindow({ startsOn: null, endsOn: null }, false, "2026-12-21")).toEqual({ missing: "both" });
    expect(seasonJournalWindow({ startsOn: null, endsOn: null }, true, "2026-12-21")).toEqual({ missing: "both" });
    expect(seasonJournalWindow({ startsOn: null, endsOn: "2026-12-15" }, false, "2026-12-21")).toEqual({ missing: "start" });
    expect(seasonJournalWindow({ startsOn: null, endsOn: "2026-12-15" }, true, "2026-12-21")).toEqual({ missing: "start" });
    expect(seasonJournalWindow({ startsOn: "2026-09-01", endsOn: null }, false, "2026-12-21")).toEqual({ missing: "end" });
  });

  it("runs the current season's open end through today", () => {
    expect(seasonJournalWindow({ startsOn: "2026-09-01", endsOn: null }, true, "2026-12-21")).toEqual({ from: "2026-09-01", through: "2026-12-21" });
  });
});

describe("seasonJournalEntries", () => {
  const personal = [{ kind: "personal" as const, journalId: null, name: "Personal" }];

  it("keeps both boundary days and nothing outside them, oldest first", () => {
    const rows = [entry("after", "2026-12-16"), entry("end", "2026-12-15"), entry("mid", "2026-10-01"), entry("start", "2026-09-01"), entry("before", "2026-08-31")];
    expect(seasonJournalEntries(rows, { from: "2026-09-01", through: "2026-12-15" }, personal).map((e) => e.id)).toEqual(["start", "mid", "end"]);
  });

  it("orders one day's entries by when they were written", () => {
    const rows = [entry("a-late", "2026-10-01", "personal", null, "2026-10-01T22:00:00Z"), entry("b-early", "2026-10-01", "personal", null, "2026-10-01T08:00:00Z")];
    expect(seasonJournalEntries(rows, { from: "2026-10-01", through: "2026-10-01" }, personal).map((e) => e.id)).toEqual(["b-early", "a-late"]);
  });

  it("puts an entry under every overlapping season it falls in", () => {
    const rows = [entry("shared", "2026-12-10"), entry("fall", "2026-11-01"), entry("winter", "2026-12-20")];
    const fall = { from: "2026-09-01", through: "2026-12-15" };
    const winter = { from: "2026-12-10", through: "2027-01-10" };
    expect(seasonJournalEntries(rows, fall, personal).map((e) => e.id)).toEqual(["fall", "shared"]);
    expect(seasonJournalEntries(rows, winter, personal).map((e) => e.id)).toEqual(["shared", "winter"]);
  });

  it("reads only the picked journals, and returns the entries untouched", () => {
    const rows = [entry("p", "2026-10-01"), entry("w", "2026-10-01", "journal"), entry("d", "2026-10-01", "custom", "dreams"), entry("g", "2026-10-01", "custom", "gratitude")];
    const sources = [...personal, { kind: "custom" as const, journalId: "dreams", name: "Dreams" }];
    const out = seasonJournalEntries(rows, { from: "2026-09-01", through: "2026-12-15" }, sources);
    expect(out.map((e) => e.id)).toEqual(["d", "p"]);
    expect(out[1]).toBe(rows[0]);
    expect(seasonJournalEntries(rows, { from: "2026-09-01", through: "2026-12-15" }, [])).toEqual([]);
  });
});

describe("seasonJournalSources", () => {
  const journals = [{ id: "dreams", name: "Dreams" }];
  const picks: SeasonJournalPick[] = [
    { seasonId: "fall", kind: "personal", journalId: null },
    { seasonId: "fall", kind: "journal", journalId: null },
    { seasonId: "fall", kind: "custom", journalId: "dreams" },
    { seasonId: "fall", kind: "custom", journalId: "deleted" },
    { seasonId: "spring", kind: "content", journalId: null },
  ];

  it("lists Work and Content only for the owner", () => {
    expect(seasonJournalChoices(false, journals).map((c) => c.name)).toEqual(["Uncategorized", "Personal", "Dreams"]);
    expect(seasonJournalChoices(true, journals).map((c) => c.name)).toEqual(["Uncategorized", "Personal", "Work", "Content", "Dreams"]);
  });

  it("keeps a season's own picks that are still open to the user", () => {
    expect(seasonJournalSources("fall", picks, true, journals).map((s) => s.name)).toEqual(["Personal", "Work", "Dreams"]);
    expect(seasonJournalSources("fall", picks, false, journals).map((s) => s.name)).toEqual(["Personal", "Dreams"]);
    expect(seasonJournalSources("spring", picks, true, journals).map((s) => s.name)).toEqual(["Content"]);
    expect(seasonJournalSources("winter", picks, true, journals)).toEqual([]);
  });
});
