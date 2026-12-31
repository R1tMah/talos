import { logicalToday } from "@/lib/date";
import { REVIEW_LABEL } from "@/lib/seasonReviewLabel";
import { seasonsApi } from "@/lib/seasonsData";
import { createClient } from "@/utils/supabase/client";
import { recapShownKey } from "./recapShownKey";
import type { SeasonRecapActions } from "./SeasonRecapActions";

/** The recap's choices for real. `go` navigates (the router's push). */
export function realRecapActions(go: (path: string) => void): SeasonRecapActions {
  return {
    preview: false,
    markSeen: async (season) => {
      if (!season.endsOn) return;
      // Also for this session: if the write fails (offline, say), the recap still won't reopen until the next visit.
      try {
        sessionStorage.setItem(recapShownKey(season.id, season.endsOn), "1");
      } catch {}
      await createClient().rpc("mark_season_recap_seen", { p_season_id: season.id, p_ends_on: season.endsOn });
    },
    saveReview: async (season, text) => (await seasonsApi.addNote(season.id, logicalToday(), text, REVIEW_LABEL)).status === "saved",
    extend: async (season, endsOn) => {
      const res = await seasonsApi.setDates(season.id, season.startsOn, endsOn);
      return res.status === "saved" ? "saved" : res.status === "invalid" ? "invalid" : "failed";
    },
    leave: (path) => go(path),
  };
}
