// Beta candidates' two screens rendered with data: the People list (summary, rows sorted by
// latest activity, meta line) and a person's page (dates card from the linked account, the
// one-tap link suggestion, composer, timeline with approximate days).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BetaCandidate, BetaData } from "@/lib/betaCandidatesData";
import type { BetaAccounts } from "@/lib/useBetaAccounts";

const state = vi.hoisted(() => ({ data: null as BetaData | null, accounts: null as BetaAccounts | null, id: "" }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => true }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: state.id }), useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/useBetaAccounts", () => ({ useBetaAccounts: () => ({ accounts: state.accounts, failed: false }) }));
vi.mock("@/lib/betaCandidatesData", async (orig) => ({
  ...(await orig<typeof import("@/lib/betaCandidatesData")>()),
  useBetaCandidates: () => ({ data: state.data, failed: false, reload: async () => {} }),
}));
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-22T18:00:00Z"));

const { default: ListPage } = await import("@/app/settings/beta-candidates/page");
const { default: PersonPage } = await import("@/app/settings/beta-candidates/[id]/page");

const at = (d: string, hh = "12") => `${d}T${hh}:00:00Z`;
const person = (id: string, name: string, added: string, extra: Partial<BetaCandidate> = {}): BetaCandidate => ({
  id, name, contact: null, notes: "", status: "candidate", accountEmail: null, statusChangedAt: null, createdAt: at(added), updatedAt: at(added), ...extra,
});

state.data = {
  candidates: [
    person("q", "Quiet", "2026-12-20", { notes: "Runs daily" }),
    person("b", "Bruce", "2026-12-14", { status: "invited", accountEmail: "bruce@example.com", statusChangedAt: at("2026-12-15") }),
    person("m", "Mom", "2026-12-10", { contact: "mom@example.com" }),
  ],
  entries: [
    { id: "e1", candidateId: "b", kind: "feedback", body: "Chat is slow", notedOn: "2026-12-21", dateApprox: false, createdAt: at("2026-12-21") },
    { id: "e2", candidateId: "b", kind: "feedback", body: "Old note", notedOn: "2026-12-16", dateApprox: true, createdAt: at("2026-12-22") },
  ],
};
state.accounts = {
  byEmail: {
    "bruce@example.com": { email: "bruce@example.com", invitedAt: at("2026-12-15"), userId: "u1", joinedAt: at("2026-12-17"), lastActiveAt: at("2026-12-22") },
    "mom@example.com": { email: "mom@example.com", invitedAt: at("2026-12-18"), userId: null, joinedAt: null, lastActiveAt: null },
  },
  inApp: [{ id: "f1", userId: "u1", message: "Love the export", path: "/settings", createdAt: at("2026-12-22") }],
};

describe("Beta candidates screens", () => {
  it("People: summary line, rows by latest activity, and each row's meta line", () => {
    const html = renderToStaticMarkup(createElement(ListPage));
    expect(html).toContain("3 people · 1 invited · 0 active · 3 feedback · 3 this week");
    expect(html.indexOf("Bruce")).toBeLessThan(html.indexOf("Quiet"));
    expect(html.indexOf("Quiet")).toBeLessThan(html.indexOf("Mom"));
    expect(html).toContain("Added Dec 14 · 3 feedback · last Dec 22");
    expect(html).toContain("Added Dec 20</span>");
    expect(html).toContain('href="/settings/beta-candidates/b"');
  });

  it("a linked person's page shows their dates, composer and a timeline with ~ for approximate days", () => {
    state.id = "b";
    const html = renderToStaticMarkup(createElement(PersonPage));
    for (const s of ["Dec 14", "Dec 15", "bruce@example.com", "Dec 17", "Today", "Yesterday", "~Dec 16", "Joined TALOS", "Love the export", "In app"]) expect(html).toContain(s);
    expect(html).toContain("What did Bruce say?");
    expect(html).not.toContain("Not linked");
    expect(html).not.toContain(">Invite</button>");
  });

  it("an unlinked person reads Not linked and is offered their contact email when it matches an invite", () => {
    state.id = "m";
    const html = renderToStaticMarkup(createElement(PersonPage));
    expect(html).toContain("Not linked");
    expect(html).toContain("Link mom@example.com");
    expect(html).toContain(">Invite</button>");
  });

  it("a missing id says so", () => {
    state.id = "nope";
    expect(renderToStaticMarkup(createElement(PersonPage))).toContain("removed or doesn&#x27;t exist");
  });
});
