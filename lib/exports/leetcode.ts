import { createClient } from "@/utils/supabase/client";
import { toHM } from "../date";
import { defineExport } from "./defineExport";
import { rowsOrThrow } from "./rowsOrThrow";

const s = (v: unknown) => (v == null ? "" : String(v));

export const leetcode = defineExport({
  key: "leetcode", label: "LeetCode", group: "Interviews", order: "newest first", archive: "leetcode",
  load: async () => {
    const rows = rowsOrThrow(
      await createClient().from("leetcode_log").select("*").is("deleted_at", null)
        .order("logical_date", { ascending: false }).order("created_at", { ascending: false }),
    );
    return {
      table: {
        title: "LeetCode",
        columns: [
          { key: "date", label: "Date" }, { key: "time", label: "Time" }, { key: "problem", label: "Problem" },
          { key: "difficulty", label: "Difficulty" }, { key: "result", label: "Result" }, { key: "minutes", label: "Minutes" },
          { key: "topic", label: "Topic" }, { key: "hints", label: "Hints" }, { key: "redo", label: "Redo" },
          { key: "inferred", label: "Inferred" }, { key: "notes", label: "Notes" },
        ],
        rows: rows.map((r) => ({
          date: r.logical_date, time: toHM(new Date(r.created_at)), problem: r.title, difficulty: s(r.difficulty), result: s(r.result),
          minutes: s(r.minutes), topic: s(r.topic), hints: s(r.hints), redo: r.redo ? "yes" : "", inferred: r.inferred ? "yes" : "",
          notes: s(r.notes),
        })),
        body: "notes",
      },
    };
  },
});
