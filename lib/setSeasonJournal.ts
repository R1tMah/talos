"use client";

import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import type { SeasonJournalPick } from "./SeasonJournalPick";
import { announceWrite } from "./undo";

/** Picks (`on`) or unpicks one journal for a season, as one undoable action. True when saved. */
export async function setSeasonJournal(pick: SeasonJournalPick, on: boolean): Promise<boolean> {
  const { data, error } = await createClient().rpc("set_season_journal", {
    p_season_id: pick.seasonId, p_kind: pick.kind, p_journal_id: pick.journalId as string, p_on: on,
  });
  const out = data as { status?: string; row?: Json; action_id?: string | null } | null;
  if (error || out?.status !== "saved") return false;
  announceWrite("season_journals", out);
  return true;
}
