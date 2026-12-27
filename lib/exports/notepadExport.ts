import { createClient } from "@/utils/supabase/client";
import { toHM } from "../date";
import type { TabExport } from "../exportTab";
import type { NoteKind } from "../notesData";
import { openForExport } from "../privateJournals/openForExport";
import { rowsOrThrow } from "./rowsOrThrow";

const NOTE_LABELS: Record<Exclude<NoteKind, "custom">, string> = {
  uncategorized: "Uncategorized",
  content: "Content",
  journal: "Work Journal",
  personal: "Personal Journal",
  talos: "Talos Improvements",
  sysdesign: "System Design Mocks",
  aiassisted: "AI-Assisted Mocks",
};

/** A notepad's entries (one built-in `notes.kind`), newest first, each entry's text under its date. */
export async function notepadExport(kind: Exclude<NoteKind, "custom">): Promise<{ table: TabExport }> {
  const rows = rowsOrThrow(
    await createClient().from("notes").select("*").eq("kind", kind).is("deleted_at", null)
      .order("logical_date", { ascending: false }).order("created_at", { ascending: false }),
  );
  const texts = await openForExport(rows.map((r) => r.body));
  return {
    table: {
      title: NOTE_LABELS[kind],
      columns: [{ key: "date", label: "Date" }, { key: "time", label: "Time" }, { key: "text", label: "Text" }],
      rows: rows.map((r, i) => ({ date: r.logical_date, time: toHM(new Date(r.created_at)), text: texts[i] })),
      body: "text",
    },
  };
}
