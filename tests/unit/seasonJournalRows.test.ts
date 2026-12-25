import { describe, expect, it } from "vitest";
import { seasonJournalRows } from "@/lib/exports/seasonJournalRows";
import type { Season } from "@/lib/seasonsData";

const season = (id: string, startsOn: string | null, endsOn: string | null): Season =>
  ({ id, position: 0, name: id, plan: "", startsOn, endsOn, notes: [] });
const row = (date: string, created = `${date}T12:00:00Z`) => ({ date, created, category: "Personal", title: "", text: date });

describe("seasonJournalRows", () => {
  const rows = [row("2026-06-01"), row("2026-03-10", "2026-03-10T20:00:00Z"), row("2026-03-10", "2026-03-10T08:00:00Z"), row("2026-02-28"), row("2026-04-30"), row("2026-05-01")];

  it("gives each season the entries between its dates, inclusive, oldest first", () => {
    const out = seasonJournalRows([season("now", "2026-05-01", null), season("spring", "2026-03-01", "2026-04-30")], rows, "2026-12-25");
    expect(out.get("spring")!.map((r) => r.created)).toEqual(["2026-03-10T08:00:00Z", "2026-03-10T20:00:00Z", "2026-04-30T12:00:00Z"]);
    expect(out.get("now")!.map((r) => r.date)).toEqual(["2026-05-01", "2026-06-01"]);
  });

  it("runs only the current season's open end through today", () => {
    const out = seasonJournalRows([season("now", "2026-03-01", null), season("old", "2026-01-01", null)], rows, "2026-05-01");
    expect(out.get("now")!.map((r) => r.date)).toEqual(["2026-03-10", "2026-03-10", "2026-04-30", "2026-05-01"]);
    expect(out.get("old")).toEqual([]);
  });

  it("gives a season with no dates nothing", () => {
    expect(seasonJournalRows([season("now", null, null)], rows, "2026-12-25").get("now")).toEqual([]);
  });
});
