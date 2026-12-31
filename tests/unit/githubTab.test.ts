// @vitest-environment happy-dom
// GitHub as the owner's own tab: in the pickers and on Home for the owner only, never in Chat or an
// export, and its Home card says why there's no number instead of showing 0. The card is read off the
// real dashboard hook. The database's side is scripts/check-github-tab.mjs.
import { act, createElement, isValidElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groupCardShown } from "@/lib/groupCardShown";
import { shownExports } from "@/lib/shownExports";
import { CHAT_TABS } from "@/lib/tabs";
import { visibleHomeCards } from "@/lib/visibleHomeCards";
import { visibleTabSections } from "@/lib/visibleTabSections";

const state = vi.hoisted(() => ({ owner: true, archived: [] as string[] }));
vi.mock("@/utils/supabase/client", () => {
  // Only what decides the card answers; every other read stays loading.
  const chain = (name: string): unknown =>
    new Proxy({}, {
      get: (_, prop) => {
        if (prop !== "then") return () => chain(name);
        if (name === "settings") return (ok: (v: unknown) => void) => ok({ data: { archived_tabs: state.archived, chess_username: null, user_id: "u" }, error: null });
        if (name === "is_owner") return (ok: (v: unknown) => void) => ok({ data: state.owner, error: null });
        return () => {};
      },
    });
  return {
    createClient: () => ({
      from: chain,
      rpc: chain,
      auth: {
        getUser: async () => ({ data: { user: { id: "u" } }, error: null }),
        getSession: async () => ({ data: { session: { user: { id: "u" } } }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
    }),
  };
});

describe("the owner's alone", () => {
  it("is in the pickers, on Home and in Dashboard cards for the owner, and nowhere for anyone else", () => {
    for (const owner of [true, false]) {
      expect(visibleTabSections(owner).flatMap((s) => s.keys).includes("github"), `picker ${owner}`).toBe(owner);
      expect(groupCardShown("github", new Set(), owner), `card ${owner}`).toBe(owner);
      expect(visibleHomeCards(owner).some((c) => c.key === "github"), `Dashboard cards ${owner}`).toBe(owner);
    }
    expect(groupCardShown("github", new Set(["github"]), true)).toBe(false);
  });

  it("isn't a chat tab or an export, even for the owner", () => {
    expect(CHAT_TABS.map((t) => t.key as string)).not.toContain("github");
    expect(shownExports(new Set(), true).map((e) => e.key as string)).not.toContain("github");
  });
});

describe("the Home card", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const asked = vi.fn();
  let answer: () => Response;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    Object.assign(state, { owner: true, archived: [] });
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T12:00:00") });
    asked.mockReset();
    vi.stubGlobal("fetch", async (url: string) => {
      asked(url);
      return answer();
    });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  type Card = { value: string; unit?: string; href: string; rows: { label: string; value: string }[] };
  async function card(): Promise<Card | undefined> {
    const { useDashboardCards } = await import("@/lib/useDashboardCards");
    let daily: unknown[] = [];
    const Probe = () => {
      daily = useDashboardCards().layout.daily;
      return null;
    };
    root = createRoot(document.createElement("div"));
    await act(async () => root.render(createElement(Probe)));
    const el = daily.find((c) => isValidElement(c) && c.key === "github");
    return isValidElement<Card>(el) ? el.props : undefined;
  }
  const counts = (days: Record<string, number>) => () => Response.json({ days });
  const askedGithub = () => asked.mock.calls.filter(([u]) => String(u).startsWith("/api/github")).length;

  it("shows this week's commits, with today's and this month's under it, and opens the tab", async () => {
    answer = counts({ "2026-12-31": 2, "2026-12-28": 5, "2026-12-27": 10, "2026-11-30": 100 });
    const c = await card();
    expect([c?.value, c?.unit, c?.href]).toEqual(["7", "commits this wk", "/tabs/github"]);
    expect(c?.rows).toEqual([{ label: "Today", value: "2" }, { label: "This month", value: "17" }]);
  });

  it("a week with none is a real 0", async () => {
    answer = counts({ "2026-12-01": 4 });
    expect((await card())?.value).toBe("0");
  });

  it.each([["no_token", "No token"], ["rejected", "Token rejected"], ["rate_limited", "Rate limited"], ["failed", "Failed"]])("%s says so, never 0", async (error, text) => {
    answer = () => Response.json({ error }, { status: 502 });
    const c = await card();
    expect([c?.value, c?.unit]).toEqual([text, undefined]);
    expect(c?.rows.map((r) => r.value)).toEqual(["–", "–"]);
  });

  it("archived, or anyone but the owner: no card, and GitHub isn't asked", async () => {
    answer = counts({ "2026-12-31": 2 });
    state.archived = ["github"];
    expect(await card()).toBeUndefined();
    await act(async () => root.unmount());
    vi.resetModules();
    localStorage.clear();
    Object.assign(state, { owner: false, archived: [] });
    expect(await card()).toBeUndefined();
    expect(askedGithub()).toBe(0);
  });
});
