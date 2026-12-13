import { createClient } from "@/utils/supabase/client";
import { toHM } from "../date";
import type { TabExport } from "../exportTab";
import type { NoteKind } from "../notesData";
import { tabLabel } from "../tabs";
import { rowsOrThrow } from "./rowsOrThrow";

/** A notepad's entries (one built-in `notes.kind`), newest first, each entry's text under its date. */
export async function notepadExport(kind: Exclude<NoteKind, "custom">): Promise<{ table: TabExport }> {
  const rows = rowsOrThrow(
    await createClient().from("notes").select("*").eq("kind", kind).is("deleted_at", null)
      .order("logical_date", { ascending: false }).order("created_at", { ascending: false }),
  );
  return {
    table: {
      title: tabLabel(kind),
      columns: [{ key: "date", label: "Date" }, { key: "time", label: "Time" }, { key: "text", label: "Text" }],
      rows: rows.map((r) => ({ date: r.logical_date, time: toHM(new Date(r.created_at)), text: r.body })),
      body: "text",
    },
  };
}
