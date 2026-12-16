import { afterEach, expect, it, vi } from "vitest";
import { FLAGS } from "@/lib/flags";

afterEach(() => vi.unstubAllEnvs());

it("defaults Watch to manual even when other automatic requests are enabled", () => {
  vi.stubEnv("NEXT_PUBLIC_FLAG_AUTOMATIC_REQUESTS", "on");
  vi.stubEnv("NEXT_PUBLIC_FLAG_WATCH_POLLING", undefined);
  expect(FLAGS.watchPolling).toBe(false);
  vi.stubEnv("NEXT_PUBLIC_FLAG_WATCH_POLLING", "on");
  expect(FLAGS.watchPolling).toBe(true);
  vi.stubEnv("NEXT_PUBLIC_FLAG_AUTOMATIC_REQUESTS", "off");
  expect(FLAGS.watchPolling).toBe(false);
});
