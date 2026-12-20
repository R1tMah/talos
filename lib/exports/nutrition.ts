import { createClient } from "@/utils/supabase/client";
import { toHM } from "../date";
import { defineExport } from "./defineExport";
import { rowsOrThrow } from "./rowsOrThrow";

const s = (v: unknown) => (v == null ? "" : String(v));

export const nutrition = defineExport({
  key: "nutrition", label: "Nutrition", group: "Nutrition", order: "newest first", archive: "nutrition",
  load: async () => {
    const rows = rowsOrThrow(
      await createClient().from("food_log").select("*").is("deleted_at", null)
        .order("logical_date", { ascending: false }).order("created_at", { ascending: false }),
    );
    return {
      table: {
        title: "Nutrition",
        columns: [
          { key: "date", label: "Date" }, { key: "time", label: "Time" }, { key: "name", label: "Food" },
          { key: "cal", label: "kcal" }, { key: "p", label: "Protein g" },
          { key: "carbs", label: "Carbs g" }, { key: "fat", label: "Fat g" }, { key: "portions", label: "Portions" },
          { key: "source", label: "Source" },
        ],
        rows: rows.map((r) => ({
          date: r.logical_date, time: toHM(new Date(r.created_at)), name: r.description, cal: s(r.calories), p: s(r.protein_g),
          carbs: s(r.carbs_g), fat: s(r.fat_g),
          portions: r.amount == null ? "" : `${Number(r.amount)} ${r.unit ?? "serving"}`, source: r.source,
        })),
      },
    };
  },
});
