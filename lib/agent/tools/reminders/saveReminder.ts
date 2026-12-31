import type { Db } from "../Db";
import { rpc } from "../rpc";

/** A general reminder. `surface` is its "show from" day (a long-term reminder); left out, it's an ordinary one. */
export const saveReminder = (db: Db, a: { body: unknown; due: unknown; date: unknown; surface?: unknown }, tool: string) =>
  rpc(db, "add_reminder", {
    p_body: a.body, p_due: a.due, p_date: a.date, ...(a.surface !== undefined ? { p_surface: a.surface } : {}), p_tool: tool,
  });
