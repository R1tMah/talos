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
    await loadChess(key, 2, true);
  }
  expect(request).not.toHaveBeenCalled();
});

it("shares pending and fresh results across Home, Chess and foreground events", async () => {
  const read = () => loadChess("a:player", 2);
  await Promise.all([read(), read()]);
  vi.advanceTimersByTime(59_999);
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
  await loadChess("d:one", 2, true);
  await loadChess("d:one", 2);
  expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/chess", "/api/chess?refresh"]);
});

it("allows retries after a transient error", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 502 }));
  await expect(loadChess("e:one", 2)).rejects.toThrow("502");
  await expect(loadChess("e:one", 2)).resolves.toEqual({ games: [] });
});
