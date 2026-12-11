// Settings > Users' buttons (lib/access/changeAccess.ts) and their route's owner gate, with
// the database and the auth admin API faked.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { changeAccess } from "@/lib/access/changeAccess";

const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const session = vi.hoisted(() => ({ user: null as { db: unknown; userId: string } | null }));
vi.mock("@/lib/agent/server", () => ({ sessionUser: async () => session.user }));
const ban = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: () => ({ auth: { admin: { updateUserById: async (...a: unknown[]) => (ban.calls.push(a), { error: null }) } } }),
}));

import { POST } from "@/app/api/users/access/route";

let rpcs: { fn: string; args: unknown }[];
const fakeDb = (answer: (fn: string) => { data: unknown; error: { code: string; message: string } | null } = () => ({ data: { user_id: FRIEND }, error: null })) => ({
  rpc: async (fn: string, args?: unknown) => (rpcs.push({ fn, args }), answer(fn)),
});

beforeEach(() => {
  rpcs = [];
  ban.calls = [];
  session.user = null;
});

describe("changeAccess", () => {
  it("the owner can't disable themself: nothing is written and no ban is set", async () => {
    const setBan = vi.fn(async () => null);
    const out = await changeAccess(fakeDb() as never, OWNER, { userId: OWNER, action: "disable" }, setBan);
    expect(out.status).toBe(400);
    expect(out.body.error).toMatch(/your own account/);
    expect(rpcs).toEqual([]);
    expect(setBan).not.toHaveBeenCalled();
  });

  it("disable writes account_access first, then bans; enable unbans", async () => {
    const order: string[] = [];
    const db = { rpc: async (fn: string, args: unknown) => (order.push(fn), rpcs.push({ fn, args }), { data: { user_id: FRIEND }, error: null }) };
    const setBan = vi.fn(async (_u: string, banned: boolean) => (order.push(banned ? "ban" : "unban"), null));
    expect((await changeAccess(db as never, OWNER, { userId: FRIEND, action: "disable", reason: "leaked token" }, setBan)).status).toBe(200);
    expect(rpcs[0]).toEqual({ fn: "set_account_disabled", args: { p_user: FRIEND, p_disabled: true, p_reason: "leaked token" } });
    expect((await changeAccess(db as never, OWNER, { userId: FRIEND, action: "enable" }, setBan)).status).toBe(200);
    expect(order).toEqual(["set_account_disabled", "ban", "set_account_disabled", "unban"]);
  });

  it("revoke only revokes: no ban", async () => {
    const setBan = vi.fn(async () => null);
    expect((await changeAccess(fakeDb() as never, OWNER, { userId: FRIEND, action: "revoke" }, setBan)).status).toBe(200);
    expect(rpcs).toEqual([{ fn: "revoke_user_tokens", args: { p_user: FRIEND } }]);
    expect(setBan).not.toHaveBeenCalled();
  });

  it("a failed ban is reported as a warning; a refused write is 403 and bans nothing", async () => {
    const warned = await changeAccess(fakeDb() as never, OWNER, { userId: FRIEND, action: "disable" }, async () => "boom");
    expect(warned.status).toBe(200);
    expect(warned.body.warning).toMatch(/sign-in ban failed \(boom\)/);
    const setBan = vi.fn(async () => null);
    const refused = await changeAccess(fakeDb(() => ({ data: null, error: { code: "42501", message: "only the owner" } })) as never, OWNER, { userId: FRIEND, action: "disable" }, setBan);
    expect(refused.status).toBe(403);
    expect(setBan).not.toHaveBeenCalled();
  });

  it("refuses a bad user id or action", async () => {
    const setBan = vi.fn(async () => null);
    expect((await changeAccess(fakeDb() as never, OWNER, { userId: "x", action: "disable" }, setBan)).status).toBe(400);
    expect((await changeAccess(fakeDb() as never, OWNER, { userId: FRIEND, action: "delete" }, setBan)).status).toBe(400);
    expect(rpcs).toEqual([]);
  });
});

describe("POST /api/users/access", () => {
  const post = (body: unknown) => POST(new Request("http://x/api/users/access", { method: "POST", body: JSON.stringify(body) }));

  it("is owner only: signed out 401, anyone else 403, before any write", async () => {
    expect((await post({ userId: FRIEND, action: "disable" })).status).toBe(401);
    session.user = { db: fakeDb((fn) => (fn === "is_owner" ? { data: false, error: null } : { data: null, error: null })), userId: FRIEND };
    expect((await post({ userId: FRIEND, action: "disable" })).status).toBe(403);
    expect(rpcs.map((r) => r.fn)).toEqual(["is_owner"]);
    expect(ban.calls).toEqual([]);
  });

  it("the owner disabling a friend bans them with the admin API", async () => {
    session.user = { db: fakeDb((fn) => (fn === "is_owner" ? { data: true, error: null } : { data: { user_id: FRIEND }, error: null })), userId: OWNER };
    expect((await post({ userId: FRIEND, action: "disable" })).status).toBe(200);
    expect(ban.calls).toEqual([[FRIEND, { ban_duration: "876000h" }]]);
    expect((await post({ userId: OWNER, action: "disable" })).status).toBe(400);
    expect(ban.calls).toHaveLength(1);
  });
});
