// Chat never writes to an archived tab. Which tab a tool writes to is named here,
// once; tools that aren't listed (weight, food, saved meals) belong to tabs that
// can't be archived.
import { OWNER_ONLY_TABS } from "@/lib/ownerOnlyTabs";
import { tabLabel, type TabKey } from "@/lib/tabs";
import type { Db } from "./tools";

const TOOL_TAB: Record<string, TabKey> = {
  log_weight: "weight",
  log_food: "nutrition",
  log_food_estimate: "nutrition",
  log_saved_meal: "nutrition",
  save_meal: "nutrition",
  save_food: "nutrition",
  log_leetcode: "leetcode",
  log_run: "runs",
  add_application: "applications",
  plan_application: "applications",
  update_application: "applications",
  apply_application_update: "applications",
  log_callback: "callbacks",
};

/** The archivable tab a tool call (or stored proposal) writes to, if any. */
export function tabOf(tool: string, args: Record<string, unknown>): TabKey | null {
  if (tool === "add_note") {
    if (args.kind === "personal" || args.kind === "talos") return args.kind;
    return null;
  }
  return TOOL_TAB[tool] ?? null;
}

/** Anyone but the owner can't unarchive an owner-only tab, so they're told why instead (and where ideas go). Unknown counts as not the owner. */
export const archivedMessage = (tab: TabKey, owner?: boolean) =>
  owner || !OWNER_ONLY_TABS.includes(tab)
    ? `${tabLabel(tab)} is archived. Unarchive it to log there.`
    : tab === "talos"
      ? `${tabLabel(tab)} is the owner's own list, so nothing was saved. Send ideas for TALOS from Settings > Help > Send feedback.`
      : `${tabLabel(tab)} isn't part of the beta yet, so nothing was saved.`;

/** Archived tabs from the settings row. A failed read counts as none archived. */
export async function loadArchived(db: Db): Promise<ReadonlySet<string>> {
  try {
    const { data } = await db.from("settings").select("archived_tabs").eq("id", 1).single();
    return new Set(data?.archived_tabs ?? []);
  } catch {
    return new Set();
  }
}
