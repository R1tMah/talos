// Owner-only People page, its Settings row (replacing Users, Beta candidates and Invites), export format (dated entries), Settings > Export gating,
// and database migration RLS/grants.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: null as boolean | null }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set(["google"]) }));
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set(["talos"]), failed: false, reload: () => {} }) }));
vi.mock("@/lib/settingsData", () => ({
  settingsApi: {},
  useSettings: () => ({
    data: {
      targets: { calories: 2200, protein: 180 }, restSeconds: 90, plans: [], savedMeals: 0, contextBlurb: "",
      confidence: 0.9, timezone: "America/New_York", chessUsername: null, eodFromHour: 18,
    },
    failed: false,
    reload: async () => {},
  }),
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/AccountSection", () => ({ AccountSection: () => null }));
vi.mock("@/components/BackupRow", () => ({ BackupRow: () => null }));
vi.mock("@/components/FeatureSwitches", () => ({ FeatureSwitches: () => null }));
vi.mock("@/components/FeedbackRows", () => ({ FeedbackRows: () => null }));
vi.mock("@/components/MockModelSettings", () => ({ MockModelSettings: () => null }));

const { default: PeoplePage } = await import("@/app/settings/people/page");
const { default: TalosAppPage } = await import("@/app/settings/app/page");
const { betaCandidatesExport } = await import("@/lib/betaCandidatesExport");
const { toCsv, toMarkdown } = await import("@/lib/exportTab");
const { shownExports } = await import("@/lib/shownExports");

const as = (owner: boolean | null, el: Parameters<typeof renderToStaticMarkup>[0]) => {
  state.owner = owner;
  return renderToStaticMarkup(el);
};

describe("People, owner-only", () => {
  it("Settings > Talos shows one People row to the owner only, and none of the three it replaced", () => {
    expect(as(false, createElement(TalosAppPage))).not.toContain("/settings/people");
    expect(as(null, createElement(TalosAppPage))).not.toContain("/settings/people");
    const owner = as(true, createElement(TalosAppPage));
    expect(owner.match(/href="\/settings\/people"/g)?.length).toBe(1);
    for (const old of ["/settings/users", "/settings/invites", "/settings/beta-candidates", ">Users<", ">Invites<", ">Beta candidates<"]) expect(owner).not.toContain(old);
  });

  it("the page shows an empty refusal to non-owners, a skeleton while loading, and the header (Add + Export) to the owner", () => {
    expect(as(null, createElement(PeoplePage))).not.toContain("Add someone");
    const nonOwner = as(false, createElement(PeoplePage));
    expect(nonOwner).toContain("This page is only for the owner.");
    expect(nonOwner).not.toContain("Add someone");
    const owner = as(true, createElement(PeoplePage));
    expect(owner).toContain("Add someone");
    expect(owner).toContain("Export Beta candidates");
    expect(owner).not.toContain("<form");
  });

  it("Settings > Export lists beta_candidates for the owner only", () => {
    const keys = (owner: boolean | null) => shownExports(new Set(["google"]), owner).map((e) => e.key as string);
    expect(keys(false)).not.toContain("beta_candidates");
    expect(keys(null)).not.toContain("beta_candidates");
    expect(keys(true)).toContain("beta_candidates");
  });

  it("formats markdown with dated entry bullets (newest first, ~ for approximate) and CSV with one row per person", () => {
    const table = betaCandidatesExport(
      [
        {
          id: "1",
          name: "Alex Chen",
          contact: "alex@example.com",
          notes: "Tracks food daily.\nGives detailed feedback.",
          status: "candidate",
          accountEmail: "alex@example.com",
          statusChangedAt: null,
          createdAt: "2026-12-14T15:00:00Z",
          updatedAt: "2026-12-14T15:00:00Z",
        },
        {
          id: "2",
          name: "Sam Patel",
          contact: null,
          notes: "Consistent runner",
          status: "invited",
          accountEmail: null,
          statusChangedAt: null,
          createdAt: "2026-12-12T15:00:00Z",
          updatedAt: "2026-12-12T15:00:00Z",
        },
      ],
      [
        { id: "e1", candidateId: "1", kind: "feedback", body: "Wants larger text", notedOn: "2026-12-16", dateApprox: true, createdAt: "2026-12-22T10:00:00Z" },
        { id: "e2", candidateId: "1", kind: "update", body: "Sent invite,\nstarted tracking", notedOn: "2026-12-20", dateApprox: false, createdAt: "2026-12-20T10:00:00Z" },
      ],
    );
    const md = toMarkdown(table);
    expect(md).toContain("# Beta candidates, 2 entries");
    expect(md).toContain("### Dec 14 · Alex Chen · Candidate · alex@example.com\nAccount: alex@example.com\n\nTracks food daily.\nGives detailed feedback.");
    expect(md).toContain("- Dec 20 · Update: Sent invite,\n  started tracking\n- ~Dec 16 · Feedback: Wants larger text");
    expect(md).toContain("### Dec 12 · Sam Patel · Invited\nConsistent runner");

    const csv = toCsv(table);
    expect(csv).toContain("Added,Name,Status,Contact,Account email,Why beta,Entries");
    expect(csv).toContain('2026-12-14,Alex Chen,Candidate,alex@example.com,alex@example.com,"Tracks food daily.\nGives detailed feedback.","2026-12-20 · Update · Sent invite,\nstarted tracking\n~2026-12-16 · Feedback · Wants larger text"');
    expect(csv).toContain("2026-12-12,Sam Patel,Invited,,,Consistent runner,");
  });

  it("the entries migration adds an owner-only table and leaves update_beta_candidate alone; the split is its own migration", () => {
    const a = readFileSync("supabase/migrations/20261222120000_beta_candidate_entries.sql", "utf8");
    expect(a).toContain("alter table public.beta_candidate_entries enable row level security");
    expect(a.match(/and \(select public\.is_owner\(\)\)\)/g)?.length).toBe(4);
    expect(a).not.toContain("update_beta_candidate(");
    expect(a).not.toMatch(/insert into public\.beta_candidate_entries \(user_id/);
    const b = readFileSync("supabase/migrations/20261222120100_beta_feedback_split.sql", "utf8");
    expect(b).toContain("date_approx");
    expect(b).not.toMatch(/update public\.beta_candidates|alter table/);
  });

  it("migrations enable RLS, restrict policies to is_owner(), use soft deletes, and add updates/feedback columns", () => {
    const sql = readFileSync("supabase/migrations/20261214210000_beta_candidates.sql", "utf8");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("public.is_owner()");
    expect(sql).toContain("grant select, insert, update on public.beta_candidates to authenticated");
    expect(sql).toContain("deleted_at timestamptz");

    const sql2 = readFileSync("supabase/migrations/20261215160000_beta_candidate_feedback.sql", "utf8");
    expect(sql2).toContain("add column updates");
    expect(sql2).toContain("add column feedback");
    expect(sql2).toContain("public.is_owner()");
  });
});
