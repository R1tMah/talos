"use client";

import { useCallback, useEffect, useState } from "react";
import type { OpportunityContact } from "@/lib/contacts/Contact";
import { loadOpportunityContacts } from "@/lib/contacts/loadOpportunityContacts";
import { useDataChanged } from "@/lib/undo";

export type JobContacts = {
  /** "loading" only before the first answer: the section shows nothing until it knows contacts exist here. */
  state: "loading" | "ready" | "unavailable" | "failed";
  rows: OpportunityContact[];
  reload: () => Promise<void>;
};

/** The contacts linked to a job (either of its ids), reloaded after any write, Undo or Redo. */
export function useJobContacts(recordId: string): JobContacts {
  const [state, setState] = useState<JobContacts["state"]>("loading");
  const [rows, setRows] = useState<OpportunityContact[]>([]);

  const reload = useCallback(async () => {
    const r = await loadOpportunityContacts(recordId);
    if (r.status === "unavailable") return setState("unavailable");
    if (r.status !== "ready") return setState("failed");
    setRows(r.data);
    setState("ready");
  }, [recordId]);

  useDataChanged(reload);
  useEffect(() => {
    void reload();
  }, [reload]);

  return { state, rows, reload };
}
