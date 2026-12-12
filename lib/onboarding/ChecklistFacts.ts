import type { ChecklistItem } from "./types";

/**
 * What's known about each checklist item, from wherever it can be seen. A device-only fact is
 * null on a device that can't see it (a computer can't tell whether the phone is installed).
 */
export interface ChecklistFacts {
  /** Ticks saved on any device. */
  saved: readonly ChecklistItem[];
  /** This device runs Talos from the Home Screen; null when this isn't a phone. */
  standalone: boolean | null;
  /** Notifications are on for this device; null when this isn't a phone or it's unknown. */
  pushOn: boolean | null;
  /** The user has a Chrome extension token that isn't revoked. */
  extensionToken: boolean;
  /** A connector has written for this user (it stamps source_text on every actions row). */
  connectorUsed: boolean;
}
