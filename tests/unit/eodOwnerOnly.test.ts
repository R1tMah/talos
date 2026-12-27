// End of day is the owner's alone for now. Anyone else gets no Settings row, no settings page by
// its address, no EOD button, and "EOD" / "EOD: ..." in Chat is answered on the device with a note
// (nothing reaches the server); /api/eod and Save EOD refuse them before reading anything or
// calling a model. The owner's EOD is unchanged (eod.test.ts, privateChatHistory.test.ts).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: null as boolean | null, db: null as unknown }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set<string>() }));
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set<string>(), failed: false, reload: () => {} }) }));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => false }));
vi.mock("@/lib/settingsData", () => ({
  settingsApi: {},
  useSettings: () => ({
    data: {
      targets: { calories: 2200, protein: 180 }, restSeconds: 90, plans: [], savedMeals: 0, contextBlurb: "",
      confidence: 0.9, timezone: "America/New_York", chessUsername: null, eodFromHour: 22,
    },
    failed: false,
    reload: async () => {},
  }),
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: () => {} }) }));
vi.mock("@/components/EodSettings", () => ({ EodSettings: () => "EOD-QUESTIONS" }));
vi.mock("@/components/EodStartHour", () => ({ EodStartHour: () => "EOD-START-HOUR" }));
vi.mock("@/lib/agent/server", async (orig) => ({ ...(await orig<typeof import("@/lib/agent/server")>()), userDb: async () => state.db }));

const { default: SettingsPage } = await import("@/app/settings/page");
const { default: EodSettingsPage } = await import("@/app/settings/eod/page");
const { POST: eodRoute } = await import("@/app/api/eod/route");
const { TOOLS } = await import("@/lib/agent/tools");
const { chatEodCommand } = await import("@/lib/chatEodCommand");
const { eodButtonShown } = await import("@/lib/eodButtonShown");
const { aboutUserText } = await import("@/lib/aboutUserText");
const { HOW_TALOS_WORKS } = await import("@/lib/howTalosWorks");
const { EOD_UNAVAILABLE } = await import("@/lib/EOD_UNAVAILABLE");

const as = (owner: boolean | null, el: Parameters<typeof renderToStaticMarkup>[0]) => {
  state.owner = owner;
  return renderToStaticMarkup(el);
};

/** A database that answers is_owner() and records every other call it gets. */
function db(owner: boolean) {
  const calls: string[] = [];
  return {
    calls,
    client: {
      rpc: async (fn: string) => {
        if (fn === "is_owner") return { data: owner, error: null };
        calls.push(`rpc:${fn}`);
        return { data: { status: "saved", saved: [{ table: "notes", row: { kind: "content", body: "x" }, action_id: "a1" }] }, error: null };
      },
      from: (t: string) => {
        calls.push(`from:${t}`);
        throw new Error(`read ${t}`);
      },
    },
  };
}

const post = (body: unknown) => new Request("http://test/api/eod", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

describe("End of day on screen", () => {
  it("Settings lists End of day for no one but the owner (who has it under Advanced)", () => {
    expect(as(false, createElement(SettingsPage))).not.toContain("/settings/eod");
    expect(as(null, createElement(SettingsPage))).not.toContain("/settings/eod");
  });

  it("typing the address shows anyone else a notice instead of the questions", () => {
    const other = as(false, createElement(EodSettingsPage));
    expect(other).toContain("End of day isn&#x27;t part of the beta yet.");
    expect(other).not.toContain("EOD-QUESTIONS");
    expect(other).not.toContain("EOD-START-HOUR");
    expect(as(null, createElement(EodSettingsPage))).not.toContain("EOD-QUESTIONS");
    const owner = as(true, createElement(EodSettingsPage));
    expect(owner).toContain("EOD-QUESTIONS");
    expect(owner).toContain("EOD-START-HOUR");
  });

  it("the EOD button shows only to the owner, from their hour", () => {
    const base = { eodTime: true, interviewing: false, aiOff: false };
    expect(eodButtonShown({ ...base, owner: true })).toBe(true);
    expect(eodButtonShown({ ...base, owner: false })).toBe(false);
    expect(eodButtonShown({ ...base, owner: null })).toBe(false);
    expect(eodButtonShown({ ...base, owner: true, eodTime: false })).toBe(false);
    expect(eodButtonShown({ ...base, owner: true, interviewing: true })).toBe(false);
    expect(eodButtonShown({ ...base, owner: true, aiOff: true })).toBe(false);
  });
});

describe("End of day in Chat", () => {
  const opts = { chosen: false, aiOff: false };
  const ONE_SHOT = "EOD: shipped the parser, called mom, $12 lunch";

  it("for anyone else, \"EOD\" and \"EOD: ...\" start nothing and are answered on the device", () => {
    for (const t of ["EOD", "end of day", ONE_SHOT]) expect(chatEodCommand(t, { ...opts, owner: false })).toEqual({ kind: "unavailable" });
    expect(chatEodCommand("ran 3 miles", { ...opts, owner: false })).toBeNull();
  });

  it("for the owner, they start the interview or the one-shot as before", () => {
    expect(chatEodCommand("EOD", { ...opts, owner: true })).toEqual({ kind: "start" });
    expect(chatEodCommand(ONE_SHOT, { ...opts, owner: true })).toEqual({ kind: "oneShot", text: "shipped the parser, called mom, $12 lunch" });
    // Before is_owner() answers, the server decides.
    expect(chatEodCommand("EOD", { ...opts, owner: null })).toEqual({ kind: "start" });
  });

  it("a tab chip or AI off makes it an ordinary message for everyone, as before", () => {
    for (const owner of [true, false]) {
      expect(chatEodCommand(ONE_SHOT, { owner, chosen: true, aiOff: false })).toBeNull();
      expect(chatEodCommand(ONE_SHOT, { owner, chosen: false, aiOff: true })).toBeNull();
    }
  });
});

describe("/api/eod and Save EOD", () => {
  beforeEach(() => {
    state.db = null;
  });

  it("/api/eod refuses anyone else with 403, before reading, logging or calling a model", async () => {
    const d = db(false);
    state.db = d.client;
    const res = await eodRoute(post({ clientMsgId: "m1", text: "shipped the parser, called mom" }));
    expect(res.status).toBe(403);
    expect((await res.json()).cards).toEqual([{ kind: "failed", message: EOD_UNAVAILABLE }]);
    expect(d.calls).toEqual([]);
  });

  it("/api/eod answers 401 signed out, and lets the owner through to the request", async () => {
    expect((await eodRoute(post({}))).status).toBe(401);
    state.db = db(true).client;
    expect((await eodRoute(post({}))).status).toBe(400);
  });

  it("Save EOD saves nothing for anyone else, and saves for the owner", async () => {
    const args = { date: "2026-12-27", notes: [{ kind: "content", body: "x" }] };
    const other = db(false);
    expect(await TOOLS.save_eod.commit(args, other.client as never)).toEqual({ status: "failed", detail: EOD_UNAVAILABLE });
    expect(other.calls).toEqual([]);
    const owner = db(true);
    expect(await TOOLS.save_eod.commit(args, owner.client as never)).toMatchObject({ status: "saved" });
    expect(owner.calls).toContain("rpc:save_eod");
  });
});

describe("End of day in the help copy", () => {
  it("a beta user's About and How TALOS works don't offer End of day", () => {
    // A beta user's About keeps only "For the owner, ..." about it: its convention for owner-only parts.
    const about = aboutUserText({});
    expect(about).not.toContain("- End of day");
    const mentions = about.split(/(?<=\.) /).filter((x) => /end of day|\bEOD\b/i.test(x));
    expect(mentions.length).toBeGreaterThan(0);
    for (const m of mentions) expect(m).toMatch(/^For the owner, /);
    const shown = HOW_TALOS_WORKS.filter((s) => !s.gate).flatMap((s) => [s.title, ...s.body, ...(s.examples ?? [])]).join("\n");
    expect(shown).not.toMatch(/end of day|\bEOD\b/i);
    expect(HOW_TALOS_WORKS.find((s) => s.gate === "owner")!.body.join(" ")).toContain("End of day");
  });
});
