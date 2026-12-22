"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { SeasonJournalPick } from "./SeasonJournalPick";
import { applySeasonJournalPick } from "./applySeasonJournalPick";
import { setSeasonJournal } from "./setSeasonJournal";
import { useDataChanged } from "./undo";

/** Every season's live journal picks (one small read for all seasons); null until loaded. */
export function useSeasonJournalPicks() {
  const [picks, setPicks] = useState<SeasonJournalPick[] | null>(null);
  const [failed, setFailed] = useState(false);

  const readVersion = useRef(0);

  const reload = useCallback(async () => {
    const version = ++readVersion.current;
    const { data, error } = await createClient().from("season_journals").select("season_id, kind, journal_id").is("deleted_at", null);
    if (version !== readVersion.current) return;
    setFailed(Boolean(error));
    if (!error) setPicks(data.map((r) => ({ seasonId: r.season_id, kind: r.kind as SeasonJournalPick["kind"], journalId: r.journal_id })));
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  const savePick = useCallback(async (pick: SeasonJournalPick, on: boolean) => {
    if (!await setSeasonJournal(pick, on)) return false;
    setPicks((saved) => applySeasonJournalPick(saved ?? [], pick, on));
    void reload();
    return true;
  }, [reload]);

  return { picks, failed, reload, savePick };
}
