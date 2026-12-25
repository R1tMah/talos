"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";

export interface DebriefDraft {
  organization: string;
  kind: string;
  /** null: the user's today, whenever the page is reopened. */
  date: string | null;
  /** Verbatim. */
  text: string;
  /** The picked job's opportunity id. */
  jobId: string | null;
}

const isDraft = (d: unknown): d is DebriefDraft => {
  if (!d || typeof d !== "object") return false;
  const x = d as Record<string, unknown>;
  return typeof x.organization === "string" && typeof x.kind === "string" && typeof x.text === "string"
    && (x.date === null || typeof x.date === "string") && (x.jobId === null || typeof x.jobId === "string");
};

/**
 * A new debrief kept on this device until its callback is saved, so leaving the page (or the app
 * being killed) loses nothing. Per signed-in user and per `scope` (where it was started: the
 * Callbacks list or one job). A draft with no text isn't kept. `restored` is read once the
 * session is known (`ready`).
 */
export function useDebriefDraft(scope: string) {
  const key = useRef<string | null>(null);
  const [state, setState] = useState<{ ready: boolean; restored: DebriefDraft | null }>({ ready: false, restored: null });

  useEffect(() => {
    let active = true;
    void createClient().auth.getSession().then(({ data }) => {
      if (!active) return;
      key.current = data.session ? JSON.stringify(["talos.debrief.draft", data.session.user.id, scope]) : null;
      let restored: DebriefDraft | null = null;
      try {
        const raw = key.current && localStorage.getItem(key.current);
        const parsed = raw ? JSON.parse(raw) : null;
        if (isDraft(parsed) && parsed.text) restored = parsed;
      } catch {
        // Unreadable storage: start blank rather than not at all.
      }
      setState({ ready: true, restored });
    }, () => active && setState({ ready: true, restored: null }));
    return () => {
      active = false;
    };
  }, [scope]);

  const write = useCallback((d: DebriefDraft) => {
    try {
      if (!key.current) return;
      if (d.text) localStorage.setItem(key.current, JSON.stringify(d));
      else localStorage.removeItem(key.current);
    } catch {
      // Storage full or blocked: the text is still on screen.
    }
  }, []);

  const clear = useCallback(() => {
    try {
      if (key.current) localStorage.removeItem(key.current);
    } catch {}
  }, []);

  return { ...state, write, clear };
}
