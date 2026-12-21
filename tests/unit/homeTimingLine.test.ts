import { expect, it } from "vitest";
import { homeTimingLine } from "@/lib/homeTimingLine";

it("reads as one line, in whole milliseconds", () => {
  expect(homeTimingLine({ firstCards: 411.6, fresh: 980.2, seeded: true, warm: false })).toBe("[home] first cards 412 ms, fresh 980 ms, seeded: yes, cache: cold");
  expect(homeTimingLine({ firstCards: 3, fresh: 640, seeded: false, warm: true })).toBe("[home] first cards 3 ms, fresh 640 ms, seeded: no, cache: warm");
});
