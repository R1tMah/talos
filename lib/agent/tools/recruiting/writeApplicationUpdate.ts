import type { Json } from "@/lib/database.types";
import type { Db } from "../Db";
import { rpc } from "../rpc";
import type { ApplicationWrite } from "./ApplicationWrite";

/**
 * update_application: replaces an application's fields, logged as an edit. The resume name is
 * no longer collected, but the function overwrites it, so callers pass the row's current one.
 */
export const writeApplicationUpdate = (db: Db, a: ApplicationWrite & { id: Json; resume_name: Json }, tool: string) =>
  rpc(db, "update_application", {
    p_id: a.id, p_company: a.company, p_position: a.position, p_applied_date: a.applied_date, p_status: a.status,
    p_resume_name: a.resume_name ?? null, p_tool: tool,
  });
