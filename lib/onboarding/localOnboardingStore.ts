"use client";

import { createClient } from "@/utils/supabase/client";
import { entryTables } from "./entryTables";
import { firstEntryFound } from "./firstEntryFound";
import type { OnboardingState, OnboardingStep, OnboardingStore } from "./types";
import { resumeStep } from "./resumeStep";

// The onboarding state in this browser's localStorage, one key per user, so the owner signing
// in on a tester's phone isn't mistaken for them. Used until the backend has the onboarding
// tables (supabaseOnboardingStore.ts). Its limit: state doesn't follow a user to a second
// device, where resumeStep falls back to "has entries".

const EVENTS_KEY = "talos.onboarding.events";
const stateKey = (userId: string) => `talos.onboarding.${userId}`;

type Saved = Partial<Omit<OnboardingState, "step">> & { step?: OnboardingStep; nudgeHour?: number | null };

const EMPTY: OnboardingState = { step: "signup", path: null, firstLogAt: null, tabs: [], banner: "unseen" };

async function userId(): Promise<string | null> {
  const { data } = await createClient().auth.getSession();
  return data.session?.user.id ?? null;
}

function read(id: string): Saved | null {
  try {
    const raw = localStorage.getItem(stateKey(id));
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

async function patch(change: Saved) {
  const id = await userId();
  if (!id) return;
  try {
    localStorage.setItem(stateKey(id), JSON.stringify({ ...read(id), ...change }));
  } catch {}
}

async function countSince(since: string): Promise<boolean | null> {
  const db = createClient();
  const reads = await Promise.all(
    entryTables.map((t) =>
      db.from(t).select("id", { count: "exact", head: true }).is("deleted_at", null).gte("created_at", since).then(
        ({ count, error }) => ({ count, error }),
        (error: unknown) => ({ count: null, error }),
      ),
    ),
  );
  return firstEntryFound(reads);
}

export const localOnboardingStore: OnboardingStore = {
  async getState() {
    const id = await userId();
    if (!id) return EMPTY;
    const saved = read(id);
    const hasEntries = saved?.step ? null : await countSince(new Date(0).toISOString());
    const step = resumeStep(saved?.step ?? null, hasEntries);
    // Remembered only when the read gave an answer: a failed one is checked again next open.
    if (!saved?.step && hasEntries !== null) await patch({ step });
    return { ...EMPTY, ...saved, step };
  },
  setStep: (step) => patch({ step }),
  setPath: (path) => patch({ path }),
  setTabs: (tabs) => patch({ tabs }),
  async logEvent(name, value) {
    // Kept for looking at in devtools only; the Supabase store writes onboarding_events.
    try {
      const events = JSON.parse(localStorage.getItem(EVENTS_KEY) ?? "[]") as unknown[];
      localStorage.setItem(EVENTS_KEY, JSON.stringify([...events, { name, value: value ?? null, at: new Date().toISOString(), user: await userId() }].slice(-200)));
    } catch {}
  },
  // Lets everyone in: the server enforces the invite list later (supabaseOnboardingStore).
  // One exception, so the "invite-only" screen can be clicked through in dev.
  checkInvite: async (email) => (email.trim().toLowerCase().endsWith("@not-invited.test") ? "not_invited" : "invited"),
  saveNudge: (hour) => patch({ nudgeHour: hour }),
  hasFirstEntry: countSince,
  recordFirstLog: (path) => patch({ path, firstLogAt: new Date().toISOString(), step: "notifications" }),
  setBanner: (banner) => patch({ banner }),
};
