import { describe, expect, it } from "vitest";
import { nextShowsText } from "@/lib/recurring/nextShowsText";
import { recurringScheduleText } from "@/lib/recurring/recurringScheduleText";

describe("recurringScheduleText", () => {
  it.each([
    [{ repeats: "daily" as const }, "Every day"],
    [{ repeats: "weekly" as const, weekdays: [2] }, "Every Tuesday"],
    [{ repeats: "weekly" as const, weekdays: [0] }, "Every Sunday"],
    [{ repeats: "weekly" as const, weekdays: [5, 1, 3] }, "Mon, Wed, Fri"],
    [{ repeats: "weekly" as const, weekdays: [0, 1] }, "Mon, Sun"],
    [{ repeats: "weekly" as const, weekdays: [1, 2, 3, 4, 5] }, "Weekdays"],
    [{ repeats: "weekly" as const, weekdays: [0, 6] }, "Weekends"],
    [{ repeats: "weekly" as const, weekdays: [0, 1, 2, 3, 4, 5, 6] }, "Every day"],
    [{ repeats: "monthly" as const, monthDay: 1 }, "Every month on the 1st"],
    [{ repeats: "monthly" as const, monthDay: 2 }, "Every month on the 2nd"],
    [{ repeats: "monthly" as const, monthDay: 3 }, "Every month on the 3rd"],
    [{ repeats: "monthly" as const, monthDay: 11 }, "Every month on the 11th"],
    [{ repeats: "monthly" as const, monthDay: 12 }, "Every month on the 12th"],
    [{ repeats: "monthly" as const, monthDay: 22 }, "Every month on the 22nd"],
    [{ repeats: "monthly" as const, monthDay: 30 }, "Every month on the 30th"],
    [{ repeats: "monthly" as const, monthDay: 31 }, "Every month on the last day"],
    [{ repeats: "yearly" as const, month: 3, monthDay: 3 }, "Every year on Mar 3"],
    [{ repeats: "yearly" as const, month: 2, monthDay: 29 }, "Every year on Feb 29"],
  ])("%j reads %s", (s, text) => expect(recurringScheduleText(s)).toBe(text));
});

describe("nextShowsText", () => {
  it("names today and tomorrow", () => {
    expect(nextShowsText("2026-12-27", "2026-12-27")).toBe("Shows up today");
    expect(nextShowsText("2026-12-28", "2026-12-27")).toBe("Shows up tomorrow");
  });
  it("gives the weekday and date, with the year only when it differs", () => {
    expect(nextShowsText("2026-12-29", "2026-12-27")).toBe("Next: Tue, Dec 29");
    expect(nextShowsText("2027-03-03", "2026-12-27")).toBe("Next: Wed, Mar 3, 2027");
  });
});
