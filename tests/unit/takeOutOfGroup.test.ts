import { expect, it } from "vitest";
import { takeOutOfGroup } from "@/lib/takeOutOfGroup";
import type { TrackerGroup } from "@/lib/trackerGroup";

const group = (memberIds: string[]) => ({ id: "g1", name: "Weight + Lifts", icon: "grid", memberIds, rows: {} }) as unknown as TrackerGroup;

it("keeps the group, minus the card, while two or more stay", () => {
  expect(takeOutOfGroup(group(["weight", "lifts", "runs"]), "lifts")).toEqual({ name: "Weight + Lifts", icon: "grid", memberIds: ["weight", "runs"], rows: {} });
});

it("breaks the group up rather than leave one card in it", () => {
  expect(takeOutOfGroup(group(["weight", "lifts"]), "lifts")).toBeNull();
});
