"use client";

import { createClient } from "@/utils/supabase/client";
import type { SeasonJournalPick } from "./SeasonJournalPick";

/** Picks (`on`) or unpicks one journal for a season, as one undoable action. True when saved. */
export async function setSeasonJournal(pick: SeasonJournalPick, on: boolean): Promise<boolean> {
  const { data, error } = await createClient().rpc("set_season_journal", {
    p_season_id: pick.seasonId, p_kind: pick.kind, p_journal_id: pick.journalId as string, p_on: on,
  });
  return !error && (data as { status?: string } | null)?.status === "saved";
}
