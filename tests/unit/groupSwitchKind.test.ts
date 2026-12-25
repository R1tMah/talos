import { describe, expect, it } from "vitest";
import { groupSwitchKind } from "@/lib/groupSwitchKind";

describe("groupSwitchKind", () => {
  it("shows nothing for one option or none", () => {
    expect(groupSwitchKind(0)).toBe("none");
    expect(groupSwitchKind(1)).toBe("none");
  });

  it("keeps the pills up to four options", () => {
    expect(groupSwitchKind(2)).toBe("pills");
    expect(groupSwitchKind(4)).toBe("pills");
  });

  it("switches to the picker from five", () => {
    expect(groupSwitchKind(5)).toBe("picker");
    expect(groupSwitchKind(12)).toBe("picker");
  });
});
