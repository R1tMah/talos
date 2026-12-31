import type { Json } from "@/lib/database.types";
import type { Db } from "../Db";
import type { RpcOut } from "../RpcOut";
import { rpc } from "../rpc";

/** log_callback: an OA, interview or recruiter call. Its result says whether the company has an application. */
export const saveCallback = (
  db: Db, a: { date: Json; company: Json; kind: Json; score: Json; outcome: Json; debrief: Json }, tool: string,
) =>
  rpc(db, "log_callback", {
    p_date: a.date, p_company: a.company, p_kind: a.kind, p_score: a.score, p_outcome: a.outcome, p_debrief: a.debrief, p_tool: tool,
  }) as Promise<(RpcOut & { has_application?: boolean }) | null>;
