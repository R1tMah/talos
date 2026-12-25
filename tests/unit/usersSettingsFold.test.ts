// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

let overview: unknown[] = [];
const client = {
  rpc: async () => ({ data: overview, error: null }),
  auth: { getClaims: async () => ({ data: { claims: { sub: "me" } } }) },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => true }));
vi.mock("@/lib/claude/readBudget", () => ({ readBudget: async () => ({ owner: false, daily_cap: 2, monthly_cap: 20, custom: false, ai_enabled: true }) }));
vi.mock("@/lib/claude/budgetSpend", () => ({ budgetSpend: () => ({ today: 0, month: 0 }) }));
vi.mock("@/components/ui", () => ({ ScreenHeader: ({ title }: { title: string }) => createElement("h1", null, title) }));

import UsersPage from "@/app/settings/users/page";

async function render() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(UsersPage)));
  await act(async () => {});
  return { host, done: () => act(() => root.unmount()) };
}

it("folds the controls' explanation, closed, keeping what each write does", async () => {
  overview = [];
  const { host, done } = await render();
  const d = host.querySelector("details.fold") as HTMLDetailsElement;
  expect(d.querySelector(".fold-title")?.textContent).toBe("What these controls do");
  expect(d.querySelector(".fold-summary")?.textContent).toBe("Default caps $2 a day, $20 a month");
  expect(d.open).toBe(false);
  for (const s of ["refuse them until it resets", "nothing they write is sent to Anthropic", "leaves the app working", "can’t sign in. Re-enable undoes that"])
    expect(d.querySelector(".fold-body")?.textContent).toContain(s);
  done();
});

it("the user list stays open, outside the fold", async () => {
  overview = [{ user_id: "u1", email: "a@example.com", joined_at: "2026-12-01T00:00:00Z", last_active_at: null, usage: [], tokens_revoked_at: null, disabled_at: null, reason: null }];
  const { host, done } = await render();
  const name = [...host.querySelectorAll(".row-label")].find((e) => e.textContent?.startsWith("a@example.com"))!;
  expect(name).toBeTruthy();
  expect(name.closest("details")).toBeNull();
  expect((host.querySelector("details.fold") as HTMLDetailsElement).open).toBe(false);
  done();
});
