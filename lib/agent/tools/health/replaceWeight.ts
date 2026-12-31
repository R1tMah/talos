import type { Json } from "@/lib/database.types";
import type { Db } from "../Db";
import { rpc } from "../rpc";
import type { WeightWrite } from "./WeightWrite";

/** update_weight: replaces an existing weight row's fields, logged as an edit (Undo restores the old value). Null on a database error. */
export async function replaceWeight(db: Db, w: { id: Json; date: Json; weight_lb: Json; note: Json }, tool: string): Promise<WeightWrite | null> {
  return rpc(db, "update_weight", { p_id: w.id, p_date: w.date, p_weight_lb: w.weight_lb, p_note: w.note, p_tool: tool });
}
