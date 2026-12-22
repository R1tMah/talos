import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { autoSignIn } from "@/utils/supabase/autoSignIn";
import { autoSignInAllowed } from "@/utils/supabase/autoSignInAllowed";
import { updateSession } from "@/utils/supabase/middleware";

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: null }) } }),
}));
vi.mock("@/utils/supabase/autoSignIn", () => ({ autoSignIn: vi.fn(async () => true) }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("allows auto sign-in only with the live flag, outside production, on a loopback host", () => {
  const dev = { TALOS_AUTO_SIGN_IN: "1", NODE_ENV: "development" };
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) expect(autoSignInAllowed(host, dev)).toBe(true);
  expect(autoSignInAllowed("192.168.1.20", dev)).toBe(false);
  expect(autoSignInAllowed("t4l0s.vercel.app", dev)).toBe(false);
  expect(autoSignInAllowed("localhost", { NODE_ENV: "development" })).toBe(false);
  expect(autoSignInAllowed("localhost", { TALOS_AUTO_SIGN_IN: "true", NODE_ENV: "development" })).toBe(false);
  expect(autoSignInAllowed("localhost", { TALOS_AUTO_SIGN_IN: "1", NODE_ENV: "production" })).toBe(false);
});

it("a signed-out page request on the live server is signed in instead of sent to /login", async () => {
  const page = (url: string) => updateSession(new NextRequest(url));

  vi.stubEnv("TALOS_AUTO_SIGN_IN", "1");
  expect((await page("http://localhost:3100/tabs/long-term")).headers.get("location")).toBeNull();
  const fromLogin = await page("http://localhost:3100/login?next=%2Ftabs%2Fjournals");
  expect(new URL(fromLogin.headers.get("location")!).pathname).toBe("/tabs/journals");
  const offSite = await page("http://localhost:3100/login?next=%2F%2Fevil.example");
  expect(new URL(offSite.headers.get("location")!).pathname).toBe("/");

  expect(new URL((await page("http://192.168.1.20:3100/tabs")).headers.get("location")!).pathname).toBe("/login");
  vi.stubEnv("TALOS_AUTO_SIGN_IN", "");
  expect(new URL((await page("http://localhost:3100/tabs")).headers.get("location")!).pathname).toBe("/login");
  expect(autoSignIn).toHaveBeenCalledTimes(3);
});
