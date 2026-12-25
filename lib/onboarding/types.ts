// The seam between the onboarding screens and wherever their state lives (the database:
// supabaseOnboardingStore.ts). The screens only talk to an OnboardingStore.

import type { HealthSetup } from "@/lib/health/HealthSetup";

/**
 * Install and signup happen signed out; the rest are per user, in this order (a computer skips
 * notifications). "finish" is what this device sets up for the other one. "done" never shows
 * onboarding.
 */
export type OnboardingStep = "install" | "signup" | "intent" | "season" | "tabs" | "notifications" | "first_log" | "finish" | "done";

/** An area chosen on "What areas of your life would you like to track?" (once "What brings you here?", hence the keys); "other" is "Something else". */
export type Intent = "shape" | "job" | "journal" | "habits" | "other";

/** How the first entry was (or is being) logged. */
export type LogPath = "chat" | "connector";

/** The kind of device: a phone (or tablet) does the Home Screen and notifications, a computer the extension and connector. */
export type DeviceKind = "phone" | "computer";

/** A setup step that needs one kind of device, shown on the checklist of the device that didn't do onboarding. */
export type ChecklistItem = "home_screen" | "notifications" | "connector" | "extension";

/** The day-2/3 "try the other logging path" banner: offered once, then never again. */
export type BannerState = "unseen" | "shown" | "dismissed";

export type OnboardingEvent =
  | "install_page_viewed"
  | "signed_up"
  | "intent_chosen"
  | "career_setup"
  | "season_created"
  | "season_written"
  | "season_skipped"
  | "season_banner"
  | "tabs_set"
  | "first_log"
  | "notifications"
  | "second_path_banner";

export interface OnboardingState {
  step: OnboardingStep;
  path: LogPath | null;
  /** When the first entry was seen (ISO timestamp), for the day-2/3 banner. */
  firstLogAt: string | null;
  /** Tabs picked on the tabs step, then Weight and Nutrition: for the first-log examples, and a return to the step. */
  tabs: string[];
  banner: BannerState;
  /** The answers to "What brings you here?"; none for anyone past that step before it existed. */
  intents: Intent[];
  /** What was typed for "Something else", or null. */
  intentOther: string | null;
  /** The device onboarding first ran on; null for anyone who finished before that was kept. */
  startedOn: DeviceKind | null;
  /** Checklist items ticked on any device, so every device shows them ticked. */
  checklistDone: ChecklistItem[];
  checklistDismissed: boolean;
  seasonBannerDismissed: boolean;
  /** Health setup's answers and where it is; nothing saved (NO_HEALTH_SETUP) until it's opened. */
  health: HealthSetup;
}

export type InviteResult = "invited" | "not_invited" | "failed";

export interface OnboardingStore {
  /** Where this user is. Anyone who already has entries, or finished, gets "done". */
  getState(): Promise<OnboardingState>;
  setStep(step: OnboardingStep): Promise<void>;
  setPath(path: LogPath): Promise<void>;
  setTabs(tabs: string[]): Promise<void>;
  /** Saves "What brings you here?": at least one answer, and the "Something else" text or null. */
  setIntents(intents: Intent[], other: string | null): Promise<void>;
  logEvent(name: OnboardingEvent, value?: Record<string, unknown>): Promise<void>;
  /** Whether this email may sign up. `code` is the optional typed invite code. */
  checkInvite(email: string, code?: string): Promise<InviteResult>;
  /** The "haven't logged by then" nudge hour (0-23), or null for no nudge. */
  saveNudge(hour: number | null): Promise<void>;
  /** Whether the user has saved an entry since `since` (ISO); null when every read failed. */
  hasFirstEntry(since: string): Promise<boolean | null>;
  /** The first entry was seen: remembers when and by which path, and moves a user on the first-log step on to finish. */
  recordFirstLog(path: LogPath): Promise<void>;
  setBanner(banner: Exclude<BannerState, "unseen">): Promise<void>;
  /** Remembers the device onboarding runs on; the first one recorded is kept. */
  setStartedOn(kind: DeviceKind): Promise<void>;
  /** Adds items to the ticked ones. */
  tickChecklist(items: ChecklistItem[]): Promise<void>;
  /** The checklist card's ×, or false to bring it back. */
  dismissChecklist(dismissed: boolean): Promise<void>;
  /** The TALOS page "CREATE YOUR SEASON" banner's dismiss, or false to bring it back. */
  dismissSeasonBanner(dismissed: boolean): Promise<void>;
  /** Changes health setup: only the fields given. */
  saveHealth(changes: Partial<HealthSetup>): Promise<void>;
}
