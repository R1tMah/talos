"use client";

import { seasonsApi, type Season } from "@/lib/seasonsData";

/**
 * The season step's save. With no season yet it adds one, starting today. Coming back to the
 * step finds the one it added (`existing`) and edits it instead, writing only what changed,
 * so going back and forth never makes a second season.
 */
export async function saveSeason(
  existing: Season | null,
  s: { name: string; plan: string; starts: string; ends: string | null },
): Promise<{ status: "saved"; id: string; added: boolean } | { status: "invalid" | "failed" }> {
  if (!existing) {
    const res = await seasonsApi.add(s.name, s.plan, s.starts, s.ends);
    if (res.status === "saved" && res.id) return { status: "saved", id: res.id, added: true };
    return { status: res.status === "invalid" ? "invalid" : "failed" };
  }
  for (const write of [
    existing.name !== s.name || existing.plan !== s.plan ? () => seasonsApi.update(existing.id, s.name, s.plan) : null,
    existing.endsOn !== s.ends ? () => seasonsApi.setDates(existing.id, existing.startsOn, s.ends) : null,
  ]) {
    if (!write) continue;
    const res = await write();
    if (res.status !== "saved") return { status: res.status === "invalid" ? "invalid" : "failed" };
  }
  return { status: "saved", id: existing.id, added: false };
}
