import { describe, expect, it } from "vitest";
import { calendarCap, MIN_CAP, storedCap } from "@/lib/watch/calendarCap";

describe("calendarCap", () => {
  it("caps at the dragged height, rounded", () => {
    expect(calendarCap(240.6, 600)).toBe(241);
  });

  it("removes the cap once dragged to the tallest page or past it", () => {
    expect(calendarCap(600, 600)).toBeNull();
    expect(calendarCap(900, 600)).toBeNull();
  });

  it("never goes below the minimum", () => {
    expect(calendarCap(10, 600)).toBe(MIN_CAP);
    expect(calendarCap(-50, 600)).toBe(MIN_CAP);
  });

  it("fits when every page is shorter than the minimum", () => {
    expect(calendarCap(40, 60)).toBeNull();
  });

  it("treats a broken number as no cap", () => {
    expect(calendarCap(NaN, 600)).toBeNull();
  });
});

describe("storedCap", () => {
  it("reads a saved cap back", () => {
    expect(storedCap("320")).toBe(320);
  });

  it("is no cap when nothing, junk or too small was saved", () => {
    expect(storedCap(null)).toBeNull();
    expect(storedCap("tall")).toBeNull();
    expect(storedCap("")).toBeNull();
    expect(storedCap(String(MIN_CAP - 1))).toBeNull();
  });
});
