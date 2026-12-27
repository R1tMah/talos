"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/utils/supabase/client";
import { finishTurningOn } from "@/lib/privateJournals/finishTurningOn";
import type { KeyringSnapshot } from "@/lib/privateJournals/KeyringSnapshot";
import type { PrivateJournals } from "@/lib/privateJournals/PrivateJournals";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";
import { privateJournalsController as c } from "@/lib/privateJournals/privateJournalsController";
import { privateJournalsStatus } from "@/lib/privateJournals/privateJournalsStatus";
import { privateKeyring } from "@/lib/privateJournals/privateKeyring";
import { prfSupport } from "@/lib/privateJournals/prfSupport";
import { dataChanged } from "@/lib/undo";

/**
 * Supplies PrivateJournalsContext to the signed-in app and onboarding. Also finishes turning it on:
 * on an unlocked device, text written before is re-saved encrypted in the background, then the
 * readable copies the server kept are erased, picking up where it stopped after an interruption
 * (on this device or another).
 */
export function PrivateJournalsProvider({ children }: { children: ReactNode }) {
  const [snap, setSnap] = useState<KeyringSnapshot | null>(null);
  const [prf, setPrf] = useState<boolean | null | undefined>(undefined);
  const [unsupported, setUnsupported] = useState(false);
  const encrypting = useRef(false);
  const hadKeys = useRef(false);

  useEffect(() => {
    let live = true;
    const read = () => privateKeyring.get().then((s) => live && setSnap(s));
    const off = privateKeyring.subscribe(read);
    read();
    prfSupport().then((p) => live && setPrf(p));
    const auth = createClient().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") privateKeyring.reload();
    });
    return () => {
      live = false;
      off();
      auth.data.subscription.unsubscribe();
    };
  }, []);

  // A failed key read shows "loading"; try again shortly rather than guess the mode.
  useEffect(() => {
    if (!snap?.failed) return;
    const t = setTimeout(() => privateKeyring.reload(), 5000);
    return () => clearTimeout(t);
  }, [snap]);

  useEffect(() => {
    const has = !!snap?.keys;
    // Screens loaded while locked show "Unlock to read"; reload them with the text.
    if (has && !hadKeys.current && snap?.record) dataChanged();
    hadKeys.current = has;
    if (!snap?.record || !snap.keys || (snap.record.encryptedAt && snap.record.historyForgottenAt) || encrypting.current) return;
    encrypting.current = true;
    finishTurningOn(createClient(), snap.keys, snap.record)
      .then((record) => privateKeyring.setRecord(record))
      .then(dataChanged)
      .catch((e) => console.error("private journals: finishing turning it on stopped; it resumes on the next visit", e))
      .finally(() => {
        encrypting.current = false;
      });
  }, [snap]);

  const value = useMemo<PrivateJournals>(() => ({
    status: privateJournalsStatus(snap, prf, unsupported),
    turnOn: async () => {
      const out = await c.turnOn();
      if (c.isUnsupported()) setUnsupported(true);
      return out;
    },
    unlock: c.unlock,
    unlockWithRecoveryKey: c.unlockWithRecoveryKey,
    showRecoveryKey: c.showRecoveryKey,
    addPasskey: c.addPasskey,
  }), [snap, prf, unsupported]);

  return <PrivateJournalsContext.Provider value={value}>{children}</PrivateJournalsContext.Provider>;
}
