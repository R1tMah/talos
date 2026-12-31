"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { logicalToday } from "@/lib/date";
import { createClient } from "@/utils/supabase/client";
import { recapDue } from "./recapDue";
import { recapShownKey } from "./recapShownKey";

/**
 * Home calls this: when the current season has ended and its recap hasn't been seen for that end
 * date, it opens the recap, once a visit. A read that fails (season_endings not there yet, offline)
 * opens nothing: better no recap than one that keeps coming back.
 */
export function useRecapAutoOpen() {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    void (async () => {
      const db = createClient();
      const cur = await db.from("seasons").select("id, ends_on").is("deleted_at", null).order("position", { ascending: false }).limit(1);
      const s = cur.data?.[0];
      const today = logicalToday();
      if (cur.error || !s?.ends_on || !recapDue({ endsOn: s.ends_on }, [], today)) return;
      const key = recapShownKey(s.id, s.ends_on);
      try {
        if (sessionStorage.getItem(key)) return;
      } catch {}
      const seen = await db.from("season_endings").select("ends_on").eq("season_id", s.id).not("recap_seen_at", "is", null).is("deleted_at", null);
      if (seen.error || !live || !recapDue({ endsOn: s.ends_on }, seen.data.map((r) => r.ends_on), today)) return;
      try {
        sessionStorage.setItem(key, "1");
      } catch {}
      router.push("/tabs/long-term/recap");
    })();
    return () => {
      live = false;
    };
  }, [router]);
}
