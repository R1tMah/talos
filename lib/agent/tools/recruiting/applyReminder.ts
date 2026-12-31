import type { Json } from "@/lib/database.types";
import type { Db } from "../Db";
import { rpc } from "../rpc";

/** apply_application_reminder: checks a "to apply" entry off by recording its application. not_found when it closed meanwhile. */
export const applyReminder = (db: Db, a: { id: Json; date: Json }, tool: string) =>
  rpc(db, "apply_application_reminder", { p_id: a.id, p_date: a.date, p_tool: tool });
