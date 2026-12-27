// @vitest-environment happy-dom
// A person's Account section in People: the controls' explanation folded closed, the controls
// themselves outside it, and the owner's own account never offered Disable, caps or the AI switch.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { OverviewUser } from "@/lib/people/OverviewUser";

const budget = vi.hoisted(() => ({ owner: false }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/claude/readBudget", () => ({ readBudget: async () => ({ owner: budget.owner, daily_cap: 2, monthly_cap: 20, custom: false, ai_enabled: true }) }));
vi.mock("@/lib/claude/budgetSpend", () => ({ budgetSpend: () => ({ today: 0, month: 0 }) }));

const { PersonAccountSection } = await import("@/components/PersonAccountSection");

const user: OverviewUser = { user_id: "u1", email: "a@example.com", joined_at: "2026-12-01T00:00:00Z", last_active_at: null, usage: [], tokens_revoked_at: null, disabled_at: null, reason: null };

async function render(self = false) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(PersonAccountSection, { user, self, onChanged: () => {}, onNotice: () => {} })));
  await act(async () => {});
  return { host, done: () => act(() => root.unmount()) };
}

it("folds the controls' explanation, closed, keeping what each write does", async () => {
  budget.owner = false;
  const { host, done } = await render();
  const d = host.querySelector("details.fold") as HTMLDetailsElement;
  expect(d.querySelector(".fold-title")?.textContent).toBe("What these controls do");
  expect(d.querySelector(".fold-summary")?.textContent).toBe("Default caps $2 a day, $20 a month");
  expect(d.open).toBe(false);
  for (const s of ["refuse them until it resets", "nothing they write is sent to Anthropic", "leaves the app working", "can’t sign in. Re-enable undoes that"])
    expect(d.querySelector(".fold-body")?.textContent).toContain(s);
  done();
});

it("a friend's account offers the AI switch, caps, Revoke tokens and Disable, outside the fold", async () => {
  budget.owner = false;
  const { host, done } = await render();
  const labels = [...host.querySelectorAll(".row-label")].map((e) => e.textContent);
  expect(labels).toEqual(["AI", "Claude caps", "Revoke tokens", "Disable"]);
  expect(host.querySelector('[role="switch"]')?.closest("details")).toBeNull();
  expect(host.textContent).toContain("Today $0.00 of $2.00");
  done();
});

it("the owner's own account offers only Revoke tokens", async () => {
  budget.owner = true;
  const { host, done } = await render(true);
  expect([...host.querySelectorAll(".row-label")].map((e) => e.textContent)).toEqual(["Revoke tokens"]);
  expect(host.textContent).toContain("Never capped");
  done();
});
