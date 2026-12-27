"use client";

import { useCallback, useContext } from "react";
import { FakePrivateJournalsActive } from "./FakePrivateJournalsActive";
import { isLockedText } from "./isLockedText";
import { PrivateJournalsContext } from "./PrivateJournalsContext";

/** A check for each entry's or Season's text: true when it came back locked on this device. */
export function useIsTextLocked() {
  const { status } = useContext(PrivateJournalsContext);
  const fakeAll = useContext(FakePrivateJournalsActive) && status === "locked";
  return useCallback((text: unknown) => fakeAll || isLockedText(text), [fakeAll]);
}
