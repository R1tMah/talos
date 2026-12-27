"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { PrivateJournals } from "@/lib/privateJournals/PrivateJournals";
import { FakePrivateJournalsActive } from "@/lib/privateJournals/FakePrivateJournalsActive";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";

type Status = PrivateJournals["status"];
const MODES = ["loading", "unsupported", "off", "off-cancel", "locked", "unlocked"] as const;
type Mode = (typeof MODES)[number];
const KEY = "talos.fakePrivate";
const RECOVERY_KEY = "TALOS-7Q2M-K9XD-4HNP-W3RF-8LBV-6TCJ";
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Development only: walks the private journals screens without passkeys or the database.
 * `?fakePrivate=off` (or loading, unsupported, off-cancel, locked, unlocked) starts it and it
 * stays for the tab's session; `?fakePrivate=` ends it. "off-cancel" answers Turn on as if
 * Face ID were cancelled; a recovery key unlocks only if it's the one Turn on showed.
 * In any other build it renders its children and nothing else.
 */
export function FakePrivateJournals({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV !== "development") return children;
  return <Fake>{children}</Fake>;
}

function Fake({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    const asked = new URLSearchParams(location.search).get("fakePrivate");
    if (asked !== null) {
      if ((MODES as readonly string[]).includes(asked)) sessionStorage.setItem(KEY, asked);
      else sessionStorage.removeItem(KEY);
    }
    const saved = sessionStorage.getItem(KEY) as Mode | null;
    if (saved && (MODES as readonly string[]).includes(saved)) {
      setMode(saved);
      setStatus(saved === "off-cancel" ? "off" : saved);
    }
  }, []);

  const value = useMemo<PrivateJournals>(() => ({
    status,
    turnOn: async () => {
      await wait(1500);
      if (mode === "off-cancel") return { cancelled: true };
      setStatus("unlocked");
      return { recoveryKey: RECOVERY_KEY };
    },
    unlock: async () => {
      await wait(400);
      setStatus("unlocked");
      return true;
    },
    unlockWithRecoveryKey: async (typed) => {
      await wait(400);
      const ok = typed.replace(/\s/g, "").toUpperCase() === RECOVERY_KEY;
      if (ok) setStatus("unlocked");
      return ok;
    },
    showRecoveryKey: async () => RECOVERY_KEY,
    addPasskey: async () => {
      await wait(800);
      return true;
    },
  }), [status, mode]);

  if (!mode) return children;
  return (
    <FakePrivateJournalsActive.Provider value>
      <PrivateJournalsContext.Provider value={value}>{children}</PrivateJournalsContext.Provider>
    </FakePrivateJournalsActive.Provider>
  );
}
