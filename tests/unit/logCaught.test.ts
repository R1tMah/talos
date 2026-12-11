import { beforeEach, describe, expect, it, vi } from "vitest";

const logError = vi.fn();
const sessionUser = vi.fn();
vi.mock("@/lib/errors/logError", () => ({ logError: (...a: unknown[]) => logError(...a) }));
vi.mock("@/lib/errors/sessionUser", () => ({ sessionUser: (...a: unknown[]) => sessionUser(...a) }));

const { logCaught } = await import("@/lib/errors/logCaught");
const { reportRequestError } = await import("@/lib/errors/reportRequestError");

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  logError.mockReset();
  sessionUser.mockReset().mockResolvedValue(U1);
});

describe("logCaught", () => {
  const req = () => new Request("https://t.app/api/mcp?token=secret", { method: "POST", headers: { cookie: "sb-x-auth-token=t", "user-agent": "UA" } });

  it("logs the method and path, never the query string, as the session's user", async () => {
    const err = new Error("boom");
    await logCaught(req(), err);
    expect(sessionUser).toHaveBeenCalledWith("sb-x-auth-token=t");
    expect(logError).toHaveBeenCalledWith({ source: "server", error: err, message: undefined, route: "POST /api/mcp", userAgent: "UA", userId: U1 });
  });

  it("a cron names its user, even none, and the session isn't read", async () => {
    await logCaught(req(), null, { source: "cron", userId: U2, message: "digest: couldn't read" });
    await logCaught(req(), null, { source: "cron", userId: null });
    expect(sessionUser).not.toHaveBeenCalled();
    expect(logError.mock.calls.map((c) => [c[0].userId, c[0].source, c[0].message])).toEqual([
      [U2, "cron", "digest: couldn't read"], [null, "cron", undefined],
    ]);
  });
});

describe("reportRequestError", () => {
  it("logs a server error with the path but not the query, and the cookie's user", async () => {
    await reportRequestError(new Error("render"), { path: "/api/mcp?token=secret#x", method: "GET", headers: { cookie: "c", "user-agent": ["UA1", "UA2"] } });
    expect(sessionUser).toHaveBeenCalledWith("c");
    expect(logError).toHaveBeenCalledWith(expect.objectContaining({ source: "server", route: "GET /api/mcp", userAgent: "UA1", userId: U1 }));
  });
});
