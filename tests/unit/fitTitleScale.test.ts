import { describe, expect, it } from "vitest";
import { fitTitleScale } from "@/lib/fitTitleScale";

describe("fitTitleScale", () => {
  it("keeps scale at 1 when the title fits or has no measured width yet", () => {
    expect(fitTitleScale(0, 120)).toBe(1);
    expect(fitTitleScale(120, 80)).toBe(1);
    expect(fitTitleScale(120, 120)).toBe(1);
  });

  it("scales down proportionally with a slight safety margin when text overflows", () => {
    const scale = fitTitleScale(108, 126);
    expect(scale).toBeLessThan(1);
    expect(scale).toBe(0.84);
    expect(126 * scale).toBeLessThan(108);
  });

  it("never shrinks below minScale", () => {
    expect(fitTitleScale(40, 200)).toBe(0.68);
    expect(fitTitleScale(40, 200, 0.75)).toBe(0.75);
  });
});
