"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDataChanged } from "../undo";
import type { DocumentLoad } from "./DocumentLoad";

/**
 * A library read, made on mount and again after any write or Undo anywhere. A reload that fails
 * keeps what was shown (`stale` says so) rather than blanking the screen. `load` changes only
 * when what it reads does (a document id).
 */
export function useDocumentLoad<T>(load: () => Promise<DocumentLoad<T>>) {
  const [result, setResult] = useState<DocumentLoad<T> | null>(null);
  const [stale, setStale] = useState(false);
  const latest = useRef(0);
  const shown = useRef<DocumentLoad<T> | null>(null);
  const reload = useCallback(async () => {
    const n = ++latest.current;
    const r = await load();
    if (n !== latest.current) return;
    const keep = r.status === "failed" && shown.current?.status === "ready";
    setStale(keep);
    if (!keep) {
      shown.current = r;
      setResult(r);
    }
  }, [load]);
  useDataChanged(reload);
  useEffect(() => {
    shown.current = null;
    setResult(null);
    void reload();
  }, [reload]);
  return { result, stale, reload };
}
