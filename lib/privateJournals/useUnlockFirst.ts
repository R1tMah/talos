"use client";

import { useCallback, useContext } from "react";
import { PrivateJournalsContext } from "./PrivateJournalsContext";

/**
 * Wraps a tap that writes journal or Season text: on a locked device it asks for Face ID first
 * and carries on only if that unlocks. Call it from the tap itself, so the passkey prompt can open.
 */
export function useUnlockFirst() {
  const { status, unlock } = useContext(PrivateJournalsContext);
  return useCallback(async (then: () => void) => {
    if (status !== "locked") return then();
    if (await unlock().catch(() => false)) then();
  }, [status, unlock]);
}
