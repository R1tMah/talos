// 7B-03: Watch is found through Settings, for whoever can have it, and never in onboarding.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { canHaveWatch } from "@/lib/watch/canHaveWatch";
import { watchInNav } from "@/lib/watch/watchInNav";

vi.mock("@/lib/access/ownerDb", () => ({ ownerDb: async () => ({}) }));
vi.mock("next/navigation", () => ({ redirect: () => {} }));

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));

describe("Watch in Settings", () => {
  it("is for the owner, or everyone once the beta flag is on", () => {
    expect(canHaveWatch(true, false)).toBe(true);
    expect(canHaveWatch(false, false)).toBe(false);
    expect(canHaveWatch(null, false)).toBe(false);
    expect(canHaveWatch(false, true)).toBe(true);
  });

  it("is in the bottom bar only while it's on (unknown counts as on) for someone who can have it", () => {
    expect(watchInNav(true, false, true)).toBe(true);
    expect(watchInNav(true, false, null)).toBe(true);
    expect(watchInNav(true, false, false)).toBe(false);
    expect(watchInNav(false, true, false)).toBe(false);
    expect(watchInNav(false, false, true)).toBe(false);
  });

  it("Settings lists Watch only for someone who can have it", () => {
    expect(readFileSync("lib/useAdvancedSettingsRows.ts", "utf8")).toContain(
      'canHaveWatch(owner, FLAGS.betaWatch) ? [{ label: "Watch", href: "/settings/watch" }] : []',
    );
  });

  it("Settings > Watch has the Watch screen's own gate", async () => {
    const [settings, screen] = await Promise.all([import("@/app/settings/watch/layout"), import("@/app/watch/layout")]);
    expect(settings.default).toBe(screen.default);
  });

  it("onboarding never mentions Watch", () => {
    const mentions = ["app/onboarding", "components/onboarding", "lib/onboarding"].flatMap(files)
      .filter((f) => /\bwatch\b/i.test(readFileSync(f, "utf8")));
    expect(mentions).toEqual([]);
  });
});
