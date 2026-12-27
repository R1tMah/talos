"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useDataChanged } from "@/lib/undo";
import { loadPeople } from "./loadPeople";
import { mergePeople } from "./mergePeople";
import type { PeopleData } from "./PeopleData";

/** People's data and its merged rows (owner only). Reloads on candidate writes; call `reload` after the others. */
export function usePeople(enabled: boolean) {
  const [data, setData] = useState<PeopleData | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const next = await loadPeople();
    setFailed(!next);
    if (next) setData(next);
  }, [enabled]);

  useDataChanged(reload);
  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);

  const people = useMemo(() => (data ? mergePeople(data) : null), [data]);
  return { data, people, failed, reload };
}
