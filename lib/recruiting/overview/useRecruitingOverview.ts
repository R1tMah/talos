"use client";

import { useCallback, useEffect, useState } from "react";
import { logicalDateIn, logicalToday } from "../../date";
import { useDataChanged } from "../../undo";
import { useUserTimeZone } from "../../useUserTimeZone";
import { loadRecruitingOverview } from "./loadRecruitingOverview";
import type { RecruitingOverviewData } from "./RecruitingOverviewData";

/**
 * The overview's data, read in the user's zone (its `today` decides what's due and which events
 * are still ahead), and again after any write or Undo. A failed reload keeps what was shown.
 */
export function useRecruitingOverview(entries: readonly string[]) {
  const zone = useUserTimeZone();
  const today = zone ? logicalDateIn(zone) : logicalToday();
  const [data, setData] = useState<RecruitingOverviewData | null>(null);
  const [failed, setFailed] = useState(false);
  const key = entries.join(",");
  const reload = useCallback(async () => {
    if (zone === undefined) return;
    const d = await loadRecruitingOverview(key.split(","), zone ? logicalDateIn(zone) : logicalToday());
    setFailed(!d);
    if (d) setData(d);
  }, [key, zone]);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, failed, reload, today, zone: zone ?? null };
}
