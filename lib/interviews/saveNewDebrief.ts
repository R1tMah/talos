"use client";

import type { LoggedWriteSaved } from "../recruiting/parseLoggedWrite";
import { loggedWriteProblem } from "../recruiting/loggedWriteProblem";
import { logPastEvent } from "./logPastEvent";

export interface NewDebrief {
  organization: string;
  kind: string;
  date: string;
  /** Verbatim. */
  text: string;
  /** The job to link it to (logPastEvent), or null. */
  recordId: string | null;
  /** The picked job's organization, used when the field was left empty. */
  jobOrganization: string | null;
}

export type NewDebriefResult =
  | { problem: string }
  | { callbackId: string | null; label: string; write: LoggedWriteSaved; linkProblem: string | null };

/**
 * A callback created with its debrief in one write (log_callback, then the job link when one was
 * picked; one Undo for both). Nothing is written without a kind and an organization.
 */
export async function saveNewDebrief(d: NewDebrief): Promise<NewDebriefResult> {
  const kind = d.kind.trim();
  const company = d.organization.trim() || d.jobOrganization?.trim() || "";
  if (!kind) return { problem: "Pick a kind, then Done again. Your notes are kept." };
  if (!company) return { problem: "Add the organization, then Done again. Your notes are kept." };
  const { write, linkProblem } = await logPastEvent({
    company, kind, date: d.date || null, score: null, outcome: null, debrief: d.text, recordId: d.recordId,
  });
  if (write.status !== "saved") return { problem: `${loggedWriteProblem(write)} Your notes are kept.` };
  const id = (write.row as { id?: unknown } | null)?.id;
  return {
    callbackId: typeof id === "string" ? id : null,
    label: `${kind}, ${company}`,
    write,
    linkProblem: linkProblem && loggedWriteProblem(linkProblem),
  };
}
