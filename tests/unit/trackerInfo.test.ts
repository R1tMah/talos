// Every tracker switch has an icon and a line on what it keeps, and the icon is one GroupIcon draws.
import { describe, expect, it } from "vitest";
import { GROUP_ICON_NAMES } from "@/lib/groupIconNames";
import { ARCHIVABLE } from "@/lib/tabs";
import { TRACKER_INFO } from "@/lib/TRACKER_INFO";

describe("TRACKER_INFO", () => {
  it("describes every archivable tracker, owner-only ones included, and nothing else", () => {
    expect(Object.keys(TRACKER_INFO).sort()).toEqual(ARCHIVABLE.map((t) => t.key as string).sort());
  });
  it("gives each a known icon and one short plain sentence", () => {
    for (const [key, { icon, description }] of Object.entries(TRACKER_INFO)) {
      expect(GROUP_ICON_NAMES, key).toContain(icon);
      expect(description, key).toMatch(/^[A-Z].*\.$/);
      expect(description, key).not.toContain("!");
      expect(description.length, key).toBeLessThanOrEqual(70);
    }
  });
});
