// Preparation's section lines and its summary's counts per source: plain counts in the old cards'
// words, nothing logged reading as that.
import { describe, expect, it } from "vitest";
import { effortWords } from "@/lib/prep/effortWords";
import { prepToolLine } from "@/lib/prep/prepToolLine";

describe("a section's line", () => {
  it("LeetCode: this week's problems and days, then the redo queue", () => {
    expect(prepToolLine({ tool: "leetcode", week: 5, days: 3, redo: 2 })).toBe("5 problems this week · 3 days · 2 to redo");
    expect(prepToolLine({ tool: "leetcode", week: 1, days: 1, redo: 0 })).toBe("1 problem this week · 1 day");
    expect(prepToolLine({ tool: "leetcode", week: 0, days: 0, redo: 4 })).toBe("Nothing logged this week · 4 to redo");
  });

  it("the mocks: this week, in all, and the last one", () => {
    expect(prepToolLine({ tool: "sysdesign", week: 1, total: 7, last: "2026-12-20" })).toBe("1 mock this week · 7 in all · last Dec 20");
    expect(prepToolLine({ tool: "aiassisted", week: 0, total: 0, last: null })).toBe("No mocks yet");
    expect(prepToolLine({ tool: "behavioral", total: 3, last: "2026-12-18" })).toBe("3 rounds · last Dec 18");
    expect(prepToolLine({ tool: "behavioral", total: 0, last: null })).toBe("No rounds yet");
  });
});

describe("What you did, per source", () => {
  const effort = (entries: number, specialist: Record<string, number>) => ({
    entries, minutes: entries * 30, byActivity: [], amounts: [], specialist, nothingLogged: entries === 0 && Object.values(specialist).every((n) => !n),
  });

  it("counts the log, then LeetCode problems and each kind of mock round", () => {
    expect(effortWords(effort(2, { leetcode: 3, sysdesign: 1, aiassisted: 0, behavioral: 2 }))).toEqual([
      "2 entries logged · 1 h", "LeetCode: 3 problems logged", "System design mocks: 1 logged", "AI-assisted mocks: 0 logged", "Behavioral mocks: 2 rounds",
    ]);
  });

  it("with the log off, only the sections; with nothing at all, Nothing logged", () => {
    expect(effortWords(effort(0, { leetcode: 1 }), { ownLog: false })).toEqual(["LeetCode: 1 problem logged"]);
    expect(effortWords(effort(0, { leetcode: 0 }), { ownLog: false })).toEqual(["Nothing logged"]);
    expect(effortWords(effort(0, { behavioral: 1 }))).toEqual(["Preparation log: nothing logged", "Behavioral mocks: 1 round"]);
  });
});
