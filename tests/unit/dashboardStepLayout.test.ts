import { describe, expect, it } from "vitest";
import { flipScrollTarget } from "@/lib/onboarding/flipScrollTarget";
import { pickAnnouncement } from "@/lib/onboarding/pickAnnouncement";
import { tabKeyTarget } from "@/lib/onboarding/tabKeyTarget";

describe("flipScrollTarget", () => {
  it("returns to where a side was left", () => {
    expect(flipScrollTarget(1840, 300, 120)).toBe(1840);
    expect(flipScrollTarget(0, 900, 120)).toBe(0);
  });

  it("opens a side not seen yet at its own top when scrolled past it", () => {
    expect(flipScrollTarget(undefined, 2400, 120)).toBe(120);
  });

  it("leaves the page where it is above the switch", () => {
    expect(flipScrollTarget(undefined, 40, 120)).toBe(40);
  });
});

describe("pickAnnouncement", () => {
  it("names the tracker and the dashboard it changed", () => {
    expect(pickAnnouncement("Lifts", true)).toBe("Lifts added to your dashboard");
    expect(pickAnnouncement("Lifts", false)).toBe("Lifts removed from your dashboard");
  });
});

describe("tabKeyTarget", () => {
  it("wraps with the arrow keys", () => {
    expect(tabKeyTarget("ArrowRight", 0, 2)).toBe(1);
    expect(tabKeyTarget("ArrowRight", 1, 2)).toBe(0);
    expect(tabKeyTarget("ArrowLeft", 0, 2)).toBe(1);
  });

  it("jumps to the ends with Home and End, and ignores other keys", () => {
    expect(tabKeyTarget("Home", 1, 3)).toBe(0);
    expect(tabKeyTarget("End", 0, 3)).toBe(2);
    expect(tabKeyTarget("Enter", 0, 2)).toBeNull();
  });
});
