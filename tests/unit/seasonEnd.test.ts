import { describe, expect, it } from "vitest";
import { logicalDateIn, logicalToday } from "@/lib/date";
import { endedLabel } from "@/lib/seasonEnd/endedLabel";
import { recapDue } from "@/lib/seasonEnd/recapDue";
import { seasonEnded } from "@/lib/seasonEnd/seasonEnded";

describe("seasonEnded", () => {
  it("ends the day after the end date, not on it", () => {
    expect(seasonEnded("2026-12-20", "2026-12-20")).toBe(false);
    expect(seasonEnded("2026-12-20", "2026-12-21")).toBe(true);
    expect(seasonEnded("2026-12-20", "2027-03-01")).toBe(true);
  });
  it("never ends without an end date", () => {
    expect(seasonEnded(null, "2099-01-01")).toBe(false);
  });
  it("follows the 4 AM logical day on the device", () => {
    // 3:30 AM on Dec 21 is still Dec 20: not ended yet. 4:00 AM is Dec 21.
    expect(seasonEnded("2026-12-20", logicalToday(new Date(2026, 11, 21, 3, 30)))).toBe(false);
    expect(seasonEnded("2026-12-20", logicalToday(new Date(2026, 11, 21, 4, 0)))).toBe(true);
  });
  it("follows the user's timezone on the server", () => {
    const at = new Date("2026-12-21T06:00:00Z"); // 1 AM in New York, 11:45 AM in Kathmandu
    expect(seasonEnded("2026-12-20", logicalDateIn("America/New_York", at))).toBe(false);
    expect(seasonEnded("2026-12-20", logicalDateIn("Asia/Kathmandu", at))).toBe(true);
  });
});

describe("recapDue", () => {
  const today = "2026-12-22";
  it("opens once the current season has ended and its recap is unseen", () => {
    expect(recapDue({ endsOn: "2026-12-20" }, [], today)).toBe(true);
  });
  it("stays shut once seen for that end date", () => {
    expect(recapDue({ endsOn: "2026-12-20" }, ["2026-12-20"], today)).toBe(false);
  });
  it("opens again for a moved end date once that one passes", () => {
    // Pushed into the future: not ended, so not due, even though the old date was seen.
    expect(recapDue({ endsOn: "2027-01-05" }, ["2026-12-20"], today)).toBe(false);
    expect(recapDue({ endsOn: "2027-01-05" }, ["2026-12-20"], "2027-01-06")).toBe(true);
    // Pulled into the past: ends right away.
    expect(recapDue({ endsOn: "2026-12-21" }, ["2026-12-20"], today)).toBe(true);
  });
  it("never opens without an end date, a season, or before the end", () => {
    expect(recapDue({ endsOn: null }, [], today)).toBe(false);
    expect(recapDue(null, [], today)).toBe(false);
    expect(recapDue({ endsOn: today }, [], today)).toBe(false);
  });
});

describe("endedLabel", () => {
  it("leaves out this year and keeps another", () => {
    expect(endedLabel("2026-12-20", "2026-12-22")).toBe("Ended Dec 20");
    expect(endedLabel("2026-12-20", "2027-01-02")).toBe("Ended Dec 20, 2026");
  });
});
