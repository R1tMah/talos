// Delete account: the step order, stopping at a failure and saying what's left, the retry, the
// owner refusal, and the route's guards. The SQL side (which tables, in what order, only this
// user's rows) is checked on a local database by scripts/check-account-delete.mjs.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { accountDeleteSteps } from "@/lib/account/accountDeleteSteps";
import { deleteAccount } from "@/lib/account/deleteAccount";
import type { DeleteAccountSteps } from "@/lib/account/DeleteAccountSteps";
import { OWNER_ID } from "@/lib/ownerId";

const USER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const g = vi.hoisted(() => ({ userId: null as string | null, admin: null as unknown }));
vi.mock("@/lib/agent/server", () => ({ sessionUser: async () => (g.userId ? { db: {}, userId: g.userId } : null) }));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => g.admin }));

import { POST } from "@/app/api/account/delete/route";

/** Steps that record their calls; `failing` names steps that throw until `fixed`. */
function fakeSteps(failing: Set<keyof DeleteAccountSteps> = new Set()) {
  const calls: string[] = [];
  const step = (name: keyof DeleteAccountSteps, ret?: unknown) => async (...args: unknown[]) => {
    calls.push(`${name}(${args.join(",")})`);
    if (failing.has(name)) throw new Error(`${name} failed`);
    return ret;
  };
  const steps: DeleteAccountSteps = {
    revokeGrants: step("revokeGrants") as DeleteAccountSteps["revokeGrants"],
    removeFiles: step("removeFiles", 3) as DeleteAccountSteps["removeFiles"],
    deleteRows: step("deleteRows") as DeleteAccountSteps["deleteRows"],
    deleteAuthUser: step("deleteAuthUser") as DeleteAccountSteps["deleteAuthUser"],
  };
  return { steps, calls };
}

describe("deleteAccount", () => {
  it("runs grants, files, rows, then the sign-in, passing the file count to the log", async () => {
    const { steps, calls } = fakeSteps();
    expect(await deleteAccount(USER, steps)).toEqual({ status: "deleted" });
    expect(calls).toEqual([`revokeGrants(${USER})`, `removeFiles(${USER})`, `deleteRows(${USER},3)`, `deleteAuthUser(${USER})`]);
  });

  it("refuses the owner before touching anything", async () => {
    const { steps, calls } = fakeSteps();
    expect((await deleteAccount(OWNER_ID, steps)).status).toBe("refused");
    expect(calls).toEqual([]);
  });

  it.each([
    ["revokeGrants", "grants", /Nothing was deleted/],
    ["removeFiles", "files", /entries and sign-in are still here/],
    ["deleteRows", "rows", /files are gone\. Your entries and sign-in/],
    ["deleteAuthUser", "auth", /entries and files are gone\. Your sign-in/],
  ] as const)("stops when %s fails and says what's left", async (name, step, left) => {
    const { steps, calls } = fakeSteps(new Set([name]));
    const r = await deleteAccount(USER, steps);
    expect(r).toMatchObject({ status: "failed", step });
    expect(r.status === "failed" && r.detail).toMatch(left);
    expect(r.status === "failed" && r.detail).toMatch(/Try again/);
    expect(calls.at(-1)).toMatch(new RegExp(`^${name}\\(`));
  });

  it("a retry after a failure finishes", async () => {
    const failing = new Set<keyof DeleteAccountSteps>(["deleteAuthUser"]);
    const { steps } = fakeSteps(failing);
    expect((await deleteAccount(USER, steps)).status).toBe("failed");
    failing.clear();
    expect(await deleteAccount(USER, steps)).toEqual({ status: "deleted" });
  });
});

/** A service-role client double: the rpcs, tables, storage and auth admin calls the steps use. */
function fakeAdmin(opts: { files?: { bucket: string; path: string }[]; authError?: { status: number } | null } = {}) {
  const log: string[] = [];
  const query = (table: string) => {
    const q = {
      select: () => q,
      update: (v: unknown) => (log.push(`update ${table} ${JSON.stringify(v).slice(0, 20)}`), q),
      delete: () => (log.push(`delete ${table}`), q),
      eq: (c: string, v: string) => (log.push(`  ${table}.${c}=${v}`), q),
      maybeSingle: async () => ({ data: null, error: null }),
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
    };
    return q;
  };
  const admin = {
    from: query,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      log.push(`rpc ${fn} ${JSON.stringify(args)}`);
      return fn === "account_storage_paths" ? { data: opts.files ?? [], error: null } : { data: {}, error: null };
    },
    storage: { from: (b: string) => ({ remove: async (paths: string[]) => (log.push(`remove ${b} ${paths.length}`), { data: [], error: null }) }) },
    auth: { admin: { deleteUser: async (id: string) => (log.push(`deleteUser ${id}`), { error: opts.authError ?? null }) } },
  };
  return { admin: admin as unknown as SupabaseClient<Database>, log };
}

describe("accountDeleteSteps", () => {
  it("removes files bucket by bucket, at most 100 at a time, and counts them", async () => {
    const files = [
      ...Array.from({ length: 150 }, (_, i) => ({ bucket: "resumes", path: `${USER}/a/${i}.pdf` })),
      { bucket: "letter-pictures", path: `${USER}/l/1.jpg` },
    ];
    const { admin, log } = fakeAdmin({ files });
    expect(await accountDeleteSteps(admin).removeFiles(USER)).toBe(151);
    expect(log.filter((l) => l.startsWith("remove"))).toEqual(["remove resumes 100", "remove resumes 50", "remove letter-pictures 1"]);
  });

  it("names the user in every call", async () => {
    const { admin, log } = fakeAdmin();
    const steps = accountDeleteSteps(admin);
    await steps.revokeGrants(USER);
    await steps.deleteRows(USER, 2);
    await steps.deleteAuthUser(USER);
    expect(log.filter((l) => l.startsWith("  ")).every((l) => l.endsWith(`=${USER}`))).toBe(true);
    expect(log).toContain(`rpc delete_account_rows {"p_user":"${USER}","p_files":2}`);
    expect(log).toContain(`deleteUser ${USER}`);
  });

  it("a sign-in that's already gone counts as deleted; another auth error doesn't", async () => {
    await expect(accountDeleteSteps(fakeAdmin({ authError: { status: 404 } }).admin).deleteAuthUser(USER)).resolves.toBeUndefined();
    await expect(accountDeleteSteps(fakeAdmin({ authError: { status: 500 } }).admin).deleteAuthUser(USER)).rejects.toBeTruthy();
  });
});

describe("POST /api/account/delete", () => {
  const post = (body: unknown) => POST(new Request("http://x/api/account/delete", { method: "POST", body: JSON.stringify(body) }));
  let log: string[];
  beforeEach(() => {
    const f = fakeAdmin();
    g.admin = f.admin;
    log = f.log;
  });

  it("needs a session", async () => {
    g.userId = null;
    expect((await post({ confirm: "DELETE" })).status).toBe(401);
    expect(log).toEqual([]);
  });

  it("needs DELETE typed out", async () => {
    g.userId = USER;
    expect((await post({ confirm: "delete" })).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect(log).toEqual([]);
  });

  it("refuses the owner with nothing touched", async () => {
    g.userId = OWNER_ID;
    const res = await post({ confirm: "DELETE" });
    expect(res.status).toBe(403);
    expect((await res.json()).status).toBe("refused");
    expect(log).toEqual([]);
  });

  it("deletes a user's account", async () => {
    g.userId = USER;
    const res = await post({ confirm: "DELETE" });
    expect(await res.json()).toEqual({ status: "deleted" });
    expect(log).toContain(`deleteUser ${USER}`);
  });
});
