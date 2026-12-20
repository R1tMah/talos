// The onboarding store over a fake Supabase client: what each rpc is asked, and how its
// answers become state, a thrown error, or an invite result.

import { beforeEach, describe, expect, it, vi } from "vitest";

type Answer = { data: unknown; error: unknown };
const calls: { fn: string; args: unknown }[] = [];
let rpcAnswer: (fn: string) => Answer;
let row: Answer;
let healthRow: Answer;
let session: unknown;
let entryCount: number;

const query = (answer: () => Answer) => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "is", "gte", "eq"]) q[m] = () => q;
  q.maybeSingle = async () => answer();
  q.then = (ok: (a: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve({ count: entryCount, error: null }).then(ok, bad);
  return q;
};

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session } }) },
    from: (table: string) => query(() => (table === "health_setup" ? healthRow : row)),
    rpc: (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return Promise.resolve().then(() => rpcAnswer(fn));
    },
  }),
}));

import { supabaseOnboardingStore as store } from "@/lib/onboarding/supabaseOnboardingStore";

beforeEach(() => {
  calls.length = 0;
  rpcAnswer = () => ({ data: { status: "saved" }, error: null });
  row = { data: null, error: null };
  healthRow = { data: null, error: null };
  session = { user: { id: "u1" } };
  entryCount = 0;
});

describe("getState", () => {
  it("is signup when signed out, without reading the table", async () => {
    session = null;
    row = { data: null, error: new Error("must not be read") };
    expect((await store.getState()).step).toBe("signup");
  });

  it("maps the row", async () => {
    row = {
      data: {
        step: "done", path: "chat", first_log_at: null, tabs: ["nutrition"], banner: "unseen",
        started_on: "phone", checklist_done: ["notifications"], checklist_dismissed_at: "2026-12-13T10:00:00Z",
        season_banner_dismissed_at: "2026-12-13T11:00:00Z",
        intents: ["job", "other"], intent_other: "learn piano",
      },
      error: null,
    };
    expect(await store.getState()).toEqual({
      step: "done", path: "chat", firstLogAt: null, tabs: ["nutrition"], banner: "unseen",
      startedOn: "phone", checklistDone: ["notifications"], checklistDismissed: true,
      seasonBannerDismissed: true,
      intents: ["job", "other"], intentOther: "learn piano",
      health: { status: "not_started", screen: null, focus: [], direction: null, pace: null },
    });
    expect(calls).toEqual([]);
  });

  it("reads health setup with the row, its pace as a number", async () => {
    row = { data: { step: "tabs", path: null, first_log_at: null, tabs: [], banner: "unseen" }, error: null };
    healthRow = { data: { status: "in_progress", screen: "weight_direction", focus: ["weight"], direction: "lose", pace: "0.50" }, error: null };
    expect((await store.getState()).health).toEqual({ status: "in_progress", screen: "weight_direction", focus: ["weight"], direction: "lose", pace: 0.5 });
  });

  it("treats health setup it can't read (the table not there yet) as not started, and still reads the step", async () => {
    row = { data: { step: "tabs", path: null, first_log_at: null, tabs: [], banner: "unseen" }, error: null };
    healthRow = { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.health_setup' in the schema cache" } };
    expect(await store.getState()).toMatchObject({ step: "tabs", health: { status: "not_started", screen: null, focus: [] } });
  });

  it("reads a row from before the device and intent columns existed", async () => {
    row = { data: { step: "first_log", path: "chat", first_log_at: null, tabs: [], banner: "unseen" }, error: null };
    expect(await store.getState()).toMatchObject({
      step: "first_log", startedOn: null, checklistDone: [], checklistDismissed: false, seasonBannerDismissed: false, intents: [], intentOther: null,
    });
  });

  it("throws when the row can't be read, rather than guessing a step", async () => {
    row = { data: null, error: new Error("offline") };
    await expect(store.getState()).rejects.toThrow("offline");
  });

  it("with no row, someone with entries is done, and that's saved", async () => {
    entryCount = 3;
    expect((await store.getState()).step).toBe("done");
    expect(calls).toEqual([{ fn: "update_onboarding", args: { p_changes: { step: "done" } } }]);
  });

  it("with no row and no entries, starts at What brings you here?", async () => {
    expect((await store.getState()).step).toBe("intent");
    expect(calls[0].args).toEqual({ p_changes: { step: "intent" } });
  });
});

describe("writes", () => {
  it("each sends only its own field", async () => {
    await store.setStep("tabs");
    await store.setPath("connector");
    await store.setTabs(["leetcode"]);
    await store.saveNudge(null);
    await store.setBanner("shown");
    await store.setStartedOn("computer");
    await store.tickChecklist(["connector"]);
    await store.dismissChecklist(true);
    await store.dismissSeasonBanner(true);
    await store.setIntents(["shape", "other"], "learn piano");
    expect(calls.map((c) => c.args)).toEqual([
      { p_changes: { step: "tabs" } },
      { p_changes: { path: "connector" } },
      { p_changes: { tabs: ["leetcode"] } },
      { p_changes: { nudge_hour: null } },
      { p_changes: { banner: "shown" } },
      { p_changes: { started_on: "computer" } },
      { p_changes: { checklist_tick: ["connector"] } },
      { p_changes: { checklist_dismissed: true } },
      { p_changes: { season_banner_dismissed: true } },
      { p_changes: { intents: ["shape", "other"], intent_other: "learn piano" } },
    ]);
  });

  it("saves health setup through save_health_setup, only the fields given, and throws when it isn't saved", async () => {
    await store.saveHealth({ status: "in_progress", screen: "focus" });
    expect(calls).toEqual([{ fn: "save_health_setup", args: { p_changes: { status: "in_progress", screen: "focus" } } }]);
    rpcAnswer = () => ({ data: null, error: { message: "relation \"public.health_setup\" does not exist" } });
    await expect(store.saveHealth({ status: "later" })).rejects.toThrow(/health setup/);
  });

  it("throws when the database refuses", async () => {
    rpcAnswer = () => ({ data: { status: "invalid", detail: "Unknown field" }, error: null });
    await expect(store.setStep("tabs")).rejects.toThrow(/step/);
  });

  it("throws when the call fails", async () => {
    rpcAnswer = () => ({ data: null, error: { message: "network" } });
    await expect(store.setStep("tabs")).rejects.toThrow(/network/);
    await expect(store.recordFirstLog("chat")).rejects.toThrow();
  });

  it("an event that fails to log doesn't throw", async () => {
    rpcAnswer = () => {
      throw new TypeError("Failed to fetch");
    };
    await expect(store.logEvent("tabs_set", { tabs: [] })).resolves.toBeUndefined();
    expect(calls[0]).toEqual({ fn: "log_onboarding_event", args: { p_name: "tabs_set", p_value: { tabs: [] } } });
  });
});

describe("checkInvite", () => {
  it("passes the answer through", async () => {
    rpcAnswer = () => ({ data: "not_invited", error: null });
    expect(await store.checkInvite("a@b.co")).toBe("not_invited");
    expect(calls[0].args).toEqual({ p_email: "a@b.co", p_code: null });
  });

  it("is failed on an error or an answer it doesn't know", async () => {
    rpcAnswer = () => ({ data: null, error: { message: "x" } });
    expect(await store.checkInvite("a@b.co", "CODE")).toBe("failed");
    rpcAnswer = () => ({ data: "maybe", error: null });
    expect(await store.checkInvite("a@b.co")).toBe("failed");
  });
});
