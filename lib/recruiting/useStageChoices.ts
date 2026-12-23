"use client";

import { useCallback, useEffect, useState } from "react";
import type { StageRow } from "../opportunity/OpportunityV1";
import { useDataChanged } from "../undo";
import { readStageChoices } from "./readStageChoices";

/**
 * The user's stage choices for the status editor, reloaded after any write or Undo. Off (no
 * read) when `on` is false, so list editors that aren't statuses never touch the table.
 * 'unavailable': this database doesn't have stage choices yet. A failed reload keeps the
 * choices it had.
 */
export function useStageChoices(on: boolean) {
  const [state, setState] = useState<{ status: "loading" | "ready" | "unavailable" | "failed"; choices: readonly StageRow[] }>(
    { status: "loading", choices: [] },
  );
  const reload = useCallback(async () => {
    if (!on) return;
    const out = await readStageChoices();
    setState((was) => (out ? { status: out.available ? "ready" : "unavailable", choices: out.choices } : { status: "failed", choices: was.choices }));
  }, [on]);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  const retry = useCallback(() => {
    setState((was) => ({ status: "loading", choices: was.choices }));
    reload();
  }, [reload]);
  return { ...state, retry };
}
