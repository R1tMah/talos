"use client";

import { createClient } from "@/utils/supabase/client";
import { parseLoggedWrite } from "../recruiting/parseLoggedWrite";

export interface PrepEntryInput {
  date: string;
  durationMinutes: number | null;
  quantity: number | null;
  unit: string | null;
  notes: string | null;
  resources: string | null;
}

const n = <T,>(v: T | null | undefined) => (v ?? null) as T;

/**
 * Preparation log writes (contract §3). Each returns a LoggedWrite without a toast: show one with
 * announceLoggedWrite, then reload. Type names that clash (any case) come back as `conflict`
 * with the existing type.
 */
export const prepApi = {
  addType: async (name: string) => parseLoggedWrite(await createClient().rpc("add_prep_activity_type", { p_name: name })),
  renameType: async (id: string, name: string) => parseLoggedWrite(await createClient().rpc("rename_prep_activity_type", { p_id: id, p_name: name })),
  archiveType: async (id: string, archived: boolean) =>
    parseLoggedWrite(await createClient().rpc("archive_prep_activity_type", { p_id: id, p_archived: archived })),
  /** The whole list (archived included), each id once, in the new order. */
  reorderTypes: async (ids: string[]) => parseLoggedWrite(await createClient().rpc("reorder_prep_activity_types", { p_ids: ids })),
  /** `activity` is a type's id, or a name (a suggestion, or new): the type is found or made in the same write. */
  log: async (activity: { id: string } | { name: string }, e: PrepEntryInput, recordId?: string | null) =>
    parseLoggedWrite(await createClient().rpc("log_prep_entry", {
      p_date: e.date, p_activity_type_id: n("id" in activity ? activity.id : null), p_activity_name: n("name" in activity ? activity.name : null),
      p_duration_minutes: n(e.durationMinutes), p_quantity: n(e.quantity), p_unit: n(e.unit), p_notes: n(e.notes), p_resources: n(e.resources),
      p_record_id: n(recordId),
    })),
  /**
   * Every field. `link`: "keep" leaves the stored opportunity as it is (even one that no longer
   * resolves), null unlinks, or an application/to-apply id links.
   */
  update: async (id: string, typeId: string, e: PrepEntryInput, link: "keep" | string | null) =>
    parseLoggedWrite(await createClient().rpc("update_prep_entry", {
      p_id: id, p_date: e.date, p_activity_type_id: typeId, p_duration_minutes: e.durationMinutes, p_quantity: e.quantity, p_unit: e.unit,
      p_notes: e.notes, p_resources: e.resources, p_record_id: link === "keep" ? null : link, p_keep_link: link === "keep",
    })),
  remove: async (id: string) => parseLoggedWrite(await createClient().rpc("remove_prep_entry", { p_id: id })),
};
