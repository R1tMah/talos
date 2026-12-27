import { createContext } from "react";

/**
 * Development only: true under the fake provider (`?fakePrivate=…`). Its data layer is the real
 * one, which never sends the locked marker, so while the fake is locked every screen shows its
 * text as locked; and the owner's onboarding preview really calls the fake's turnOn, so the
 * Seasons intro can be walked through.
 */
export const FakePrivateJournalsActive = createContext(false);
