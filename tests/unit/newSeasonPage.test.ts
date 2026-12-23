// @vitest-environment happy-dom
// Starting a new season from Seasons: Long Term hands off to the season form's page, and that page
// adds a second season beside the current one (onboarding's form edits the one there instead),
// then goes back where the user came from.

import { act, createElement, Suspense } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OnboardingActions } from "@/lib/onboarding/OnboardingActions";
import type { Season } from "@/lib/seasonsData";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const seasons = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("next/navigation", () => ({ useRouter: () => nav, useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children?: unknown }) => createElement("a", { href, ...rest }, children as never) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: {}, rpc: () => new Promise(() => {}) }) }));
vi.mock("@/lib/undo", () => ({ dataChanged: () => {}, showToast: () => {}, useDataChanged: () => {} }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: null, refresh: async () => {} }) }));
vi.mock("@/lib/seasonsData", () => ({ seasonsApi: {}, useSeasons: () => ({ rows: seasons.rows, failed: false, reload: () => {} }) }));
vi.mock("@/lib/useSeasonJournalPicks", () => ({ useSeasonJournalPicks: () => ({ picks: [], failed: false, reload: () => {}, savePick: async () => {} }) }));
vi.mock("@/lib/journalsData", () => ({ useJournals: () => ({ rows: [] }) }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => false }));
vi.mock("@/components/ExportButton", () => ({ ExportButton: () => null }));
vi.mock("@/components/SeasonJournalEntries", () => ({ SeasonJournalEntries: () => null }));

import NewSeasonPage from "@/app/tabs/long-term/new/page";
import { LongTermScreen } from "@/components/LongTerm";
import { SeasonStep } from "@/components/onboarding/SeasonStep";
import { OnboardingActionsContext } from "@/lib/onboarding/OnboardingActionsContext";

const CURRENT: Season = { id: "old", position: 1, name: "Fall", plan: "Old plan.", startsOn: "2026-09-01", endsOn: "2026-12-01", notes: [] };

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  nav.push.mockClear();
  nav.replace.mockClear();
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

function fakeActions() {
  const writes = {
    add: vi.fn(async (..._: unknown[]) => ({ status: "saved" as const, id: "new" })),
    update: vi.fn(async (..._: unknown[]) => ({ status: "saved" as const, id: "old" })),
    setDates: vi.fn(async (..._: unknown[]) => ({ status: "saved" as const, id: "old" })),
  };
  const loadSeasons = vi.fn(async () => [CURRENT]);
  const actions = { preview: false, store: { logEvent: vi.fn(async () => {}) }, loadSeasons, seasons: writes } as unknown as OnboardingActions;
  return { actions, writes, loadSeasons };
}

const setValue = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const button = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
const fillAndSubmit = async () => {
  await setValue(container.querySelector<HTMLInputElement>('input[placeholder="Name your season"]')!, "Winter");
  await setValue(container.querySelector<HTMLTextAreaElement>("#ob-intentions")!, "  Ski.\n\nRead.  ");
  await act(async () => button("Create season")!.click());
};

describe("the new season page", () => {
  it("adds a second season beside the current one, with the plan as typed, and goes back to Seasons", async () => {
    const { actions, writes, loadSeasons } = fakeActions();
    await act(async () =>
      root.render(
        createElement(OnboardingActionsContext.Provider, { value: actions },
          createElement(Suspense, null, createElement(NewSeasonPage, { searchParams: Promise.resolve({ from: "seasons" }) }))),
      ),
    );
    expect(container.querySelector<HTMLInputElement>('input[placeholder="Name your season"]')!.value).toBe("");
    expect(container.querySelector('a[href="/tabs/long-term"]')).not.toBeNull();
    await fillAndSubmit();
    expect(loadSeasons).not.toHaveBeenCalled();
    expect(writes.add).toHaveBeenCalledTimes(1);
    expect(writes.add.mock.calls[0].slice(0, 2)).toEqual(["Winter", "Ski.\n\nRead."]);
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.setDates).not.toHaveBeenCalled();
    expect(nav.replace).toHaveBeenCalledWith("/tabs/long-term");
  });

  it("returns to Home when opened from Home", async () => {
    const { actions } = fakeActions();
    await act(async () =>
      root.render(
        createElement(OnboardingActionsContext.Provider, { value: actions },
          createElement(Suspense, null, createElement(NewSeasonPage, { searchParams: Promise.resolve({}) }))),
      ),
    );
    expect(container.querySelector('a[aria-label="Back to Home"]')).not.toBeNull();
    await act(async () => button("Cancel")!.click());
    expect(nav.push).toHaveBeenCalledWith("/tabs");
  });

  it("while onboarding's form, with no `adds`, edits the season already there", async () => {
    const { actions, writes } = fakeActions();
    await act(async () =>
      root.render(createElement(OnboardingActionsContext.Provider, { value: actions }, createElement(SeasonStep, { onDone: () => {}, submitLabel: "Create season" }))),
    );
    await fillAndSubmit();
    expect(writes.add).not.toHaveBeenCalled();
    expect(writes.update).toHaveBeenCalledWith("old", "Winter", "Ski.\n\nRead.");
  });
});

describe("Long Term's Start a new season", () => {
  it("with no seasons, opens the season form's page", async () => {
    seasons.rows = [];
    await act(async () => root.render(createElement(LongTermScreen)));
    await act(async () => button("Start a season")!.click());
    expect(nav.push).toHaveBeenCalledWith("/tabs/long-term/new?from=seasons");
  });

  it("offers the wrap-up, then Skip opens the season form's page, never a bare New season sheet", async () => {
    seasons.rows = [CURRENT];
    await act(async () => root.render(createElement(LongTermScreen)));
    await act(async () => button("Start a new season")!.click());
    expect(container.textContent).toContain("Wrap up Fall?");
    expect(nav.push).not.toHaveBeenCalled();
    await act(async () => button("Skip")!.click());
    expect(nav.push).toHaveBeenCalledWith("/tabs/long-term/new?from=seasons");
    expect(container.textContent).not.toContain("New season");
    expect(container.textContent).not.toContain("Start season");
  });
});
