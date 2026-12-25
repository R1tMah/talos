"use client";

import { useCallback, useEffect, useState } from "react";
import { loadOpportunities } from "../recruiting/loadOpportunities";
import { useDataChanged } from "../undo";
import type { OpportunityChoice } from "./OpportunityChoice";
import { opportunityChoicesFrom } from "./opportunityChoicesFrom";

/**
 * The user's jobs for a link picker, read once `enabled` and again after any write or Undo (an
 * applied job's record id changes). Null while loading, "failed" when the first read fails; a
 * failed reload keeps the last list. Off until the caller's own feature loaded, so a job page on
 * a database without it makes no extra reads.
 */
export function useOpportunityChoices(enabled = true) {
  const [choices, setChoices] = useState<OpportunityChoice[] | null | "failed">(null);
  const reload = useCallback(async () => {
    if (!enabled) return;
    const r = await loadOpportunities();
    setChoices((prev) => (r ? opportunityChoicesFrom(r.rows) : Array.isArray(prev) ? prev : "failed"));
  }, [enabled]);
  useDataChanged(reload);
  useEffect(() => {
    void reload();
  }, [reload]);
  return choices;
}
