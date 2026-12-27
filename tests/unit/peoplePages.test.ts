// People's two screens rendered with data, through the real merge: the list (summary, stage
// filter counts, rows for candidates, invite-only and account-only people, the owner marked
// "you", Share link in an unused invite's row) and a person's page, whose sections appear only
// when they apply.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BetaCandidate } from "@/lib/betaCandidatesData";
import type { Invite } from "@/lib/invites/addInvite";
import type { OverviewUser } from "@/lib/people/OverviewUser";
import type { PeopleData } from "@/lib/people/PeopleData";

const state = vi.hoisted(() => ({ data: null as PeopleData | null, key: "" }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => true }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("next/navigation", () => ({ useParams: () => ({ key: state.key }), useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/people/usePeople", async () => {
  const { mergePeople } = await import("@/lib/people/mergePeople");
  return { usePeople: () => ({ data: state.data, people: state.data ? mergePeople(state.data) : null, failed: false, reload: async () => {} }) };
});
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-22T18:00:00Z"));

const { default: ListPage } = await import("@/app/settings/people/page");
const { default: PersonPage } = await import("@/app/settings/people/[key]/page");
const { betaAccounts } = await import("@/lib/betaAccounts");

const at = (d: string, hh = "12") => `${d}T${hh}:00:00Z`;
const person = (id: string, name: string, added: string, extra: Partial<BetaCandidate> = {}): BetaCandidate => ({
  id, name, contact: null, notes: "", status: "candidate", accountEmail: null, statusChangedAt: null, createdAt: at(added), updatedAt: at(added), ...extra,
});
const invite = (email: string, invited: string, extra: Partial<Invite> = {}): Invite => ({
  id: `i-${email}`, email, code: `CODE-${email.split("@")[0].toUpperCase()}`, invited_at: at(invited), used_at: null, ai_enabled: true, deleted_at: null, user_id: "me", ...extra,
});
const user = (user_id: string, email: string | null, joined: string, extra: Partial<OverviewUser> = {}): OverviewUser => ({
  user_id, email, joined_at: at(joined), last_active_at: null, disabled_at: null, tokens_revoked_at: null, reason: null, usage: [], ...extra,
});

const candidates = [
  person("q", "Quiet", "2026-12-20", { notes: "Runs daily" }),
  person("b", "Bruce", "2026-12-14", { status: "invited", accountEmail: "bruce@example.com", statusChangedAt: at("2026-12-15") }),
  person("m", "Mom", "2026-12-10", { contact: "mom@example.com" }),
];
const invites = [
  invite("ann@example.com", "2026-12-19", { ai_enabled: false }),
  invite("mom@example.com", "2026-12-18"),
  invite("bruce@example.com", "2026-12-15", { used_at: at("2026-12-17") }),
];
const users = [
  user("me", "owner@example.com", "2026-11-01", { last_active_at: at("2026-12-22", "09") }),
  user("u1", "bruce@example.com", "2026-12-17", { last_active_at: at("2026-12-22") }),
  user("u3", "zed@example.com", "2026-12-02", { disabled_at: at("2026-12-05"), reason: "token leaked" }),
  user("u4", null, "2026-12-03"),
];
const inApp = [{ id: "f1", userId: "u1", message: "Love the export", path: "/settings", createdAt: at("2026-12-22") }];
state.data = {
  candidates,
  entries: [
    { id: "e1", candidateId: "b", kind: "feedback", body: "Chat is slow", notedOn: "2026-12-21", dateApprox: false, createdAt: at("2026-12-21") },
    { id: "e2", candidateId: "b", kind: "feedback", body: "Old note", notedOn: "2026-12-16", dateApprox: true, createdAt: at("2026-12-22") },
  ],
  invites,
  users,
  activity: [
    { user_id: "u1", tracker: "journals", entries: 14, last_at: at("2026-12-22") },
    { user_id: "u1", tracker: "weight", entries: 3, last_at: at("2026-12-20") },
    { user_id: "u3", tracker: "seasons", entries: 1, last_at: at("2026-12-04") },
  ],
  aiOff: [],
  me: "me",
  accounts: betaAccounts(invites, users, inApp),
};

const render = (el: Parameters<typeof createElement>[0]) => renderToStaticMarkup(createElement(el));
const page = (key: string) => {
  state.key = key;
  return render(PersonPage);
};

describe("People list", () => {
  const html = render(ListPage);

  it("one row per person: candidates, invite-only, account-only and the owner, with a summary and stage counts", () => {
    expect(html).toContain("8 people · 2 invited · 3 signed up · 3 feedback · 3 this week");
    for (const s of ["All (8)", "Candidate (2)", "Invited (2)", "Signed up (3)", "Disabled (1)"]) expect(html).toContain(s);
    expect(html).not.toContain("Passed (");
    for (const s of ["Quiet", "Bruce", "Mom", "ann@example.com", "mom@example.com", "owner@example.com (you)", "zed@example.com", "Account with no email"]) expect(html).toContain(s);
    expect(html.match(/>bruce@example\.com</g)).toBeNull();
  });

  it("each row shows its stage's facts, and an unused invite keeps Share link in its row", () => {
    expect(html).toContain("Active Dec 22 · No Claude calls · Logs in 2 trackers · 3 feedback · last Dec 22");
    expect(html).toContain("Joined Dec 3 · No Claude calls · No entries yet");
    expect(html).toContain("Invited Dec 19");
    expect(html).toContain("· AI off");
    expect(html).toContain("Added Dec 20");
    expect(html).toContain("Share the invite link for ann@example.com");
    expect(html).toContain("Share the invite link for mom@example.com");
    expect(html).not.toContain("Share the invite link for bruce@example.com");
    expect(html).toContain('href="/settings/people/ann%40example.com"');
    expect(html).toContain('href="/settings/people/b"');
    expect(html).toContain('href="/settings/people/u4"');
  });

  it("sorts by latest activity of any kind", () => {
    const order = ["Bruce", "owner@example.com", "Quiet", "ann@example.com", "mom@example.com", "Mom"].map((s) => html.indexOf(`${s}<`) >= 0 ? html.indexOf(`${s}<`) : html.indexOf(s));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("A person's page", () => {
  it("a candidate who signed up: candidate, invite and account sections, a Mark Active catch-up and the timeline", () => {
    const html = page("b");
    for (const s of [">Candidate<", ">Signed up<", "Mark Active", ">Invite<", "Signed up Dec 17", ">Account<", "What these controls do", "Revoke tokens", "Disable", "Love the export", "~Dec 16", "What did Bruce say?", ">Edit<"]) expect(html).toContain(s);
    expect(html).not.toContain("Add notes");
    expect(html).not.toContain(">Invite</button>");
    expect(html).not.toContain("Share link");
  });

  it("an unlinked candidate is offered Invite and the matching invite's email to link", () => {
    const html = page("m");
    expect(html).toContain(">Invite</button>");
    expect(html).toContain("Link mom@example.com");
    expect(html).toContain("Not linked");
    expect(html).not.toContain(">Account<");
  });

  it("an invite-only person opens by email: invite section, Share link, Remove invite and Add notes, no Edit", () => {
    for (const key of ["ann%40example.com", "ann@example.com", "ANN@example.com"]) {
      const html = page(key);
      for (const s of ["CODE-ANN", "Share link", "Remove invite", "Add notes", ">Off<"]) expect(html).toContain(s);
      expect(html).not.toContain(">Edit<");
      expect(html).not.toContain(">Account<");
    }
  });

  it("an account-only person opens by email, disabled with its reason and Re-enable", () => {
    const html = page("zed%40example.com");
    for (const s of [">Disabled<", "token leaked", "Re-enable", "Add notes"]) expect(html).toContain(s);
    expect(html).not.toContain(">Disable<");
  });

  it("the owner's account says you, and can't be disabled", () => {
    const html = page("owner%40example.com");
    expect(html).toContain("owner@example.com (you)");
    expect(html).toContain("Revoke tokens");
    expect(html).not.toMatch(/>Disable<|>Re-enable</);
  });

  it("an account with no email opens by user id, without Add notes", () => {
    const html = page("u4");
    expect(html).toContain(">Account<");
    expect(html).not.toContain("Add notes");
  });

  it("an account's Activity lists its trackers in the app's order, with the rest on one faint line", () => {
    const html = page("b");
    expect(html).toContain(">Activity<");
    expect(html.indexOf(">Weight<")).toBeLessThan(html.indexOf(">Journals<"));
    expect(html).toContain("3 · last Dec 20");
    expect(html).toContain("14 · last Dec 22");
    expect(html).toMatch(/Nothing yet in: Lifts, Nutrition, .*Seasons/);
    expect(html).not.toContain("Behavioral Mocks");
    expect(page("u4")).toContain("No entries yet.");
    expect(page("ann%40example.com")).not.toContain(">Activity<");
  });

  it("when the counts can't be read, the page says so and the rest renders", () => {
    const saved = state.data!;
    state.data = { ...saved, activity: null };
    try {
      const html = page("b");
      expect(html).toContain("Activity isn’t available yet.");
      for (const s of [">Candidate<", ">Account<", "Revoke tokens"]) expect(html).toContain(s);
      expect(render(ListPage)).toContain("Active Dec 22 · No Claude calls · 3 feedback");
    } finally {
      state.data = saved;
    }
  });

  it("a missing key says so", () => {
    expect(page("nope")).toContain("removed or doesn&#x27;t exist");
  });
});
