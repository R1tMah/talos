import { createContext } from "react";
import type { PrivateJournals } from "./PrivateJournals";

const notReady = () => Promise.reject(new Error("private journals aren't available"));

/** Filled by PrivateJournalsProvider; this default is what a screen sees outside it. */
export const PrivateJournalsContext = createContext<PrivateJournals>({
  status: "unsupported",
  turnOn: notReady,
  unlock: notReady,
  unlockWithRecoveryKey: notReady,
  showRecoveryKey: notReady,
  addPasskey: notReady,
});
