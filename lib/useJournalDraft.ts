"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";

type Draft = { title: string; body: string; date: string; destination: string; formatted: boolean };

export function useJournalDraft(scope: string, restore: (value: Draft) => void) {
  const key = useRef<string | null>(null);
  const pending = useRef<(Draft & { id: string }) | null>(null);
  const onRestore = useRef(restore);
  onRestore.current = restore;
  const [status, setStatus] = useState("");

  function write(value: Draft) {
    pending.current = { ...value, id: pending.current?.id ?? crypto.randomUUID() };
    try {
      if (!key.current) throw new Error("Draft owner unavailable");
      localStorage.setItem(key.current, JSON.stringify(pending.current));
      setStatus("Draft saved on this device");
    } catch {
      setStatus("Draft couldn’t be saved on this device");
    }
  }

  useEffect(() => {
    let active = true;
    void createClient().auth.getSession().then(({ data }) => {
      if (!active || !data.session) return;
      key.current = JSON.stringify(["talos.journal.draft", data.session.user.id, scope]);
      if (pending.current) {
        write(pending.current);
        return;
      }
      try {
        const raw = localStorage.getItem(key.current);
        if (raw === null) return;
        const draft = JSON.parse(raw);
        if (typeof draft?.title !== "string" || typeof draft?.body !== "string" ||
          typeof draft?.date !== "string" || typeof draft?.destination !== "string" || typeof draft?.formatted !== "boolean" || typeof draft?.id !== "string") return;
        pending.current = draft;
        onRestore.current(draft);
        setStatus("Draft recovered from this device");
      } catch {
        setStatus("Draft couldn’t be read from this device");
      }
    }).catch(() => {});
    function warn(event: BeforeUnloadEvent) {
      if (pending.current) event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      active = false;
      window.removeEventListener("beforeunload", warn);
    };
  }, [scope]);

  return {
    status,
    write,
    get id() { return pending.current?.id; },
    clear() {
      try {
        if (key.current) localStorage.removeItem(key.current);
        pending.current = null;
        setStatus("");
      } catch {
        setStatus("Draft couldn’t be cleared from this device");
      }
    },
  };
}
