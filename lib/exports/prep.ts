import { createClient } from "@/utils/supabase/client";
import { ExportError } from "../exportTab";
import { pageAll } from "../pageAll";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import { defineExport } from "./defineExport";
import { rowsOrThrow } from "./rowsOrThrow";

const s = (v: unknown) => (v == null ? "" : String(v));

export const prep = defineExport({
  key: "prep", label: "Preparation", group: "Recruiting", order: "newest first", archive: "prep",
  load: async () => {
    const db = createClient();
    const [types, entries, jobs] = await Promise.all([
      db.from("prep_activity_types").select("id, name"),
      pageAll(
        (after, size) => {
          const q = db.from("prep_entries").select("*").is("deleted_at", null).order("id").limit(size);
          return after ? q.gt("id", after) : q;
        },
        (r) => r.id,
      ),
      db.from("opportunities_v1").select("id, organization, role, application_id, to_apply_id"),
    ]);
    if (isMissingDbObject(types.error)) throw new ExportError("Preparation isn’t available yet.");
    if (!entries) throw new Error("export query failed");
    // Every name, archived and removed ones too: an entry reads its activity's current name.
    const nameOf = new Map(rowsOrThrow(types).map((t) => [t.id, t.name]));
    const jobOf = new Map<string, string>();
    for (const j of rowsOrThrow(jobs)) {
      const label = [j.organization, j.role].filter(Boolean).join(" · ");
      for (const id of [j.id, j.application_id, j.to_apply_id]) if (id) jobOf.set(id, label);
    }
    const rows = [...entries].sort((a, b) => b.logical_date.localeCompare(a.logical_date) || b.created_at.localeCompare(a.created_at));
    return {
      table: {
        title: "Preparation",
        columns: [
          { key: "date", label: "Date" }, { key: "activity", label: "Activity" }, { key: "minutes", label: "Minutes" },
          { key: "amount", label: "Amount" }, { key: "unit", label: "Unit" }, { key: "job", label: "Job" },
          { key: "resources", label: "Resources" }, { key: "notes", label: "Notes" },
        ],
        rows: rows.map((r) => ({
          date: r.logical_date, activity: nameOf.get(r.activity_type_id) ?? "", minutes: s(r.duration_minutes),
          amount: r.quantity == null ? "" : String(Number(r.quantity)), unit: s(r.unit),
          job: r.opportunity_id ? (jobOf.get(r.opportunity_id) ?? "Removed job") : "",
          resources: s(r.resources), notes: s(r.notes),
        })),
        body: "notes",
      },
    };
  },
});
