import { describe, expect, it } from "vitest";
import { leftoverText } from "@/lib/recruiting/leftoverText";

describe("leftoverText", () => {
  it("names what didn't save and where to fix it", () => {
    expect(leftoverText("Acme Clerk", ["note"])).toBe("Saved Acme Clerk, but not its note. Add it from its page.");
    expect(leftoverText("Acme Clerk", ["details"])).toBe("Saved Acme Clerk, but not its location and employment type. Add them from its page.");
    expect(leftoverText("Acme Clerk", ["note", "details"])).toBe("Saved Acme Clerk, but not its note or its location and employment type. Add them from its page.");
  });

  it("a database without the details table says so instead of sending them to the page", () => {
    expect(leftoverText("Acme Clerk", ["details_unavailable"])).toBe("Saved Acme Clerk, but not its location and employment type. This server can't store them yet.");
  });
});
