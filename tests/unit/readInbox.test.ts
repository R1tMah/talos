import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { readInbox } from "@/lib/readInbox";

const update = {
  id: "u1", kind: "rejection", company: "Ramp", role: "SWE", email_date: "2026-12-08",
  subject: "Your application", sender: "jobs@ramp.com", application_id: "a1", proposed_status: "Rejected",
};

function fakeDb({ signedIn, inbox, statuses = [], applications = [], reminders = [] }: {
  signedIn: boolean;
  inbox: { data: unknown[] | null; error: { message: string } | null };
  statuses?: { id: string; name: string; key: string | null; deleted_at: string | null }[];
  applications?: unknown[] | null;
  reminders?: unknown[];
}) {
  const from = vi.fn((table: string) => {
    const result = table === "pending_inbox_updates" ? inbox
      : table === "applications" ? (applications ? { data: applications, error: null } : { data: null, error: { message: "down" } })
      : table === "application_reminders" ? { data: reminders, error: null }
      : { data: statuses, error: null };
    const chain = {
      select: () => chain, order: () => chain, is: () => chain, limit: () => chain, gt: () => chain,
      then: (f: (v: unknown) => unknown) => Promise.resolve(result).then(f),
    };
    return chain;
  });
  const db = { auth: { getSession: async () => ({ data: { session: signedIn ? { user: { id: "owner" } } : null } }) }, from };
  return { db: db as unknown as SupabaseClient<Database>, from };
}

describe("readInbox", () => {
  it("signed out (the login page) is not a failure, and reads nothing", async () => {
    const { db, from } = fakeDb({ signedIn: false, inbox: { data: null, error: { message: "permission denied for table pending_inbox_updates" } } });
    expect(await readInbox(db)).toEqual({ status: "signed_out" });
    expect(from).not.toHaveBeenCalled();
  });

  it("a signed-in read that errors is a failure", async () => {
    const { db } = fakeDb({ signedIn: true, inbox: { data: null, error: { message: "JWT expired" } } });
    expect(await readInbox(db)).toEqual({ status: "failed" });
  });

  it("signed in with nothing pending is ok and empty", async () => {
    const { db } = fakeDb({ signedIn: true, inbox: { data: [], error: null } });
    expect(await readInbox(db)).toEqual({ status: "ok", items: [] });
  });

  it("keeps email kinds only, and names the proposed status as the owner does", async () => {
    const { db } = fakeDb({
      signedIn: true,
      inbox: { data: [update, { ...update, id: "u2", kind: "newsletter" }], error: null },
      statuses: [{ id: "s1", name: "Ghosted by them", key: "rejected", deleted_at: null }],
    });
    const r = await readInbox(db);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.items.map((i) => i.id)).toEqual(["u1"]);
    expect(r.items[0].proposed_status).toBe("Ghosted by them");
  });

  it("9G-04: an update that would add an application carries its possible duplicates; one for a tracked application doesn't", async () => {
    const adds = { ...update, id: "u3", kind: "confirmation", company: "lincoln high", role: "math  teacher", application_id: null, proposed_status: "Applied" };
    const { db } = fakeDb({
      signedIn: true,
      inbox: { data: [update, adds], error: null },
      reminders: [{ id: "r1", company: "Lincoln High", position: "Math Teacher", posting_url: null, application_id: null }],
    });
    const r = await readInbox(db);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.items[0]).not.toHaveProperty("duplicates");
    expect(r.items[1].duplicates?.map((m) => [m.kind, m.id, m.strength])).toEqual([["reminder", "r1", "possible"]]);
  });

  it("9G-04: a failed duplicate read is null, so the banner says it couldn't check", async () => {
    const adds = { ...update, id: "u3", application_id: null };
    const { db } = fakeDb({ signedIn: true, inbox: { data: [adds], error: null }, applications: null });
    const r = await readInbox(db);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.items[0].duplicates).toBeNull();
  });
});
