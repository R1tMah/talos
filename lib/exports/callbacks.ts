import { createClient } from "@/utils/supabase/client";
import { defineExport } from "./defineExport";
import { rowsOrThrow } from "./rowsOrThrow";

const s = (v: unknown) => (v == null ? "" : String(v));

export const callbacks = defineExport({
  key: "callbacks", label: "Callbacks", group: "Recruiting", order: "newest first", archive: "callbacks",
  load: async () => {
    const rows = rowsOrThrow(
      await createClient().from("callbacks").select("*").is("deleted_at", null)
        .order("logical_date", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
    );
    return {
      table: {
        title: "Callbacks",
        columns: [
          { key: "date", label: "Date" }, { key: "company", label: "Company" }, { key: "kind", label: "Type" },
          { key: "outcome", label: "Outcome" }, { key: "score", label: "Score" }, { key: "debrief", label: "Debrief" },
        ],
        rows: rows.map((r) => ({
          date: s(r.logical_date), company: r.company, kind: r.kind, outcome: s(r.outcome), score: s(r.score), debrief: s(r.debrief),
        })),
        body: "debrief",
      },
    };
  },
});
