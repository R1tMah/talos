"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Database, Json } from "./database.types";
import { dataChanged, useDataChanged } from "./undo";

type Row = Database["public"]["Tables"]["beta_candidates"]["Row"];
type EntryRow = Database["public"]["Tables"]["beta_candidate_entries"]["Row"];

export type BetaCandidateStatus = "candidate" | "invited" | "active" | "passed";

export const CANDIDATE_STATUSES: BetaCandidateStatus[] = ["candidate", "invited", "active", "passed"];

export const CANDIDATE_STATUS_LABELS: Record<BetaCandidateStatus, string> = {
  candidate: "Candidate",
  invited: "Invited",
  active: "Active",
  passed: "Passed",
};

export interface BetaCandidate {
  id: string;
  name: string;
  contact: string | null;
  notes: string;
  status: BetaCandidateStatus;
  accountEmail: string | null;
  statusChangedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type BetaEntryKind = "feedback" | "update" | "status";

export interface BetaEntry {
  id: string;
  candidateId: string;
  kind: BetaEntryKind;
  body: string;
  /** YYYY-MM-DD */
  notedOn: string;
  /** Split out of an old undated blob: the day is only roughly right. */
  dateApprox: boolean;
  createdAt: string;
}

export interface BetaData {
  candidates: BetaCandidate[];
  entries: BetaEntry[];
}

export type BetaCandidateWriteResult =
  | { status: "saved"; id?: string }
  | { status: "invalid" | "refused" | "not_found"; detail: string }
  | { status: "failed" };

const toCandidate = (r: Row): BetaCandidate => ({
  id: r.id,
  name: r.name,
  contact: r.contact,
  notes: r.notes,
  status: (CANDIDATE_STATUSES.includes(r.status as BetaCandidateStatus) ? r.status : "candidate") as BetaCandidateStatus,
  accountEmail: r.account_email,
  statusChangedAt: r.status_changed_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toEntry = (r: EntryRow): BetaEntry => ({
  id: r.id,
  candidateId: r.candidate_id,
  kind: r.kind as BetaEntryKind,
  body: r.body,
  notedOn: r.noted_on,
  dateApprox: r.date_approx,
  createdAt: r.created_at,
});

/**
 * Every live candidate (newest first) and every live entry, in two queries however many
 * people there are. Entries of a removed candidate are dropped. Null when either read fails.
 */
export async function loadBetaData(): Promise<BetaData | null> {
  const db = createClient();
  const [c, e] = await Promise.all([
    db.from("beta_candidates").select("*").is("deleted_at", null).order("created_at", { ascending: false }).order("name", { ascending: true }),
    db.from("beta_candidate_entries").select("*").is("deleted_at", null).order("noted_on", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  if (c.error || e.error) return null;
  const candidates = c.data.map(toCandidate);
  const live = new Set(candidates.map((x) => x.id));
  return { candidates, entries: e.data.map(toEntry).filter((x) => live.has(x.candidateId)) };
}

/** The owner's beta candidates and their entries. Reloads automatically on writes. */
export function useBetaCandidates(enabled = true) {
  const [data, setData] = useState<BetaData | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const next = await loadBetaData();
    setFailed(!next);
    if (next) setData(next);
  }, [enabled]);

  useDataChanged(reload);
  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);

  return { data, failed, reload };
}

function parse(res: { data: Json | null; error: unknown }): BetaCandidateWriteResult {
  const out = res.data as { status?: string; detail?: string; row?: { id?: string } } | null;
  if (res.error || !out) return { status: "failed" };
  if (out.status === "saved") {
    dataChanged();
    return { status: "saved", id: out.row?.id };
  }
  if (out.status === "invalid" || out.status === "refused" || out.status === "not_found") {
    return { status: out.status, detail: out.detail ?? "Failed." };
  }
  return { status: "failed" };
}

export interface BetaCandidateInput {
  name: string;
  contact: string | null;
  notes: string;
  status: BetaCandidateStatus;
}

export const betaCandidatesApi = {
  add: async (c: BetaCandidateInput) =>
    parse(
      await createClient().rpc("add_beta_candidate", {
        p_name: c.name,
        p_contact: c.contact ?? undefined,
        p_notes: c.notes,
        p_status: c.status,
      }),
    ),
  // The legacy feedback/updates blobs go as null, which keeps them as they are.
  update: async (id: string, c: BetaCandidateInput) =>
    parse(
      await createClient().rpc("update_beta_candidate", {
        p_id: id,
        p_name: c.name,
        p_contact: c.contact ?? undefined,
        p_notes: c.notes,
        p_status: c.status,
        p_updates: null,
        p_feedback: null,
      }),
    ),
  remove: async (id: string) => parse(await createClient().rpc("remove_beta_candidate", { p_id: id })),
  setStatus: async (id: string, status: BetaCandidateStatus) =>
    parse(await createClient().rpc("set_beta_candidate_status", { p_id: id, p_status: status })),
  setAccount: async (id: string, email: string) =>
    parse(await createClient().rpc("set_beta_candidate_account", { p_id: id, p_email: email })),
  addEntry: async (candidateId: string, kind: "feedback" | "update", body: string, notedOn: string) =>
    parse(await createClient().rpc("add_beta_candidate_entry", { p_candidate_id: candidateId, p_kind: kind, p_body: body, p_noted_on: notedOn })),
  updateEntry: async (id: string, body: string, notedOn: string) =>
    parse(await createClient().rpc("update_beta_candidate_entry", { p_id: id, p_body: body, p_noted_on: notedOn })),
  removeEntry: async (id: string) => parse(await createClient().rpc("remove_beta_candidate_entry", { p_id: id })),
};
