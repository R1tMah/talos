// The first-load grouping runs once per account, never in the owner's onboarding preview, and an
// ungroup in onboarding's dashboard step (the marker stays in the order) doesn't bring it back.
import { describe, expect, it } from "vitest";
import { createDraftGroup } from "@/lib/createDraftGroup";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import { editDraftGroup } from "@/lib/editDraftGroup";
import { moveDraftCard } from "@/lib/moveDraftCard";
import { reorderDashboardSection } from "@/lib/reorderDashboardSection";
import { setDraftArchived } from "@/lib/setDraftArchived";
import { ungroupDraftGroup } from "@/lib/ungroupDraftGroup";
import { SEED_MARKER } from "@/lib/seedGroups";
import { seedNeeded } from "@/lib/seedNeeded";

describe("seedNeeded", () => {
  it("waits for the order to load", () => {
    expect(seedNeeded(null)).toBe(false);
  });
  it("runs for an account whose order has no marker, a brand-new one included", () => {
    expect(seedNeeded([])).toBe(true);
    expect(seedNeeded(["weight", "nutrition"])).toBe(true);
  });
  it("doesn't run again once the marker is saved", () => {
    expect(seedNeeded(["group:1", SEED_MARKER])).toBe(false);
  });
  it("never runs in the preview", () => {
    expect(seedNeeded([], true)).toBe(false);
  });
  it("a reorder in the editor keeps the marker, so nothing re-seeds after onboarding's edit", () => {
    const order = ["weight", "group:a", "nutrition", SEED_MARKER];
    expect(seedNeeded(reorderDashboardSection(order, ["nutrition", "weight"]))).toBe(false);
  });

  it("ungrouping a seeded group, or any other draft change, keeps the marker, so it isn't seeded again", () => {
    const G = "aaaaaaaa-0000-4000-8000-000000000000";
    const seeded: DashboardDraft = {
      order: [`group:${G}`, "nutrition", SEED_MARKER],
      groups: [{ id: G, name: "Weight", icon: "scale", memberIds: ["weight", "lifts"], rows: {} }],
      homeCards: {},
      archived: [],
    };
    const ops: [string, (d: DashboardDraft) => DashboardDraft][] = [
      ["ungroup", (d) => ungroupDraftGroup(d, G)],
      ["create", (d) => createDraftGroup(d, { id: "bbbbbbbb-0000-4000-8000-000000000000", name: "Health", icon: "grid", memberIds: ["lifts", "nutrition"], rows: {} })],
      ["edit", (d) => editDraftGroup(d, G, { name: "Body", icon: "scale", memberIds: ["weight"], rows: {} })],
      ["move", (d) => moveDraftCard(d, "nutrition", "once")],
      ["archive", (d) => setDraftArchived(d, "lifts", true)],
    ];
    for (const [name, op] of ops) expect(seedNeeded(op(seeded).order), name).toBe(false);
  });
});
