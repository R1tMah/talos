// People's merge (one row per lowercased email across candidates, invites and accounts), the
// stage it derives for display, the one-tap status catch-up, route keys, and the redirects
// from the three pages People replaced.
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { betaAccounts } from "@/lib/betaAccounts";
import type { BetaCandidate } from "@/lib/betaCandidatesData";
import type { Invite } from "@/lib/invites/addInvite";
import { deriveStage } from "@/lib/people/deriveStage";
import { findPerson } from "@/lib/people/findPerson";
import { mergePeople } from "@/lib/people/mergePeople";
import type { OverviewUser } from "@/lib/people/OverviewUser";
import type { PeopleData } from "@/lib/people/PeopleData";
import { personHref } from "@/lib/people/personHref";
import { statusToMark } from "@/lib/people/statusToMark";

const at = (d: string) => `${d}T12:00:00Z`;
const cand = (id: string, extra: Partial<BetaCandidate> = {}): BetaCandidate => ({
  id, name: id.toUpperCase(), contact: null, notes: "", status: "candidate", accountEmail: null, statusChangedAt: null, createdAt: at("2026-12-01"), updatedAt: at("2026-12-01"), ...extra,
});
const inv = (email: string, extra: Partial<Invite> = {}): Invite => ({
  id: `i-${email}`, email, code: "C", invited_at: at("2026-12-02"), used_at: null, ai_enabled: true, deleted_at: null, user_id: "me", ...extra,
});
const usr = (user_id: string, email: string | null, extra: Partial<OverviewUser> = {}): OverviewUser => ({
  user_id, email, joined_at: at("2026-12-03"), last_active_at: null, disabled_at: null, tokens_revoked_at: null, reason: null, usage: [], ...extra,
});
const data = (p: Partial<PeopleData>): PeopleData => ({
  candidates: [], entries: [], invites: [], users: [], activity: [], aiOff: [], me: "me", accounts: betaAccounts([], [], []), ...p,
});

describe("mergePeople", () => {
  const people = mergePeople(
    data({
      candidates: [cand("a", { accountEmail: "a@x.com" }), cand("n")],
      invites: [inv("A@X.com", { used_at: at("2026-12-04") }), inv("inv@x.com", { ai_enabled: false })],
      users: [usr("ua", "a@X.com"), usr("me", "owner@x.com"), usr("ub", "acct@x.com"), usr("uc", null)],
      aiOff: ["ub"],
    }),
  );
  const by = (key: string) => people.find((p) => p.key === key)!;

  it("matches a candidate's account email to its invite and account, ignoring case, so they're one row", () => {
    expect(people.map((p) => p.key).sort()).toEqual(["a", "acct@x.com", "inv@x.com", "n", "owner@x.com", "uc"]);
    expect(by("a").invite?.id).toBe("i-A@X.com");
    expect(by("a").user?.user_id).toBe("ua");
    expect(by("a").email).toBe("a@x.com");
  });

  it("keeps an invite-only person, an account-only person, the owner (self) and an account with no email", () => {
    expect(by("inv@x.com")).toMatchObject({ name: "inv@x.com", candidate: null, user: null, stage: "invited", aiOff: true });
    expect(by("acct@x.com")).toMatchObject({ candidate: null, invite: null, stage: "signed_up", aiOff: true, self: false });
    expect(by("owner@x.com").self).toBe(true);
    expect(by("uc")).toMatchObject({ name: "Account with no email", email: null });
    expect(by("n")).toMatchObject({ email: null, invite: null, user: null, stage: "candidate" });
  });

  it("two candidates linked to one email both show it, and it gets no row of its own", () => {
    const two = mergePeople(data({ candidates: [cand("p", { accountEmail: "s@x.com" }), cand("q", { accountEmail: "s@x.com" })], invites: [inv("s@x.com")] }));
    expect(two.map((p) => [p.key, p.invite?.id])).toEqual([["p", "i-s@x.com"], ["q", "i-s@x.com"]]);
  });

  it("sorts by the latest of noted, invited and active, newest first", () => {
    const sorted = mergePeople(
      data({
        candidates: [cand("old"), cand("noted")],
        entries: [{ id: "e", candidateId: "noted", kind: "feedback", body: "", notedOn: "2026-12-20", dateApprox: false, createdAt: at("2026-12-20") }],
        invites: [inv("i@x.com", { invited_at: at("2026-12-10") })],
        users: [usr("u", "u@x.com", { last_active_at: at("2026-12-15") })],
      }),
    );
    expect(sorted.map((p) => p.key)).toEqual(["noted", "u@x.com", "i@x.com", "old"]);
    expect(sorted[0]).toMatchObject({ feedback: 1, last: "2026-12-20" });
  });
});

describe("deriveStage", () => {
  const c = (status: BetaCandidate["status"]) => ({ status });
  it("takes the furthest of the stored status and the data", () => {
    expect(deriveStage(c("candidate"), null, null)).toBe("candidate");
    expect(deriveStage(c("candidate"), { used_at: null }, null)).toBe("invited");
    expect(deriveStage(null, { used_at: null }, null)).toBe("invited");
    expect(deriveStage(c("invited"), null, null)).toBe("invited");
    expect(deriveStage(c("active"), null, null)).toBe("signed_up");
    expect(deriveStage(c("invited"), { used_at: at("2026-12-04") }, null)).toBe("signed_up");
    expect(deriveStage(c("candidate"), null, { disabled_at: null })).toBe("signed_up");
    expect(deriveStage(null, null, { disabled_at: null })).toBe("signed_up");
  });
  it("Passed and Disabled stay visible over what the data shows", () => {
    expect(deriveStage(c("passed"), { used_at: null }, { disabled_at: null })).toBe("passed");
    expect(deriveStage(c("passed"), null, { disabled_at: at("2026-12-05") })).toBe("disabled");
    expect(deriveStage(null, null, { disabled_at: at("2026-12-05") })).toBe("disabled");
  });
});

describe("statusToMark", () => {
  it("offers the status a stored one lags behind, and nothing otherwise", () => {
    expect(statusToMark({ candidate: cand("x", { status: "invited" }), stage: "signed_up" })).toBe("active");
    expect(statusToMark({ candidate: cand("x"), stage: "signed_up" })).toBe("active");
    expect(statusToMark({ candidate: cand("x"), stage: "invited" })).toBe("invited");
    expect(statusToMark({ candidate: cand("x", { status: "active" }), stage: "signed_up" })).toBeNull();
    expect(statusToMark({ candidate: cand("x", { status: "passed" }), stage: "passed" })).toBeNull();
    expect(statusToMark({ candidate: null, stage: "signed_up" })).toBeNull();
  });
});

describe("route keys", () => {
  const people = mergePeople(data({ candidates: [cand("c1", { accountEmail: "c@x.com" })], invites: [inv("o+tag@x.com")] }));
  it("round-trips an email key through its link, and an email still finds a person who has a candidate id", () => {
    const invited = people.find((p) => p.email === "o+tag@x.com")!;
    expect(personHref(invited)).toBe("/settings/people/o%2Btag%40x.com");
    expect(findPerson(people, "o%2Btag%40x.com")).toBe(invited);
    expect(findPerson(people, "o+tag@x.com")).toBe(invited);
    expect(findPerson(people, "C@x.com")?.key).toBe("c1");
    expect(findPerson(people, "c1")?.key).toBe("c1");
    expect(findPerson(people, "%E0%A4%A")).toBeNull();
  });
});

describe("redirects from the old pages", () => {
  it("send Users, Invites, Beta candidates and a candidate's page to People", async () => {
    const list = await nextConfig.redirects!();
    const to = (path: string) => {
      for (const r of list) {
        const m = path.match(new RegExp(`^${r.source.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`));
        if (m) return r.destination.replace(/:(\w+)/g, (_, k) => m.groups![k]);
      }
      return null;
    };
    expect(to("/settings/users")).toBe("/settings/people");
    expect(to("/settings/invites")).toBe("/settings/people");
    expect(to("/settings/beta-candidates")).toBe("/settings/people");
    expect(to("/settings/beta-candidates/abc-123")).toBe("/settings/people/abc-123");
    expect(to("/settings/people")).toBeNull();
    expect(list.every((r) => r.permanent === false)).toBe(true);
  });
});
