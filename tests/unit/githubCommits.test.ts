// The owner's GitHub commits screen: figures come from GitHub's answers, everyone else is refused
// before GitHub is asked, and a failure says which kind it was.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addCommits } from "@/lib/github/addCommits";
import type { Commit } from "@/lib/github/Commit";
import { commitFigures } from "@/lib/github/commitFigures";
import { githubProblemText } from "@/lib/github/githubProblemText";
import { githubResponseProblem } from "@/lib/github/githubResponseProblem";
import { shapeCommitPage } from "@/lib/github/shapeCommitPage";
import { shapeCounts } from "@/lib/github/shapeCounts";

const state = vi.hoisted(() => ({ owner: null as boolean | null, signedIn: true }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set<string>() }));
vi.mock("@/lib/agent/server", () => ({
  sessionUser: async () => (state.signedIn ? { db: { rpc: async () => ({ data: state.owner, error: null }) }, userId: "u" } : null),
}));

const { default: Page } = await import("@/app/tabs/github/page");
const { default: TalosAppPage } = await import("@/app/settings/app/page");
const { GET: countsRoute } = await import("@/app/api/github/route");
const { GET: commitsRoute } = await import("@/app/api/github/commits/route");

const repo = (name: string, isPrivate: boolean, totalCount: number, nodes: [string, number][]) => ({
  repository: { nameWithOwner: name, url: `https://github.com/${name}`, isPrivate },
  contributions: { totalCount, nodes: nodes.map(([d, commitCount]) => ({ occurredAt: `${d}T08:00:00Z`, commitCount })) },
});
const contributions = {
  data: {
    viewer: {
      login: "me",
      contributionsCollection: {
        startedAt: "2025-12-28T05:00:00Z", totalCommitContributions: 40, restrictedContributionsCount: 3,
        commitContributionsByRepository: [
          repo("me/small", true, 5, [["2026-12-28", 2], ["2026-12-01", 3]]),
          repo("me/big", false, 35, [["2026-12-28", 4], ["2026-12-27", 6], ["2026-11-30", 25]]),
        ],
      },
    },
  },
};
const search = (total_count: number) => ({
  total_count,
  items: [{
    sha: "a1", html_url: "https://github.com/me/big/commit/a1",
    commit: { message: "First line\n\nBody", author: { date: "2026-12-28T01:36:29.000-05:00" } },
    repository: { full_name: "me/big", private: true },
  }],
});

describe("figures", () => {
  it("adds up a day's commits across repositories, and lists repositories by count", () => {
    const c = shapeCounts(contributions);
    expect(c.days).toEqual({ "2026-12-28": 6, "2026-12-27": 6, "2026-12-01": 3, "2026-11-30": 25 });
    expect(c.repos.map((r) => [r.name, r.commits, r.isPrivate])).toEqual([["me/big", 35, false], ["me/small", 5, true]]);
    expect([c.login, c.since, c.year, c.hidden]).toEqual(["me", "2025-12-28", 40, 3]);
  });

  it("counts the week from Monday, the month from the 1st, and 30 days ending today", () => {
    const f = commitFigures(shapeCounts(contributions).days, "2026-12-31");
    expect(f.week).toBe(6); // Sunday the 27th is last week
    expect(f.month).toBe(15); // Nov 30 is last month
    expect(f.last30).toHaveLength(30);
    expect(f.last30[0]).toEqual({ day: "2026-12-02", commits: 0 });
    expect(f.last30[26]).toEqual({ day: "2026-12-28", commits: 6 });
    expect(f.last30[29].day).toBe("2026-12-31");
  });

  it("a week that began last year still counts from its Monday", () => {
    const f = commitFigures({ "2026-12-28": 4, "2027-01-01": 2 }, "2027-01-02");
    expect([f.week, f.month]).toEqual([6, 2]);
  });

  it("keeps a commit's first line, and stops at the 1,000 results GitHub's search gives", () => {
    expect(shapeCommitPage(search(1758), 1)).toEqual({
      total: 1758, more: true,
      commits: [{ sha: "a1", title: "First line", url: "https://github.com/me/big/commit/a1", repo: "me/big", isPrivate: true, at: "2026-12-28T01:36:29.000-05:00" }],
    });
    expect(shapeCommitPage(search(1758), 33).more).toBe(true);
    expect(shapeCommitPage(search(1758), 34).more).toBe(false);
    expect(shapeCommitPage(search(30), 1).more).toBe(false);
  });

  it("a commit that slid onto the next page isn't listed twice", () => {
    const c = (sha: string) => ({ sha }) as Commit;
    expect(addCommits([c("a"), c("b")], [c("b"), c("c")]).map((x) => x.sha)).toEqual(["a", "b", "c"]);
  });
});

describe("what went wrong", () => {
  it("tells the rate limit from a rejected token, and finds errors inside a GraphQL 200", () => {
    const h = (o: Record<string, string> = {}) => new Headers(o);
    expect(githubResponseProblem(200, h(), { data: {} })).toBeNull();
    expect(githubResponseProblem(401, h(), {})).toBe("rejected");
    expect(githubResponseProblem(403, h({ "x-ratelimit-remaining": "12" }), {})).toBe("rejected");
    expect(githubResponseProblem(403, h({ "x-ratelimit-remaining": "0" }), {})).toBe("rate_limited");
    expect(githubResponseProblem(403, h({ "retry-after": "60" }), {})).toBe("rate_limited");
    expect(githubResponseProblem(429, h(), {})).toBe("rate_limited");
    expect(githubResponseProblem(500, h(), {})).toBe("failed");
    expect(githubResponseProblem(200, h(), { errors: [{ type: "RATE_LIMITED" }] })).toBe("rate_limited");
    expect(githubResponseProblem(200, h(), { data: null, errors: [{}] })).toBe("failed");
  });
});

describe("the owner's alone", () => {
  const fetched = vi.fn();
  const req = (path: string) => new Request(`http://test${path}`);
  beforeEach(() => {
    state.signedIn = true;
    fetched.mockReset();
    vi.stubGlobal("fetch", fetched);
    vi.stubEnv("GITHUB_TOKEN", "secret-token");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("both routes refuse anyone else before asking GitHub", async () => {
    for (const route of [countsRoute, commitsRoute]) {
      state.owner = false;
      expect((await route(req("/api/github"))).status).toBe(403);
      state.signedIn = false;
      expect((await route(req("/api/github"))).status).toBe(401);
      state.signedIn = true;
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it("a cached answer still isn't given to anyone else, and refresh asks GitHub again", async () => {
    state.owner = true;
    fetched.mockImplementation(async () => Response.json(contributions));
    expect((await (await countsRoute(req("/api/github?refresh=1"))).json()).year).toBe(40);
    expect((await countsRoute(req("/api/github"))).status).toBe(200);
    expect(fetched).toHaveBeenCalledTimes(1);
    await countsRoute(req("/api/github?refresh=1"));
    expect(fetched).toHaveBeenCalledTimes(2);
    state.owner = false;
    expect((await countsRoute(req("/api/github"))).status).toBe(403);
  });

  it("no token, a rejected token and an unreachable GitHub each answer with their own reason, never the token", async () => {
    state.owner = true;
    const answer = async () => {
      const res = await commitsRoute(req("/api/github/commits?refresh=1"));
      return [res.status, await res.text()];
    };
    fetched.mockImplementation(async () => Response.json({ message: "Bad credentials" }, { status: 401 }));
    expect(await answer()).toEqual([502, '{"error":"rejected"}']);
    fetched.mockRejectedValue(new Error("offline"));
    expect(await answer()).toEqual([502, '{"error":"failed"}']);
    vi.stubEnv("GITHUB_TOKEN", "");
    expect(await answer()).toEqual([503, '{"error":"no_token"}']);
    expect(githubProblemText("no_token", "commits")).toBe("Add a GITHUB_TOKEN to show your commits.");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret-token");
  });

  it("only the owner gets the screen", () => {
    const as = (owner: boolean | null) => {
      state.owner = owner;
      return renderToStaticMarkup(createElement(Page));
    };
    expect(as(false)).toContain("GitHub isn&#x27;t part of the beta yet.");
    for (const owner of [false, null]) expect(as(owner)).not.toContain("Recent commits");
    expect(as(true)).toContain("Recent commits");
  });

  it("its old Settings address goes to the tab, and Settings > Talos no longer lists it", async () => {
    state.owner = true;
    expect(renderToStaticMarkup(createElement(TalosAppPage))).not.toContain("/github");
    const { default: OldPage } = await import("@/app/settings/github/page");
    let to = "";
    try {
      OldPage();
    } catch (e) {
      to = String((e as { digest?: string }).digest);
    }
    expect(to).toContain("/tabs/github");
  });
});
