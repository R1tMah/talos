"use client";

import type { Json } from "@/lib/database.types";
import type { HealthSetup } from "@/lib/health/HealthSetup";
import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";
import { createClient } from "@/utils/supabase/client";
import { entriesSince } from "./entriesSince";
import { resumeStep } from "./resumeStep";
import type { BannerState, ChecklistItem, DeviceKind, Intent, InviteResult, LogPath, OnboardingState, OnboardingStep, OnboardingStore } from "./types";

// Each user's onboarding in public.onboarding (migration 20261212170000_onboarding), so it
// follows them to every device. Provisioning gives every new user a row at "intent".

const SIGNED_OUT: OnboardingState = {
  step: "signup", path: null, firstLogAt: null, tabs: [], banner: "unseen", intents: [], intentOther: null, startedOn: null, checklistDone: [], checklistDismissed: false, seasonBannerDismissed: false, health: NO_HEALTH_SETUP,
};

type Changes = Partial<{
  step: OnboardingStep;
  path: LogPath;
  tabs: string[];
  banner: BannerState;
  nudge_hour: number | null;
  started_on: DeviceKind;
  checklist_tick: ChecklistItem[];
  checklist_dismissed: boolean;
  season_banner_dismissed: boolean;
  intents: Intent[];
  intent_other: string | null;
}>;

const failed = (what: string, error: unknown) => new Error(`Couldn't save ${what}: ${(error as { message?: string } | null)?.message ?? "failed"}`);

/** One rpc write. Throws when it didn't save, so a step doesn't move on as if it had. */
async function save(changes: Changes): Promise<void> {
  const { data, error } = await createClient().rpc("update_onboarding", { p_changes: changes });
  const out = data as { status?: string; detail?: string } | null;
  if (error || out?.status !== "saved") throw failed(Object.keys(changes).join(", "), error ?? out?.detail);
}

/**
 * The caller's health setup (20261219100000_health_setup). Any failed read, the table not being
 * there yet included (staging gets this code and that migration at nearly the same time), is
 * nothing saved: onboarding then treats health setup as not started, and Settings opens it empty.
 */
async function readHealth(): Promise<HealthSetup> {
  const { data, error } = await createClient().from("health_setup").select("status, screen, focus, direction, pace").maybeSingle();
  if (error || !data) return NO_HEALTH_SETUP;
  return {
    status: data.status as HealthSetup["status"],
    screen: data.screen as HealthSetup["screen"],
    focus: data.focus as HealthSetup["focus"],
    direction: data.direction as HealthSetup["direction"],
    pace: data.pace === null ? null : Number(data.pace),
  };
}

export const supabaseOnboardingStore: OnboardingStore = {
  async getState() {
    const db = createClient();
    const { data: auth } = await db.auth.getSession();
    if (!auth.session) return SIGNED_OUT;
    // Every column, so this still reads before 20261213120000_onboarding_devices and
    // 20261213180000_onboarding_intent add theirs: they then default to none.
    const [{ data, error }, health] = await Promise.all([db.from("onboarding").select("*").maybeSingle(), readHealth().catch(() => NO_HEALTH_SETUP)]);
    if (error) throw error;
    if (data) {
      return {
        step: data.step as OnboardingStep,
        path: data.path as LogPath | null,
        firstLogAt: data.first_log_at,
        tabs: data.tabs,
        banner: data.banner as BannerState,
        intents: (data.intents ?? []) as Intent[],
        intentOther: data.intent_other ?? null,
        startedOn: (data.started_on ?? null) as DeviceKind | null,
        checklistDone: (data.checklist_done ?? []) as ChecklistItem[],
        checklistDismissed: !!data.checklist_dismissed_at,
        seasonBannerDismissed: !!data.season_banner_dismissed_at,
        health,
      };
    }
    // No row: an account provisioning missed. Decided as before the table existed, and saved
    // once the entry read answers, so the next open finds the row.
    const hasEntries = await entriesSince(new Date(0).toISOString());
    const step = resumeStep(null, hasEntries);
    if (hasEntries !== null) await save({ step });
    return { ...SIGNED_OUT, step, health };
  },
  setStep: (step) => save({ step }),
  setPath: (path) => save({ path }),
  setTabs: (tabs) => save({ tabs }),
  setIntents: (intents, other) => save({ intents, intent_other: other }),
  async logEvent(name, value) {
    // Counting what people do never gets in the way of doing it: a failed write is dropped.
    await createClient().rpc("log_onboarding_event", { p_name: name, p_value: (value ?? null) as Json }).then(() => {}, () => {});
  },
  async checkInvite(email, code) {
    const { data, error } = await createClient().rpc("check_invite", { p_email: email, p_code: code ?? null });
    return !error && (data === "invited" || data === "not_invited") ? (data as InviteResult) : "failed";
  },
  saveNudge: (hour) => save({ nudge_hour: hour }),
  hasFirstEntry: entriesSince,
  async recordFirstLog(path) {
    const { data, error } = await createClient().rpc("record_first_log", { p_path: path });
    if (error || (data as { status?: string } | null)?.status !== "saved") throw failed("the first log", error);
  },
  setBanner: (banner) => save({ banner }),
  setStartedOn: (kind) => save({ started_on: kind }),
  tickChecklist: (items) => save({ checklist_tick: items }),
  dismissChecklist: (dismissed) => save({ checklist_dismissed: dismissed }),
  dismissSeasonBanner: (dismissed) => save({ season_banner_dismissed: dismissed }),
  async saveHealth(changes) {
    const { data, error } = await createClient().rpc("save_health_setup", { p_changes: changes as Json });
    const out = data as { status?: string; detail?: string } | null;
    if (error || out?.status !== "saved") throw failed("health setup", error ?? out?.detail);
  },
};
