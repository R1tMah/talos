import { describe, expect, it } from "vitest";
import { onceFold } from "@/lib/onceFold";

describe("onceFold", () => {
  it("folds the occasional cards for the owner only", () => {
    expect(onceFold(true)).toBe("fold");
    expect(onceFold(false)).toBe("grid");
  });

  it("shows them nowhere until ownership is known", () => {
    expect(onceFold(null)).toBeNull();
  });
});
