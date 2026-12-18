"use client";

import type { Season } from "@/lib/seasonsData";
import type { SeasonWrites } from "./SeasonWrites";

/**
 * The season form's save. With no season yet it adds one. Coming back to the form finds the one
 * it added (`existing`) and edits it instead, writing only what changed, so going back and forth
 * never makes a second season. `api` is seasonsApi, or the preview's in-memory stand-in.
 */
export async function saveSeason(
  api: SeasonWrites,
  existing: Season | null,
  s: { name: string; plan: string; starts: string | null; ends: string | null },
): Promise<{ status: "saved"; id: string; added: boolean } | { status: "invalid" | "failed" }> {
  if (!existing) {
    const res = await api.add(s.name, s.plan, s.starts, s.ends);
    if (res.status === "saved" && res.id) return { status: "saved", id: res.id, added: true };
    return { status: res.status === "invalid" ? "invalid" : "failed" };
  }
  for (const write of [
    existing.name !== s.name || existing.plan !== s.plan ? () => api.update(existing.id, s.name, s.plan) : null,
    existing.startsOn !== s.starts || existing.endsOn !== s.ends ? () => api.setDates(existing.id, s.starts, s.ends) : null,
  ]) {
    if (!write) continue;
    const res = await write();
    if (res.status !== "saved") return { status: res.status === "invalid" ? "invalid" : "failed" };
  }
  return { status: "saved", id: existing.id, added: false };
}
