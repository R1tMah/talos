import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/agent/tools/Db";
import { clipError } from "@/lib/errors/clipError";
import { describeError } from "@/lib/errors/describeError";
import { errorFingerprint } from "@/lib/errors/errorFingerprint";
import { groupErrors, type AppErrorRow } from "@/lib/errors/groupErrors";
import { logError } from "@/lib/errors/logError";
import { rateLimiter } from "@/lib/errors/rateLimiter";
import { sessionUser } from "@/lib/errors/sessionUser";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

describe("errorFingerprint", () => {
  it("groups messages that differ only in ids, numbers, quoted values and query strings", () => {
    expect(errorFingerprint(`row ${U1} not found`)).toBe(errorFingerprint(`row ${U2} not found`));
    expect(errorFingerprint("timeout after 3000 ms (attempt 2)")).toBe("timeout after <n> ms (attempt <n>)");
    expect(errorFingerprint(`couldn't read "foods"`)).toBe(errorFingerprint(`couldn't read "settings"`));
    expect(errorFingerprint("fetch https://a.com/x?token=abc failed")).toBe("fetch https://a.com/x failed");
    expect(errorFingerprint("hash deadbeefdeadbeef00 bad")).toBe("hash <hex> bad");
    expect(errorFingerprint("took 0.2645892024561126 s")).toBe("took <n> s");
  });
  it("keeps different errors apart", () => {
    expect(errorFingerprint("couldn't read push_settings")).not.toBe(errorFingerprint("couldn't read settings"));
  });
  it("never returns an empty key, and stays within the column", () => {
    expect(errorFingerprint("   ")).toBe("(empty)");
    expect(errorFingerprint("x".repeat(5000))).toHaveLength(300);
  });
});

describe("clipError", () => {
  it("clips every field to its column and drops what isn't a string", () => {
    const e = clipError({ message: "m".repeat(5000), stack: "s".repeat(9000), route: "/".repeat(999), digest: 42, userAgent: { x: 1 } });
    expect(e.message).toHaveLength(1000);
    expect(e.stack).toHaveLength(4000);
    expect(e.route).toHaveLength(300);
    expect(e.digest).toBeNull();
    expect(e.userAgent).toBeNull();
  });
  it("gives an empty message a placeholder", () => {
    expect(clipError({ message: "  " }).message).toBe("(no message)");
    expect(clipError({}).message).toBe("(no message)");
  });
});

describe("describeError", () => {
  it("reads an Error, a string, a digest and anything else", () => {
    const err = Object.assign(new Error("boom"), { digest: "123" });
    expect(describeError(err)).toMatchObject({ message: "boom", digest: "123" });
    expect(describeError(err).stack).toContain("boom");
    expect(describeError("plain")).toEqual({ message: "plain", stack: null, digest: null });
    expect(describeError({ code: 7 }).message).toBe('{"code":7}');
    expect(describeError(undefined).message).toBe("undefined");
  });
});

const row = (over: Partial<AppErrorRow>): AppErrorRow => ({
  id: Math.random().toString(), at: "2026-12-11T10:00:00Z", user_id: null, source: "server", route: null,
  message: "boom", stack: null, digest: null, user_agent: null, fingerprint: "boom", ...over,
});

describe("groupErrors", () => {
  it("one group per fingerprint: count, distinct users, routes, first and last seen; newest group first", () => {
    const groups = groupErrors([
      row({ at: "2026-12-11T09:00:00Z", user_id: U1, route: "/a", message: "boom 1" }),
      row({ at: "2026-12-11T11:00:00Z", user_id: U2, route: "/b", message: "boom 2", source: "client" }),
      row({ at: "2026-12-11T10:00:00Z", user_id: U1, route: "/a" }),
      row({ at: "2026-12-11T08:00:00Z" }),
      row({ at: "2026-12-11T10:30:00Z", fingerprint: "other", message: "other" }),
    ]);
    expect(groups.map((g) => g.fingerprint)).toEqual(["boom", "other"]);
    const [g] = groups;
    expect(g).toMatchObject({
      count: 4, users: [U2, U1], anonymous: 1, routes: ["/b", "/a"], sources: ["client", "server"],
      firstSeen: "2026-12-11T08:00:00Z", lastSeen: "2026-12-11T11:00:00Z",
    });
    expect(g.latest.message).toBe("boom 2");
  });
  it("is empty for no rows", () => expect(groupErrors([])).toEqual([]));
});

describe("rateLimiter", () => {
  it("allows `limit` hits a window per key, then refuses until the window passes", () => {
    const allow = rateLimiter({ limit: 3, windowMs: 1000 });
    expect([1, 2, 3, 4].map(() => allow("a", 0))).toEqual([true, true, true, false]);
    expect(allow("b", 10)).toBe(true);
    expect(allow("a", 999)).toBe(false);
    expect(allow("a", 1000)).toBe(true);
  });
  it("can't grow past maxKeys: stale keys make room, live ones don't", () => {
    const allow = rateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
    expect(allow("a", 0)).toBe(true);
    expect(allow("b", 0)).toBe(true);
    expect(allow("c", 500)).toBe(false);
    expect(allow("c", 1000)).toBe(true);
  });
});

describe("sessionUser", () => {
  const cookie = "theme=dark; sb-abc-auth-token=base64-xyz";
  it("is the verified session's user id", async () => {
    const read = vi.fn(async () => U1);
    expect(await sessionUser(cookie, read)).toBe(U1);
    expect(read).toHaveBeenCalledWith([{ name: "theme", value: "dark" }, { name: "sb-abc-auth-token", value: "base64-xyz" }]);
  });
  it("is null without a Supabase cookie, without asking", async () => {
    const read = vi.fn(async () => U1);
    expect(await sessionUser(null, read)).toBeNull();
    expect(await sessionUser("theme=dark", read)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
  it("is null when the claims aren't a user id, the check throws, or it's slow", async () => {
    expect(await sessionUser(cookie, async () => "anon")).toBeNull();
    expect(await sessionUser(cookie, async () => { throw new Error("jwks down"); })).toBeNull();
    expect(await sessionUser(cookie, () => new Promise((r) => setTimeout(() => r(U1), 200)), 20)).toBeNull();
  });
  it("reads a header given as several values", async () => {
    expect(await sessionUser(["a=1", "sb-x-auth-token=t"], async (c) => (c.length === 2 ? U2 : null))).toBe(U2);
  });
});

describe("logError", () => {
  const fakeAdmin = (result: { data?: unknown; error?: { message: string } | null } | (() => never)) => {
    const rpc = vi.fn(async () => (typeof result === "function" ? result() : { data: result.data ?? null, error: result.error ?? null }));
    return { rpc, db: { rpc } as unknown as Db };
  };

  it("sends the clipped error, its fingerprint and user to log_app_error", async () => {
    const { rpc, db } = fakeAdmin({ data: { logged: true, alert: false } });
    const alert = vi.fn();
    await logError({ source: "cron", error: new Error(`row ${U2} gone`), route: "POST /api/push/tick", userId: U1 }, db, alert);
    expect(rpc).toHaveBeenCalledWith("log_app_error", expect.objectContaining({
      p_source: "cron", p_message: `row ${U2} gone`, p_fingerprint: "row <id> gone", p_user_id: U1, p_route: "POST /api/push/tick",
    }));
    expect(alert).not.toHaveBeenCalled();
  });

  it("alerts the owner only when log_app_error says so", async () => {
    const { db } = fakeAdmin({ data: { logged: true, alert: true } });
    const alert = vi.fn();
    await logError({ source: "client", message: "x", userId: U1 }, db, alert);
    expect(alert).toHaveBeenCalledWith(db, { message: "x", route: null, userId: U1 });
    // Dropped by the hourly cap, or an answer without the flag: no alert.
    for (const data of [{ logged: false }, null, { alert: "yes" }]) {
      const quiet = vi.fn();
      await logError({ source: "client", message: "x" }, fakeAdmin({ data }).db, quiet);
      expect(quiet).not.toHaveBeenCalled();
    }
  });

  it("never throws: not when the database refuses, throws, or isn't configured", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(logError({ source: "server", message: "x" }, fakeAdmin({ error: { message: "denied" } }).db)).resolves.toBeUndefined();
    await expect(logError({ source: "server", message: "x" }, fakeAdmin(() => { throw new Error("down"); }).db)).resolves.toBeUndefined();
    await expect(logError({ source: "server", message: "x" }, null)).resolves.toBeUndefined();
    const alert = vi.fn(async () => { throw new Error("push down"); });
    await expect(logError({ source: "server", message: "x" }, fakeAdmin({ data: { alert: true } }).db, alert)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(3);
    spy.mockRestore();
  });
});
