import { describe, expect, it } from "vitest";
import { eodTargetChoices } from "@/lib/eodTargetChoices";

const keys = (...a: Parameters<typeof eodTargetChoices>) => eodTargetChoices(...a).map((t) => t.key);

describe("eodTargetChoices", () => {
  it("offers LeetCode only while it's on, and never while the archive is unknown", () => {
    expect(keys(false, new Set(["leetcode"]))).not.toContain("leetcode");
    expect(keys(false, null)).not.toContain("leetcode");
    expect(keys(false, new Set())).toContain("leetcode");
    expect(keys(false, new Set(["leetcode"]))).toContain("callbacks");
  });

  it("keeps the choice a question already has, so its select shows it", () => {
    expect(keys(false, new Set(["leetcode"]), "leetcode")).toContain("leetcode");
  });

  it("keeps the owner's own tabs for the owner", () => {
    expect(keys(false, new Set())).not.toContain("talos");
    expect(keys(true, new Set())).toContain("talos");
  });
});
