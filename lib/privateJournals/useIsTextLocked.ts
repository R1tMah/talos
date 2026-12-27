"use client";

import { useCallback, useContext } from "react";
import { FakePrivateJournalsActive } from "./FakePrivateJournalsActive";
import { isLockedText } from "./isLockedText";
import { PrivateJournalsContext } from "./PrivateJournalsContext";

/** A check for each entry, Season or update, or its text: true when it came back locked on this device. */
export function useIsTextLocked() {
  const { status } = useContext(PrivateJournalsContext);
  const fakeAll = useContext(FakePrivateJournalsActive) && status === "locked";
  return useCallback((text: unknown) => fakeAll || isLockedText(text), [fakeAll]);
}
