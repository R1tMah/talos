import { NextRequest, NextResponse } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";
import { updateSession } from "@/utils/supabase/middleware";

vi.mock("@/utils/supabase/middleware", () => ({ updateSession: vi.fn(() => NextResponse.next()) }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("skips session work only for authenticated scheduler posts to known routes", async () => {
  vi.stubEnv("WATCH_CRON_SECRET", "test-only");
  const call = (path: string, auth = "Bearer test-only", method = "POST") =>
    proxy(new NextRequest("https://example.org/api/" + path, { method, headers: { authorization: auth } }));
  for (const path of ["watch/refresh", "email/weekly", "email/season-end", "push/tick", "letters/deliver", "inbox/scan", "plaid/sync"]) {
    await call(path);
  }
  expect(updateSession).not.toHaveBeenCalled();
  await call("email/weekly", "");
  await call("email/weekly", "Bearer incorrect");
  await call("email/weekly", undefined, "GET");
  await call("chat");
  await call("push/tick/other");
  expect(updateSession).toHaveBeenCalledTimes(5);
});
