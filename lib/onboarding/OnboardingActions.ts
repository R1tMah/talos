import type { DashboardDraftState } from "@/lib/DashboardDraftState";
import type { ConnectResult } from "@/lib/extension/connectExtension";
import type { SettingsResult } from "@/lib/settingsData";
import type { DeviceState } from "@/lib/push/deviceState";
import type { Season } from "@/lib/seasonsData";
import type { SeasonWrites } from "./SeasonWrites";
import type { OnboardingStore } from "./types";

/**
 * Everything the onboarding screens do that changes something, behind one object: the screens
 * never reach the database, settings, push or the email route themselves. The real one saves
 * (realOnboardingActions); the owner's preview swaps in one that keeps it all in memory
 * (previewOnboardingActions), so a preview run can't write.
 */
export interface OnboardingActions {
  preview: boolean;
  store: OnboardingStore;
  /**
   * The trackers and dashboard screen's Continue: saves the edit, picks included (the editor's
   * Done), or in the preview drops it, so nothing reaches the owner's real dashboard. False when it
   * didn't save.
   */
  saveDashboard(dash: DashboardDraftState): Promise<boolean>;
  /** Every season, newest first; null when the read fails. The preview's are its own, in memory. */
  loadSeasons(): Promise<Season[] | null>;
  /** The season form's writes (saveSeason calls these). */
  seasons: SeasonWrites;
  setTargets(calories: number, protein: number): Promise<SettingsResult>;
  setTimezone(timezone: string): Promise<unknown>;
  /** Asks for permission and subscribes this device. */
  enablePush(): Promise<"subscribed" | "denied">;
  /** Where this device stands on push, for the notifications screen. */
  readPushDevice(): Promise<DeviceState>;
  /** Emails the user the laptop link; false when it didn't send. */
  emailLink(): Promise<{ ok: boolean; error?: string }>;
  /** Signs the Chrome extension in to this account (it mints a token), ticking it on the checklist once connected. */
  connectExtension(): Promise<ConnectResult>;
  /** Goes to Chat to log the first entry, `say` filling its box. `push` is the router's. */
  openChat(say: string | undefined, push: (url: string) => void): Promise<void>;
}
