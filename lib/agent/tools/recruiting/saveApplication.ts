import type { Db } from "../Db";
import { rpc } from "../rpc";
import type { ApplicationWrite } from "./ApplicationWrite";

/** save_application: a new application row. */
export const saveApplication = (db: Db, a: ApplicationWrite, tool: string) =>
  rpc(db, "save_application", {
    p_company: a.company, p_position: a.position, p_applied_date: a.applied_date, p_status: a.status, p_tool: tool,
  });
