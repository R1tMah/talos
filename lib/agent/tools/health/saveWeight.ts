import type { Json } from "@/lib/database.types";
import type { Db } from "../Db";
import { rpc } from "../rpc";
import type { WeightWrite } from "./WeightWrite";

/** save_weight: inserts the day's weight, or returns { status: "conflict", existing } when the day has one. Null on a database error. */
export async function saveWeight(db: Db, w: { date: Json; weight_lb: Json; note: Json }, tool: string): Promise<WeightWrite | null> {
  return rpc(db, "save_weight", { p_date: w.date, p_weight_lb: w.weight_lb, p_note: w.note, p_tool: tool });
}
