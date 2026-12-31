import type { Db } from "../Db";
import { rpc } from "../rpc";

/** A "To apply" entry. { status: "conflict" } when the same company and position is already open. */
export const saveApplicationReminder = (db: Db, a: { company: unknown; position: unknown; date: unknown }, tool: string) =>
  rpc(db, "add_application_reminder", { p_company: a.company, p_position: a.position, p_date: a.date, p_tool: tool });
