import { beforeEach, describe, expect, it, vi } from "vitest";

const logError = vi.fn();
const sessionUser = vi.fn();
vi.mock("@/lib/errors/logError", () => ({ logError: (...a: unknown[]) => logError(...a) }));
vi.mock("@/lib/errors/sessionUser", () => ({ sessionUser: (...a: unknown[]) => sessionUser(...a) }));

const { POST } = await import("@/app/api/errors/route");

const U1 = "11111111-1111-4111-8111-111111111111";
const post = (body: string) => POST(new Request("https://t.app/api/errors", { method: "POST", body, headers: { cookie: "c", "user-agent": "UA" } }));

beforeEach(() => {
  logError.mockReset();
  sessionUser.mockReset().mockResolvedValue(U1);
});

describe("POST /api/errors", () => {
  it("logs a client crash as the session's user, with the page's path only", async () => {
    const res = await post(JSON.stringify({ message: "x is undefined", stack: "at y", route: "/tabs?id=1", digest: 5 }));
    expect(res.status).toBe(204);
    expect(logError).toHaveBeenCalledWith({ source: "client", message: "x is undefined", stack: "at y", digest: null, route: "/tabs", userAgent: "UA", userId: U1 });
  });

  it("turns away no session, a huge body, bad JSON and a missing message, logging none", async () => {
    sessionUser.mockResolvedValueOnce(null);
    expect((await post(JSON.stringify({ message: "x" }))).status).toBe(401);
    expect((await post(JSON.stringify({ message: "x".repeat(20_000) }))).status).toBe(413);
    expect((await post("{")).status).toBe(400);
    expect((await post(JSON.stringify({ stack: "s" }))).status).toBe(400);
    expect(logError).not.toHaveBeenCalled();
  });

  it("rate-limits per user: 20 in ten minutes, then 429", async () => {
    sessionUser.mockResolvedValue("33333333-3333-4333-8333-333333333333");
    const codes = [];
    for (let i = 0; i < 21; i++) codes.push((await post(JSON.stringify({ message: `m${i}` }))).status);
    expect(codes.slice(0, 20).every((c) => c === 204)).toBe(true);
    expect(codes[20]).toBe(429);
    sessionUser.mockResolvedValue(U1);
    expect((await post(JSON.stringify({ message: "other user" }))).status).toBe(204);
  });
});
