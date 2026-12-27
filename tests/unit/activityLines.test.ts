import { describe, expect, it } from "vitest";
import { activityFact } from "@/lib/people/activityFact";
import { activityLines } from "@/lib/people/activityLines";
import type { ActivityRow } from "@/lib/people/ActivityRow";

const row = (tracker: string, entries: number, last_at: string): ActivityRow => ({ user_id: "u", tracker, entries, last_at });
const TODAY = "2026-12-27";

describe("activityLines", () => {
  it("lists trackers with entries in the app's order, whatever order the rows came in", () => {
    const { lines } = activityLines([row("seasons", 1, "2026-12-01T12:00:00Z"), row("journals", 14, "2026-12-22T12:00:00Z"), row("weight", 30, "2026-12-26T12:00:00Z")], TODAY);
    expect(lines).toEqual([
      { label: "Weight", entries: 30, last: "Dec 26" },
      { label: "Journals", entries: 14, last: "Dec 22" },
      { label: "Seasons", entries: 1, last: "Dec 1" },
    ]);
  });

  it("dates by the 4am day, with the year only when it isn't this year", () => {
    const tz = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      // 08:30 UTC is 3:30am in New York, before the 4am rollover, so it's the day before.
      const { lines } = activityLines([row("weight", 2, "2026-12-23T08:30:00Z"), row("runs", 5, "2025-06-03T12:00:00Z")], TODAY);
      expect(lines.map((l) => l.last)).toEqual(["Dec 22", "Jun 3, 2025"]);
    } finally {
      process.env.TZ = tz;
    }
  });

  it("puts trackers with none into `none`, skipping owner-only ones and zero counts", () => {
    const { lines, none } = activityLines([row("weight", 2, "2026-12-20T12:00:00Z"), row("journals", 0, "2026-12-20T12:00:00Z")], TODAY);
    expect(lines.map((l) => l.label)).toEqual(["Weight"]);
    expect(none[0]).toBe("Lifts");
    expect(none).toContain("Journals");
    expect(none).toContain("Seasons");
    expect(none).not.toContain("Weight");
    expect(none).not.toContain("Behavioral Mocks");
    expect(none).not.toContain("Spending");
  });

  it("a tracker it doesn't know still shows, last, under its key", () => {
    const { lines, none } = activityLines([row("zines", 3, "2026-12-20T12:00:00Z"), row("weight", 1, "2026-12-20T12:00:00Z")], TODAY);
    expect(lines.map((l) => l.label)).toEqual(["Weight", "zines"]);
    expect(none).not.toContain("zines");
  });
});

describe("activityFact", () => {
  it("counts trackers with entries", () => {
    expect(activityFact([row("weight", 3, "2026-12-20T12:00:00Z"), row("journals", 1, "2026-12-20T12:00:00Z")])).toBe("Logs in 2 trackers");
    expect(activityFact([row("weight", 3, "2026-12-20T12:00:00Z"), row("runs", 0, "2026-12-20T12:00:00Z")])).toBe("Logs in 1 tracker");
    expect(activityFact([])).toBe("No entries yet");
  });
});
