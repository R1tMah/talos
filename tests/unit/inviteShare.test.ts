// Personal invite links: the link builder, reading the code back off the link, the share sheet
// with its clipboard fallback, the signup and install screens with a code, and a beta
// candidate's one-tap Invite (invite, link the account, mark Invited, in that order).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

import { InstallScreen } from "@/components/onboarding/InstallScreen";
import { SignupScreen } from "@/components/onboarding/SignupScreen";
import { addInvite, type Invite } from "@/lib/invites/addInvite";
import { candidateInviteEmail } from "@/lib/invites/candidateInviteEmail";
import { inviteCandidate } from "@/lib/invites/inviteCandidate";
import { inviteLink } from "@/lib/invites/inviteLink";
import { inviteMessage } from "@/lib/invites/inviteMessage";
import { shareInvite } from "@/lib/invites/shareInvite";
import { inviteCodeFromSearch } from "@/lib/onboarding/inviteCodeFromSearch";
import { phoneLink } from "@/lib/onboarding/phoneLink";

const noop = () => {};
const invite = (extra: Partial<Invite> = {}): Invite =>
  ({ id: "i1", email: "sam@example.com", code: "AB12CD34EF", ai_enabled: true, used_at: null, invited_at: "2026-12-26T12:00:00Z", deleted_at: null, ...extra }) as Invite;

describe("inviteLink", () => {
  it("puts the code in ?invite=, which still counts as an invite link", () => {
    const link = inviteLink("https://t.example", "AB12CD34EF");
    expect(link).toBe("https://t.example/login?invite=AB12CD34EF");
    expect(new URL(link).searchParams.has("invite")).toBe(true);
    expect(inviteCodeFromSearch(new URL(link).search)).toBe("AB12CD34EF");
  });

  it("goes last in the message, whole", () => {
    expect(inviteMessage("https://t.example/login?invite=X")).toMatch(/ https:\/\/t\.example\/login\?invite=X$/);
  });
});

describe("inviteCodeFromSearch", () => {
  it("reads no code from a bare ?invite (the computer's QR code) or none", () => {
    expect(inviteCodeFromSearch(new URL(phoneLink("https://t.example")).search)).toBeNull();
    expect(inviteCodeFromSearch("?invite=")).toBeNull();
    expect(inviteCodeFromSearch("")).toBeNull();
    expect(inviteCodeFromSearch("?next=/")).toBeNull();
  });

  it("uppercases and drops what a person or messaging app added", () => {
    expect(inviteCodeFromSearch("?invite=ab12-cd34%20ef")).toBe("AB12CD34EF");
    expect(inviteCodeFromSearch("?next=%2F&invite=ab12cd34ef")).toBe("AB12CD34EF");
  });
});

describe("shareInvite", () => {
  it("opens the share sheet when there is one", async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    expect(await shareInvite("hi", { share, canShare: () => true, clipboard: { writeText } })).toBe("shared");
    expect(share).toHaveBeenCalledWith({ text: "hi" });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("does nothing more when the owner closes the sheet", async () => {
    const writeText = vi.fn(async () => {});
    const share = async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); };
    expect(await shareInvite("hi", { share, canShare: () => true, clipboard: { writeText } })).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies when there's no share sheet, or the browser refuses it", async () => {
    const writeText = vi.fn(async () => {});
    expect(await shareInvite("hi", { share: undefined as never, canShare: undefined as never, clipboard: { writeText } })).toBe("copied");
    const refuse = async () => { throw Object.assign(new Error("x"), { name: "NotAllowedError" }); };
    expect(await shareInvite("hi", { share: refuse, canShare: () => true, clipboard: { writeText } })).toBe("copied");
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(writeText).toHaveBeenLastCalledWith("hi");
  });

  it("says when neither works", async () => {
    const writeText = async () => { throw new Error("denied"); };
    expect(await shareInvite("hi", { share: undefined as never, canShare: undefined as never, clipboard: { writeText } })).toBe("failed");
  });
});

describe("signup and install with a code", () => {
  const signup = (inviteCode?: string | null) =>
    renderToStaticMarkup(createElement(SignupScreen, { googleFirst: false, next: "/", initialError: null, onSwitch: noop, inviteCode }));

  it("opens the invite code field filled in", () => {
    const html = signup("AB12CD34EF");
    expect(html).toContain("Invite code");
    expect(html).toContain('value="AB12CD34EF"');
    expect(html).not.toContain("Have a code?");
  });

  it("keeps the field closed without one", () => {
    expect(signup(null)).toContain("Have a code?");
    expect(signup()).not.toContain("Invite code");
  });

  it("shows the code on the install screen, since an iPhone Home Screen app starts with empty storage", () => {
    const html = (inviteCode: string | null) =>
      renderToStaticMarkup(createElement(InstallScreen, { device: "ios-safari", inviteCode, browser: "iphone-safari", safari: 18, onContinue: noop }));
    expect(html("AB12CD34EF")).toContain("Your invite code is <b class=\"num\">AB12CD34EF</b>");
    expect(html(null)).not.toContain("invite code");
  });
});

describe("candidateInviteEmail", () => {
  it("prefers the account email, then Contact when it's an email", () => {
    expect(candidateInviteEmail({ accountEmail: "a@x.com", contact: "b@y.com" })).toBe("a@x.com");
    expect(candidateInviteEmail({ accountEmail: null, contact: " B@Y.com " })).toBe("b@y.com");
    expect(candidateInviteEmail({ accountEmail: null, contact: "@sam on Discord" })).toBe("");
    expect(candidateInviteEmail({ accountEmail: null, contact: "555 0100" })).toBe("");
    expect(candidateInviteEmail({ accountEmail: null, contact: null })).toBe("");
  });
});

describe("inviteCandidate", () => {
  const deps = (over: Partial<Parameters<typeof inviteCandidate>[3]> = {}) => {
    const calls: string[] = [];
    const d = {
      addInvite: vi.fn(async (email: string, ai: boolean) => (calls.push(`invite ${email} ${ai}`), { status: "saved" as const, invite: invite({ email }) })),
      setAccount: vi.fn(async (id: string, email: string) => (calls.push(`link ${id} ${email}`), { status: "saved" as const })),
      setStatus: vi.fn(async (id: string, s: string) => (calls.push(`status ${id} ${s}`), { status: "saved" as const })),
      ...over,
    };
    return { d, calls };
  };

  it("invites, links the account, then marks Invited", async () => {
    const { d, calls } = deps();
    const out = await inviteCandidate("c1", " Sam@Example.com ", false, d);
    expect(calls).toEqual(["invite sam@example.com false", "link c1 sam@example.com", "status c1 invited"]);
    expect(out).toEqual({ ok: true, invite: expect.objectContaining({ code: "AB12CD34EF" }) });
  });

  it("reuses an invite the email already has", async () => {
    const { d, calls } = deps({ addInvite: vi.fn(async () => ({ status: "unchanged" as const, invite: invite({ code: "OLDCODE123" }) })) });
    const out = await inviteCandidate("c1", "sam@example.com", true, d);
    expect(out).toEqual({ ok: true, invite: expect.objectContaining({ code: "OLDCODE123" }) });
    expect(calls).toEqual(["link c1 sam@example.com", "status c1 invited"]);
  });

  it("stops at the first failure and says how far it got", async () => {
    const bad = deps({ addInvite: vi.fn(async () => ({ status: "error" as const, detail: "That email doesn't look right." })) });
    expect(await inviteCandidate("c1", "nope", true, bad.d)).toEqual({ ok: false, detail: "That email doesn't look right." });
    expect(bad.d.setAccount).not.toHaveBeenCalled();

    const unlinked = deps({ setAccount: vi.fn(async () => ({ status: "failed" as const })) });
    expect(await inviteCandidate("c1", "sam@example.com", true, unlinked.d)).toEqual({ ok: false, detail: "Invited sam@example.com, but couldn't link it to them." });
    expect(unlinked.d.setStatus).not.toHaveBeenCalled();

    const unmarked = deps({ setStatus: vi.fn(async () => ({ status: "failed" as const })) });
    expect((await inviteCandidate("c1", "sam@example.com", true, unmarked.d)).ok).toBe(false);
  });
});

describe("addInvite", () => {
  const db = (rpc: unknown, existing: unknown = { data: null, error: null }) => {
    const eq = vi.fn();
    const q = { select: () => q, eq: (...a: unknown[]) => (eq(...a), q), is: () => q, maybeSingle: async () => existing };
    return { client: { rpc: async () => rpc, from: () => q } as never, eq };
  };

  it("gives back the new invite", async () => {
    const { client } = db({ data: { status: "saved", row: invite() }, error: null });
    expect(await addInvite("sam@example.com", true, client)).toEqual({ status: "saved", invite: invite() });
  });

  it("loads the existing invite when the email is already invited", async () => {
    const { client, eq } = db({ data: { status: "unchanged", detail: "Already invited." }, error: null }, { data: invite({ code: "OLDCODE123" }), error: null });
    expect(await addInvite(" Sam@Example.com", true, client)).toEqual({ status: "unchanged", invite: invite({ code: "OLDCODE123" }) });
    expect(eq).toHaveBeenCalledWith("email", "sam@example.com");
  });

  it("passes the database's reason through", async () => {
    const { client } = db({ data: { status: "invalid", detail: "That email doesn't look right." }, error: null });
    expect(await addInvite("x", true, client)).toEqual({ status: "error", detail: "That email doesn't look right." });
    const failed = db({ data: null, error: { message: "boom" } });
    expect((await addInvite("x", true, failed.client)).status).toBe("error");
  });
});
