"use client";

import { createClient } from "@/utils/supabase/client";
import { parseLoggedWrite, type LoggedWrite } from "../recruiting/parseLoggedWrite";
import { interviewsApi } from "./interviewsApi";
import { mergeLoggedWrites } from "./mergeLoggedWrites";

export interface PastEvent {
  company: string;
  kind: string;
  date: string | null;
  score: string | null;
  outcome: string | null;
  /** Verbatim; empty is stored as none, like a callback logged without one. */
  debrief: string;
  /** A job the user picked to link it to (application or to-apply id). Needs the events migration. */
  recordId?: string | null;
}

/**
 * Something that already happened, logged as callbacks always were (log_callback, which links
 * it to the one application of that company when there is one), then linked to the job the user
 * picked, if any. One Undo reverts both. `linkProblem`: saved, but the link wasn't.
 */
export async function logPastEvent(e: PastEvent): Promise<{ write: LoggedWrite; linkProblem: LoggedWrite | null }> {
  const logged = parseLoggedWrite(await createClient().rpc("log_callback", {
    p_date: e.date as string, p_company: e.company, p_kind: e.kind, p_score: (e.score ?? null) as string,
    p_outcome: (e.outcome ?? null) as string, p_debrief: (e.debrief || null) as string,
  }));
  if (logged.status !== "saved" || !e.recordId) return { write: logged, linkProblem: null };
  const id = (logged.row as { id?: string } | null)?.id;
  if (!id) return { write: logged, linkProblem: { status: "failed" } };
  const linked = await interviewsApi.link(id, e.recordId);
  return linked.status === "saved" ? { write: mergeLoggedWrites(logged, linked), linkProblem: null } : { write: logged, linkProblem: linked };
}
