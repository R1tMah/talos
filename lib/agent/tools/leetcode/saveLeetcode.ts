import type { Json } from "@/lib/database.types";
import type { Db } from "../Db";
import { rpc } from "../rpc";

/** log_leetcode: one attempt, resolved against the catalog by the database (ambiguous when the name matches several). */
export const saveLeetcode = (
  db: Db,
  a: { date: Json; title: Json; minutes: Json; hints: Json; result: Json; redo: Json; notes: Json; difficulty: Json; topic: Json },
  tool: string,
) =>
  rpc(db, "log_leetcode", {
    p_date: a.date, p_title: a.title, p_minutes: a.minutes, p_hints: a.hints, p_result: a.result, p_redo: a.redo,
    p_notes: a.notes, p_difficulty: a.difficulty, p_topic: a.topic, p_inferred: true, p_tool: tool,
  });
