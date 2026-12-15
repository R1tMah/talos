"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Database, Json } from "./database.types";
import { dataChanged, useDataChanged } from "./undo";

type Row = Database["public"]["Tables"]["beta_candidates"]["Row"];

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
  updates: string;
  feedback: string;
  status: BetaCandidateStatus;
  createdAt: string;
  updatedAt: string;
}

export type BetaCandidateWriteResult =
  | { status: "saved" }
  | { status: "invalid" | "refused" | "not_found"; detail: string }
  | { status: "failed" };

const toCandidate = (r: Row): BetaCandidate => ({
  id: r.id,
  name: r.name,
  contact: r.contact,
  notes: r.notes,
  updates: r.updates ?? "",
  feedback: r.feedback ?? "",
  status: (CANDIDATE_STATUSES.includes(r.status as BetaCandidateStatus) ? r.status : "candidate") as BetaCandidateStatus,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** All live beta candidates, newest first; null when the read fails. */
export async function loadBetaCandidates(): Promise<BetaCandidate[] | null> {
  const res = await createClient()
    .from("beta_candidates")
    .select("*")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .order("name", { ascending: true });
  return res.error ? null : res.data.map(toCandidate);
}

/** Owner's list of potential beta testers. Reloads automatically on writes. */
export function useBetaCandidates(enabled = true) {
  const [data, setData] = useState<BetaCandidate[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const rows = await loadBetaCandidates();
    setFailed(!rows);
    if (rows) setData(rows);
  }, [enabled]);

  useDataChanged(reload);
  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);

  return { data, failed, reload };
}

function parse(res: { data: Json | null; error: unknown }): BetaCandidateWriteResult {
  const out = res.data as { status?: string; detail?: string } | null;
  if (res.error || !out) return { status: "failed" };
  if (out.status === "saved") {
    dataChanged();
    return { status: "saved" };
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
  updates?: string;
  feedback?: string;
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
        p_updates: c.updates ?? "",
        p_feedback: c.feedback ?? "",
      }),
    ),
  update: async (id: string, c: BetaCandidateInput) =>
    parse(
      await createClient().rpc("update_beta_candidate", {
        p_id: id,
        p_name: c.name,
        p_contact: c.contact ?? undefined,
        p_notes: c.notes,
        p_status: c.status,
        p_updates: c.updates ?? "",
        p_feedback: c.feedback ?? "",
      }),
    ),
  remove: async (id: string) => parse(await createClient().rpc("remove_beta_candidate", { p_id: id })),
};
