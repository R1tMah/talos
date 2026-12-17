import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadChess } from "@/lib/loadChess";

const request = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", request.mockReset().mockImplementation(async () => Response.json({ games: [] })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("never wakes Vercel for unknown or disabled settings, even on refresh", async () => {
  for (const key of [undefined, null, ""]) {
    await loadChess(key, 2);
    await loadChess(key, 2, "refresh");
  }
  expect(request).not.toHaveBeenCalled();
});

it("shares pending and fresh results across Home, Chess and foreground events", async () => {
  const read = () => loadChess("a:player", 2);
  await Promise.all([read(), read()]);
  vi.advanceTimersByTime(299_999);
  await read();
  expect(request).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);
  await read();
  expect(request).toHaveBeenCalledTimes(2);
});

it("isolates accounts, username changes and history ranges", async () => {
  await loadChess("b:one", 2);
  await loadChess("c:one", 2);
  await loadChess("c:two", 2);
  await loadChess("c:two", 5);
  expect(request).toHaveBeenCalledTimes(4);
  expect(request.mock.calls[3][0]).toBe("/api/chess?months=5");
});

it("cools down an off response and lets manual refresh bypass it", async () => {
  request.mockResolvedValueOnce(Response.json({ off: "chess" }, { status: 403 }));
  expect(await loadChess("d:one", 2)).toBeNull();
  expect(await loadChess("d:one", 2)).toBeNull();
  await loadChess("d:one", 2, "refresh");
  await loadChess("d:one", 2);
  expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/chess", "/api/chess?refresh"]);
});

it("allows retries after a transient error", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 502 }));
  await expect(loadChess("e:one", 2)).rejects.toThrow("502");
  await expect(loadChess("e:one", 2)).resolves.toEqual({ games: [] });
});

it("uses the reader's deadline, sharing the latest page response with Home", async () => {
  const home = () => loadChess("f:user", 2, "home");
  const chess = () => loadChess("f:user", 2);
  await Promise.all([home(), chess()]);
  vi.advanceTimersByTime(300_000);
  await home();
  expect(request).toHaveBeenCalledTimes(1);
  await chess();
  expect(request).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(899_999);
  await home();
  expect(request).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1);
  await home();
  expect(request).toHaveBeenCalledTimes(3);
});

it("a game link forces a fresh fetch and a late dashboard response cannot overwrite it", async () => {
  const pending = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(pending.promise);
  const old = loadChess("g:user", 2, "home");
  const latest = await loadChess("g:user", 2, "push");
  pending.resolve(Response.json({ games: ["older"] }));
  await old;
  expect(await loadChess("g:user", 2, "home")).toBe(latest);
  expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/chess", "/api/chess?refresh"]);
});
