"use client";

import { useEffect, useState } from "react";
import { loadOpportunities } from "../recruiting/loadOpportunities";
import type { OpportunityChoice } from "./OpportunityChoice";
import { opportunityChoicesFrom } from "./opportunityChoicesFrom";

/** The user's jobs for a link picker, read once when a sheet opens. Null while loading, "failed" when the read fails. */
export function useOpportunityChoices() {
  const [choices, setChoices] = useState<OpportunityChoice[] | null | "failed">(null);
  useEffect(() => {
    let live = true;
    loadOpportunities().then((r) => live && setChoices(r ? opportunityChoicesFrom(r.rows) : "failed"));
    return () => {
      live = false;
    };
  }, []);
  return choices;
}
