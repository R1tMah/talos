// Settings' switches: Google, Plaid, Portfolio and Custom tools are the owner's alone, so no one
// else sees them (the database refuses them anyway).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: null as boolean | null }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set(["google"]) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

import { FeatureSwitches } from "@/components/FeatureSwitches";

const shown = (owner: boolean | null) => {
  state.owner = owner;
  return [...renderToStaticMarkup(createElement(FeatureSwitches)).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1].split(" ")[0]);
};

describe("feature switches in Settings", () => {
  it("someone who isn't the owner sees no feature switches", () => {
    expect(shown(false)).toEqual([]);
  });

  it("until is_owner() answers, no feature switches either", () => {
    expect(shown(null)).toEqual([]);
  });

  it("the owner sees every switch, and can flip each", () => {
    state.owner = true;
    const html = renderToStaticMarkup(createElement(FeatureSwitches));
    expect(shown(true)).toEqual(["Google", "Plaid", "Portfolio", "Custom"]);
    expect(html).not.toContain("disabled");
  });
});
