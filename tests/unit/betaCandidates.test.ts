// Owner-only Beta candidates page, Settings row, export format, Settings > Export gating,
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

const { default: BetaCandidatesPage } = await import("@/app/settings/beta-candidates/page");
const { default: TalosAppPage } = await import("@/app/settings/app/page");
const { betaCandidatesExport } = await import("@/lib/betaCandidatesExport");
const { toCsv, toMarkdown } = await import("@/lib/exportTab");
const { shownExports } = await import("@/lib/shownExports");

const as = (owner: boolean | null, el: Parameters<typeof renderToStaticMarkup>[0]) => {
  state.owner = owner;
  return renderToStaticMarkup(el);
};

describe("Beta candidates, owner-only", () => {
  it("Settings > Talos shows its row to the owner only", () => {
    expect(as(false, createElement(TalosAppPage))).not.toContain("/settings/beta-candidates");
    expect(as(null, createElement(TalosAppPage))).not.toContain("/settings/beta-candidates");
    expect(as(true, createElement(TalosAppPage))).toContain("/settings/beta-candidates");
  });

  it("the page shows an empty refusal to non-owners, a skeleton while loading, and the form + Export to the owner", () => {
    expect(as(null, createElement(BetaCandidatesPage))).not.toContain("Add candidate");
    const nonOwner = as(false, createElement(BetaCandidatesPage));
    expect(nonOwner).toContain("This page is only for the owner.");
    expect(nonOwner).not.toContain("Add candidate");
    const owner = as(true, createElement(BetaCandidatesPage));
    expect(owner).toContain("Add candidate");
    expect(owner).toContain("Updates (optional)");
    expect(owner).toContain("Feedback given (optional)");
    expect(owner).toContain("Export Beta candidates");
  });

  it("Settings > Export lists beta_candidates for the owner only", () => {
    const keys = (owner: boolean | null) => shownExports(new Set(["google"]), owner).map((e) => e.key as string);
    expect(keys(false)).not.toContain("beta_candidates");
    expect(keys(null)).not.toContain("beta_candidates");
    expect(keys(true)).toContain("beta_candidates");
  });

  it("formats markdown and CSV with notes, updates, and feedback", () => {
    const table = betaCandidatesExport([
      {
        id: "1",
        name: "Alex Chen",
        contact: "alex@example.com",
        notes: "Tracks food daily.\nGives detailed feedback.",
        updates: "Sent invite, started tracking",
        feedback: "Wants larger text",
        status: "candidate",
        createdAt: "2026-12-14T05:00:00Z",
        updatedAt: "2026-12-14T05:00:00Z",
      },
      {
        id: "2",
        name: "Sam Patel",
        contact: null,
        notes: "Consistent runner",
        updates: "",
        feedback: "",
        status: "invited",
        createdAt: "2026-12-12T05:00:00Z",
        updatedAt: "2026-12-12T05:00:00Z",
      },
    ]);
    const md = toMarkdown(table);
    expect(md).toContain("# Beta candidates, 2 entries");
    expect(md).toContain("### Dec 14 · Alex Chen · Candidate · alex@example.com");
    expect(md).toContain("Tracks food daily.\nGives detailed feedback.");
    expect(md).toContain("**Updates:**\nSent invite, started tracking");
    expect(md).toContain("**Feedback:**\nWants larger text");
    expect(md).toContain("### Dec 12 · Sam Patel · Invited");
    expect(md).not.toContain("**Updates:**\n\n### Dec 12");

    const csv = toCsv(table);
    expect(csv).toContain("Added,Name,Status,Contact,Why beta,Updates,Feedback");
    expect(csv).toContain('2026-12-14,Alex Chen,Candidate,alex@example.com,"Tracks food daily.\nGives detailed feedback.","Sent invite, started tracking",Wants larger text');
    expect(csv).toContain("2026-12-12,Sam Patel,Invited,,Consistent runner,,");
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
