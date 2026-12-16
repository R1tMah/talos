import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Feature } from "@/lib/features/Feature";
import { visibleChatTabs } from "@/lib/visibleChatTabs";

const keys = (opts: { archived: ReadonlySet<string> | null; features: ReadonlySet<Feature> | null; owner: boolean | null }) =>
  visibleChatTabs(opts).map((t) => t.key);

describe("visibleChatTabs", () => {
  it("hides chips until archived tabs finish loading", () => {
    expect(keys({ archived: null, features: null, owner: false })).toEqual([]);
    expect(keys({ archived: null, features: new Set(["plaid"]), owner: true })).toEqual([]);
  });

  it("excludes archived, retired, owner-only, and Plaid tabs for beta users", () => {
    expect(keys({ archived: new Set(["talos"]), features: null, owner: false })).toEqual([
      "weight",
      "nutrition",
      "leetcode",
      "runs",
      "applications",
      "callbacks",
      "personal",
      "experiences",
    ]);
    // Even if owner hasn't resolved yet or features happens to look set, non-owners never see owner/Plaid tabs.
    expect(keys({ archived: new Set(), features: new Set(["plaid"]), owner: null })).not.toContain("talos");
    expect(keys({ archived: new Set(), features: new Set(["plaid"]), owner: false })).not.toContain("spending");
    expect(keys({ archived: new Set(), features: new Set(["plaid"]), owner: false })).not.toContain("subscriptions");
  });

  it("matches only the tabs a user kept open", () => {
    const archived = new Set(["runs", "applications", "callbacks", "leetcode", "experiences", "talos"]);
    expect(keys({ archived, features: null, owner: false })).toEqual(["weight", "nutrition", "personal"]);
  });

  it("shows talos, Work Journal, and Content to the owner when unarchived, and Plaid chips only when plaid is on", () => {
    const withoutPlaid = keys({ archived: new Set(), features: new Set(["google"]), owner: true });
    expect(withoutPlaid).toContain("talos");
    expect(withoutPlaid).toContain("content");
    expect(withoutPlaid).toContain("journal");
    expect(withoutPlaid).not.toContain("spending");
    expect(withoutPlaid).not.toContain("subscriptions");

    const withPlaid = keys({ archived: new Set(), features: new Set(["plaid"]), owner: true });
    expect(withPlaid).toContain("talos");
    expect(withPlaid).toContain("spending");
    expect(withPlaid).toContain("subscriptions");
    expect(withPlaid).toContain("content");
    expect(withPlaid).toContain("journal");

    expect(keys({ archived: new Set(["talos", "content", "journal"]), features: new Set(["plaid"]), owner: true })).not.toContain("talos");
    expect(keys({ archived: new Set(["content", "journal"]), features: new Set(["plaid"]), owner: true })).not.toContain("content");
    expect(keys({ archived: new Set(["content", "journal"]), features: new Set(["plaid"]), owner: true })).not.toContain("journal");
  });

  it("ChatPage uses visibleChatTabs with useIsOwner", () => {
    const src = readFileSync("app/chat/page.tsx", "utf8");
    expect(src).toContain("visibleChatTabs({ archived, features, owner })");
    expect(src).toContain("useIsOwner()");
  });
});
