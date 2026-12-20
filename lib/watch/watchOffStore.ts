import { lastKnownSet } from "@/lib/lastKnownSet";

/** Holds "off" while this user's Watch is off, remembered on the device so the bottom bar doesn't blink. */
export const watchOffStore = lastKnownSet<"off">("talos.watchOff");
