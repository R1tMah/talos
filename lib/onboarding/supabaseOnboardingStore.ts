"use client";

import type { Json } from "@/lib/database.types";
import { createClient } from "@/utils/supabase/client";
import { entriesSince } from "./entriesSince";
import { resumeStep } from "./resumeStep";
import type { BannerState, InviteResult, LogPath, OnboardingState, OnboardingStep, OnboardingStore } from "./types";

// Each user's onboarding in public.onboarding (migration 20261212170000_onboarding), so it
// follows them to every device. Provisioning gives every new user a row at "season".

const SIGNED_OUT: OnboardingState = { step: "signup", path: null, firstLogAt: null, tabs: [], banner: "unseen" };

type Changes = Partial<{ step: OnboardingStep; path: LogPath; tabs: string[]; banner: BannerState; nudge_hour: number | null }>;

const failed = (what: string, error: unknown) => new Error(`Couldn't save ${what}: ${(error as { message?: string } | null)?.message ?? "failed"}`);

/** One rpc write. Throws when it didn't save, so a step doesn't move on as if it had. */
async function save(changes: Changes): Promise<void> {
  const { data, error } = await createClient().rpc("update_onboarding", { p_changes: changes });
  const out = data as { status?: string; detail?: string } | null;
  if (error || out?.status !== "saved") throw failed(Object.keys(changes).join(", "), error ?? out?.detail);
}

export const supabaseOnboardingStore: OnboardingStore = {
  async getState() {
    const db = createClient();
    const { data: auth } = await db.auth.getSession();
    if (!auth.session) return SIGNED_OUT;
    const { data, error } = await db.from("onboarding").select("step, path, first_log_at, tabs, banner").maybeSingle();
    if (error) throw error;
    if (data) {
      return {
        step: data.step as OnboardingStep,
        path: data.path as LogPath | null,
        firstLogAt: data.first_log_at,
        tabs: data.tabs,
        banner: data.banner as BannerState,
      };
    }
    // No row: an account provisioning missed. Decided as before the table existed, and saved
    // once the entry read answers, so the next open finds the row.
    const hasEntries = await entriesSince(new Date(0).toISOString());
    const step = resumeStep(null, hasEntries);
    if (hasEntries !== null) await save({ step });
    return { ...SIGNED_OUT, step };
  },
  setStep: (step) => save({ step }),
  setPath: (path) => save({ path }),
  setTabs: (tabs) => save({ tabs }),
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
};
