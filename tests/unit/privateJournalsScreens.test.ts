// @vitest-environment happy-dom
// Private journals as the screens show it: the Seasons intro's switch (on by default, turned on
// by the Create my season tap, then the recovery key and Continue), Settings > Private journals
// in each status, and locked Season text with Unlock. The keys and encryption are
// private-journals-core's; here a fake PrivateJournals stands in for its provider.

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrivateJournals } from "@/lib/privateJournals/PrivateJournals";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";

const state = vi.hoisted(() => ({
  preview: false,
  owner: false as boolean | null,
  seasons: null as unknown[] | null,
  entries: [] as unknown[],
}));

vi.mock("@/lib/onboarding/useOnboardingActions", () => ({ useOnboardingActions: () => ({ preview: state.preview }) }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/" }));
vi.mock("@/lib/seasonsData", () => ({ useSeasons: () => ({ rows: state.seasons, failed: false, reload: () => {} }), seasonsApi: {} }));
vi.mock("@/lib/useSeasonJournalPicks", () => ({ useSeasonJournalPicks: () => ({ picks: [], failed: false, reload: () => {}, savePick: async () => {} }) }));
vi.mock("@/lib/journalsData", () => ({ useJournals: () => ({ rows: [], failed: false }) }));
vi.mock("@/components/ExportButton", () => ({ ExportButton: () => null }));
vi.mock("@/components/TabArchive", () => ({ ArchiveButton: () => null, ArchivedBar: () => null }));
vi.mock("@/lib/loadJournalEntries", () => ({ loadJournalEntries: async () => state.entries }));
vi.mock("@/lib/undo", () => ({ useDataChanged: () => {}, dataChanged: () => {}, showToast: () => {} }));

const { SeasonIntro } = await import("@/components/onboarding/SeasonIntro");
const { default: PrivateJournalsSettingsPage } = await import("@/app/settings/private-journals/page");
const { LongTermScreen } = await import("@/components/LongTerm");
const { JournalEntries } = await import("@/components/JournalEntries");
const { seasonIntroSwitch } = await import("@/lib/privateJournals/seasonIntroSwitch");
const { seasonIntroTap } = await import("@/lib/privateJournals/seasonIntroTap");
const { privateJournalsRowValue } = await import("@/lib/privateJournals/privateJournalsRowValue");
const { saveRecoveryKey } = await import("@/lib/privateJournals/saveRecoveryKey");
const { filterJournalEntries } = await import("@/lib/filterJournalEntries");

type Calls = Record<"turnOn" | "unlock" | "unlockWithRecoveryKey" | "showRecoveryKey" | "addPasskey", unknown[][]>;

function fake(status: PrivateJournals["status"], answers: Partial<{ turnOn: Awaited<ReturnType<PrivateJournals["turnOn"]>>; unlock: boolean; recovery: boolean }> = {}) {
  const calls: Calls = { turnOn: [], unlock: [], unlockWithRecoveryKey: [], showRecoveryKey: [], addPasskey: [] };
  const value: PrivateJournals = {
    status,
    turnOn: async () => (calls.turnOn.push([]), answers.turnOn ?? { recoveryKey: "KEY-1234" }),
    unlock: async () => (calls.unlock.push([]), answers.unlock ?? true),
    unlockWithRecoveryKey: async (key) => (calls.unlockWithRecoveryKey.push([key]), answers.recovery ?? true),
    showRecoveryKey: async () => (calls.showRecoveryKey.push([]), "KEY-1234"),
    addPasskey: async () => (calls.addPasskey.push([]), true),
  };
  return { value, calls };
}

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  state.preview = false;
  state.owner = false;
  state.seasons = null;
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const mount = (value: PrivateJournals, child: ReactNode) =>
  act(async () => root.render(createElement(PrivateJournalsContext.Provider, { value }, child)));
const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
const tap = (el: Element | undefined) => {
  if (!el) throw new Error("nothing to tap");
  return act(async () => (el as HTMLElement).click());
};
const privacySwitch = () => container.querySelector<HTMLButtonElement>('button[role="switch"]');

describe("what the Seasons intro decides", () => {
  it("shows the switch only where it can be turned on, and as on when it already is", () => {
    expect(seasonIntroSwitch("off")).toBe("editable");
    expect(seasonIntroSwitch("locked")).toBe("already_on");
    expect(seasonIntroSwitch("unlocked")).toBe("already_on");
    expect(seasonIntroSwitch("unsupported")).toBe("hidden");
    expect(seasonIntroSwitch("loading")).toBe("hidden");
  });

  it("turns on only from a real run, with the switch on, while it's off", () => {
    const base = { status: "off" as const, preview: false, on: true, shownKey: false };
    expect(seasonIntroTap(base)).toBe("turn_on");
    expect(seasonIntroTap({ ...base, on: false })).toBe("continue");
    expect(seasonIntroTap({ ...base, preview: true })).toBe("continue");
    expect(seasonIntroTap({ ...base, shownKey: true })).toBe("continue");
    expect(seasonIntroTap({ ...base, status: "unlocked" })).toBe("continue");
    expect(seasonIntroTap({ ...base, status: "unsupported" })).toBe("continue");
  });
});

describe("Seasons intro", () => {
  it("turns it on from Create my season, then shows the recovery key and Continue", async () => {
    const { value, calls } = fake("off");
    const onDone = vi.fn();
    await mount(value, createElement(SeasonIntro, { onDone }));
    expect(privacySwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(calls.turnOn).toHaveLength(0);

    await tap(button("Create my season"));
    expect(calls.turnOn).toHaveLength(1);
    expect(onDone).not.toHaveBeenCalled();
    expect(container.textContent).toContain("KEY-1234");
    expect(button("Copy")).toBeDefined();
    expect(button("Save")).toBeDefined();
    expect(container.textContent).toContain("Settings > Private journals");

    await tap(button("Continue"));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(calls.turnOn).toHaveLength(1);
  });

  it("flips the switch off and stays when Face ID is cancelled; the next tap goes on", async () => {
    const { value, calls } = fake("off", { turnOn: { cancelled: true } });
    const onDone = vi.fn();
    await mount(value, createElement(SeasonIntro, { onDone }));
    await tap(button("Create my season"));
    expect(onDone).not.toHaveBeenCalled();
    expect(privacySwitch()?.getAttribute("aria-checked")).toBe("false");
    expect(container.textContent).toContain("You can turn this on later in Settings.");

    await tap(button("Create my season"));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(calls.turnOn).toHaveLength(1);
  });

  it("goes straight on with the switch off", async () => {
    const { value, calls } = fake("off");
    const onDone = vi.fn();
    await mount(value, createElement(SeasonIntro, { onDone }));
    await tap(privacySwitch()!);
    await tap(button("Create my season"));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(calls.turnOn).toHaveLength(0);
  });

  it("hides the switch on a device that can't, and works as before", async () => {
    const { value, calls } = fake("unsupported");
    const onDone = vi.fn();
    await mount(value, createElement(SeasonIntro, { onDone }));
    expect(privacySwitch()).toBeNull();
    await tap(button("Create my season"));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(calls.turnOn).toHaveLength(0);
  });

  it("shows it as on without a second Face ID after coming Back", async () => {
    for (const status of ["unlocked", "locked"] as const) {
      const { value, calls } = fake(status);
      const onDone = vi.fn();
      await mount(value, createElement(SeasonIntro, { onDone }));
      expect(privacySwitch()?.getAttribute("aria-checked")).toBe("true");
      expect(privacySwitch()?.disabled).toBe(true);
      await tap(button("Create my season"));
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(calls.turnOn).toHaveLength(0);
    }
  });

  it("never turns it on in the owner's preview", async () => {
    state.preview = true;
    const { value, calls } = fake("off");
    const onDone = vi.fn();
    await mount(value, createElement(SeasonIntro, { onDone }));
    expect(privacySwitch()?.getAttribute("aria-checked")).toBe("true");
    await tap(button("Create my season"));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(calls.turnOn).toHaveLength(0);
  });
});

describe("Settings > Private journals", () => {
  it("lists the row with where this device stands", () => {
    expect(privateJournalsRowValue("unlocked")).toBe("On");
    expect(privateJournalsRowValue("off")).toBe("Off");
    expect(privateJournalsRowValue("locked")).toBe("Locked");
    expect(privateJournalsRowValue("unsupported")).toBe("Not on this device");
    expect(privateJournalsRowValue("loading")).toBeUndefined();
  });

  it("off: says what's written gets made private, turns on, then shows the key", async () => {
    const { value, calls } = fake("off");
    await mount(value, createElement(PrivateJournalsSettingsPage));
    expect(container.textContent).toContain("Keep my Seasons and journals private");
    expect(container.textContent).toContain("already written");
    expect(button("Turn off")).toBeUndefined();
    await tap(button("Turn on"));
    expect(calls.turnOn).toHaveLength(1);
    // The provider flips the status once the keys exist; the key stays on screen across it.
    await mount({ ...value, status: "unlocked" }, createElement(PrivateJournalsSettingsPage));
    expect(container.textContent).toContain("KEY-1234");
  });

  it("unlocked: shows the key on request, adds a passkey, and says what losing everything means", async () => {
    const { value, calls } = fake("unlocked");
    await mount(value, createElement(PrivateJournalsSettingsPage));
    expect(container.textContent).not.toContain("KEY-1234");
    expect(container.textContent).toContain("no one can recover");
    await tap(button("Show recovery key"));
    expect(calls.showRecoveryKey).toHaveLength(1);
    expect(container.textContent).toContain("KEY-1234");
    await tap(button("Add a passkey on another device"));
    expect(calls.addPasskey).toHaveLength(1);
    expect(container.textContent).toContain("Passkey added.");
  });

  it("locked: unlocks with Face ID, or with a pasted recovery key", async () => {
    const { value, calls } = fake("locked", { recovery: false });
    await mount(value, createElement(PrivateJournalsSettingsPage));
    await tap(button("Unlock with Face ID"));
    expect(calls.unlock).toHaveLength(1);

    await tap(button("Use recovery key"));
    const field = container.querySelector<HTMLTextAreaElement>("textarea")!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setValue.call(field, "  WRONG-KEY ");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await tap(button("Unlock"));
    expect(calls.unlockWithRecoveryKey).toEqual([["WRONG-KEY"]]);
    expect(container.textContent).toContain("didn’t unlock");
  });

  it("unsupported: one line and nothing to tap", async () => {
    const { value } = fake("unsupported");
    await mount(value, createElement(PrivateJournalsSettingsPage));
    expect(container.textContent).toContain("can’t keep your Seasons and journals private");
    expect(button("Turn on")).toBeUndefined();
  });
});

describe("locked Season text", () => {
  const locked = { locked: true };
  const season = (plan: unknown) => ({ id: "s1", position: 1, name: "Spring", plan, startsOn: "2026-01-01", endsOn: null, notes: [{ id: "n1", date: "2026-02-01", label: null, body: locked }] });

  it("shows the name and dates, with Locked and Unlock where the plan and updates would be", async () => {
    state.seasons = [season(locked)];
    const { value, calls } = fake("locked");
    await mount(value, createElement(LongTermScreen));
    expect(container.textContent).toContain("Spring");
    expect(container.querySelectorAll(".locked-notice")).toHaveLength(2);
    await tap(container.querySelector(".locked-notice button")!);
    expect(calls.unlock).toHaveLength(1);
  });

  it("reads a lock marked on the Season row too", async () => {
    state.seasons = [{ ...season(""), locked: true, notes: [] }];
    const { value } = fake("locked");
    await mount(value, createElement(LongTermScreen));
    expect(container.querySelectorAll(".locked-notice")).toHaveLength(1);
    expect(container.textContent).not.toContain("No plan written");
  });

  it("reads the core's planLocked, and doesn't open the editor on the locked copy right after unlocking", async () => {
    state.seasons = [{ ...season(""), planLocked: true, notes: [] }];
    const { value, calls } = fake("locked");
    await mount(value, createElement(LongTermScreen));
    expect(container.querySelectorAll(".locked-notice")).toHaveLength(1);
    await tap(container.querySelector('button[aria-label="Edit Spring: name and dates"]')!);
    expect(calls.unlock).toHaveLength(1);
    expect(document.querySelector('input[value="Spring"]')).toBeNull();
  });

  it("asks to unlock before writing an update, and opens nothing when it doesn't", async () => {
    state.seasons = [season("My plan")];
    const { value, calls } = fake("locked", { unlock: false });
    await mount(value, createElement(LongTermScreen));
    expect(container.textContent).toContain("My plan");
    await tap(button("Add update"));
    expect(calls.unlock).toHaveLength(1);
    expect(container.querySelector("textarea")).toBeNull();
  });
});

describe("locked journal entries", () => {
  const entry = { id: "e1", journal_id: null, kind: "personal", logical_date: "2026-03-02", created_at: "2026-03-02T10:00:00Z" };
  const screen = () => createElement(JournalEntries, { kind: "personal", title: "Personal", owner: false, journals: [], actions: null });

  it("shows the date with Locked and Unlock, and tapping the entry asks to unlock instead of opening it", async () => {
    // private-journals-core's shape: the row says locked, the body is empty and the title null.
    state.entries = [{ ...entry, title: null, body: "", locked: true }];
    const { value, calls } = fake("locked", { unlock: false });
    await mount(value, screen());
    expect(container.textContent).toContain("Locked: unlock to read");
    expect(container.textContent).toContain("Mar");
    await tap(container.querySelector(".locked-notice button")!);
    expect(calls.unlock).toHaveLength(1);
    await tap(container.querySelector(".locked-notice")!.closest("[class]")!.parentElement!);
    expect(calls.unlock).toHaveLength(2);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("asks to unlock before New entry opens the editor", async () => {
    state.entries = [{ ...entry, title: "Walk", body: "by the river" }];
    const { value, calls } = fake("locked", { unlock: false });
    await mount(value, screen());
    expect(container.textContent).toContain("by the river");
    await tap(button("New entry"));
    expect(calls.unlock).toHaveLength(1);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("can't match a search, and don't break it", () => {
    const rows = [
      { id: "a", journal_id: null, kind: "personal", title: null, body: "walked by the river", logical_date: "2026-03-01", created_at: "2026-03-01T10:00:00Z" },
      { id: "b", journal_id: null, kind: "personal", title: { locked: true }, body: { locked: true }, logical_date: "2026-03-02", created_at: "2026-03-02T10:00:00Z" },
    ] as never;
    expect(filterJournalEntries(rows, "river", "", "").map((r) => r.id)).toEqual(["a"]);
    expect(filterJournalEntries(rows, "", "", "").map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("saving the recovery key", () => {
  it("uses the share sheet where it can take a file", async () => {
    const share = vi.fn(async () => {});
    const save = vi.fn();
    expect(await saveRecoveryKey("KEY-1234", { share, canShare: () => true }, save)).toBe("shared");
    const [[data]] = share.mock.calls as unknown as [[{ files: File[] }]];
    expect(await data.files[0].text()).toContain("KEY-1234");
    expect(save).not.toHaveBeenCalled();
  });

  it("does nothing more when the sheet is closed", async () => {
    const save = vi.fn();
    const share = vi.fn(async () => { throw Object.assign(new Error("closed"), { name: "AbortError" }); });
    expect(await saveRecoveryKey("KEY-1234", { share, canShare: () => true }, save)).toBe("cancelled");
    expect(save).not.toHaveBeenCalled();
  });

  it("downloads a text file where there's no share sheet", async () => {
    const save = vi.fn();
    expect(await saveRecoveryKey("KEY-1234", {}, save)).toBe("downloaded");
    const [[file]] = save.mock.calls as unknown as [[File]];
    expect(file.name).toBe("talos-recovery-key.txt");
    expect(await file.text()).toContain("KEY-1234");
  });
});
