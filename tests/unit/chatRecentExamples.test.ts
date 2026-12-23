import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { emptyState } from "@/lib/chat/emptyState";
import { loadRecentExamples } from "@/lib/chat/loadRecentExamples";
import { loadRecentSavedMeals } from "@/lib/chat/loadRecentSavedMeals";
import type { Database } from "@/lib/database.types";

const older = "2026-12-21T18:20:00Z";
const newer = "2026-12-22T18:20:00Z";

describe("recent Chat examples", () => {
  it("requests the newest live row from each enabled tracker and preserves fallbacks", async () => {
    const calls = new Map<string, URLSearchParams>();
    const db = createClient<Database>("https://talos.test", "test", {
      global: { fetch: async (input) => {
        const url = new URL(String(input));
        const table = url.pathname.split("/").at(-1) ?? "";
        calls.set(table, url.searchParams);
        const data = table === "weights" ? [{ weight_lb: 172.5 }]
          : table === "journals" ? [{ name: "Older", notes: [{ created_at: older }] }, { name: "Recent", notes: [{ created_at: newer }] }]
            : table === "notes" ? [{ created_at: older }]
              : [];
        return Response.json(data);
      } },
    });
    const recent = await loadRecentExamples(db, {
      weight: true, applications: true, leetcode: false, experiences: false,
      spending: false, nutrition: false, personal: true, aiOff: false,
    });
    expect([...calls.keys()].sort()).toEqual(["applications", "journals", "notes", "weights"]);
    for (const table of ["applications", "notes", "weights"]) {
      expect(calls.get(table)?.get("deleted_at")).toBe("is.null");
      expect(calls.get(table)?.get("order")).toMatch(/^created_at\.desc/);
      expect(calls.get(table)?.get("limit")).toBe("1");
    }
    expect(calls.get("journals")?.get("notes.deleted_at")).toBe("is.null");
    expect(calls.get("journals")?.get("notes.order")).toBe("created_at.desc");
    expect(calls.get("journals")?.get("notes.limit")).toBe("1");
    const result = emptyState({
      ...recent, enabledTrackers: new Set(["weight", "applications", "personal"]),
      aiOff: false, isNewUser: false, savedMeals: [],
    });
    expect(result.pills.map(({ text }) => text)).toEqual(["today", "172.5", "applied to Stripe", "Recent: "]);
  });

  it("uses a renamed meal's log by ID and a legacy log by name", async () => {
    const db = createClient<Database>("https://talos.test", "test", {
      global: { fetch: async (input) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/saved_meals")) {
          expect(url.searchParams.get("food_log.limit")).toBe("1");
          expect(url.searchParams.get("food_log.deleted_at")).toBe("is.null");
          return Response.json([
            { name: "A never used", food_log: [] },
            { name: "Renamed", food_log: [{ created_at: newer }] },
            { name: "Legacy", food_log: [] },
          ]);
        }
        expect(url.searchParams.get("saved_meal_id")).toBe("is.null");
        return Response.json([{ saved_meal_name: "LEGACY", created_at: older }]);
      } },
    });
    expect((await loadRecentSavedMeals(db)).map(({ name }) => name)).toEqual(["Renamed", "Legacy", "A never used"]);
  });
});
