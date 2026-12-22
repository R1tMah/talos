"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { SeasonJournalPick } from "./SeasonJournalPick";
import { useDataChanged } from "./undo";

/** Every season's live journal picks (one small read for all seasons); null until loaded. */
export function useSeasonJournalPicks() {
  const [picks, setPicks] = useState<SeasonJournalPick[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const { data, error } = await createClient().from("season_journals").select("season_id, kind, journal_id").is("deleted_at", null);
    setFailed(Boolean(error));
    if (!error) setPicks(data.map((r) => ({ seasonId: r.season_id, kind: r.kind as SeasonJournalPick["kind"], journalId: r.journal_id })));
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { picks, failed, reload };
}
