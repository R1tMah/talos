// @vitest-environment happy-dom
// The journal entry overlay saves an entry's date with its body and title.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  captureJournalEntry: vi.fn(async () => ({ status: "saved", id: "new" })),
  updateJournalEntry: vi.fn(async () => ({ status: "saved" })),
  remove: vi.fn(async () => ({ status: "saved" })),
}));
vi.mock("@/lib/notesData", () => ({ notesApi: api }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { getClaims: async () => ({ data: null }), getSession: async () => ({ data: { session: null } }) } }) }));

import { JournalEntryOverlay } from "@/components/JournalEntryOverlay";
import type { JournalEntry } from "@/lib/JournalEntry";

const entry = { id: "e1", kind: "personal", logical_date: "2026-12-20", title: "Walk", body: "Cold out." } as JournalEntry;
let root: Root;
let host: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 23, 12));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const render = (value: JournalEntry | null) =>
  act(async () => root.render(createElement(JournalEntryOverlay, { entry: value, kind: "personal", owner: false, journals: null, onClose: () => {} })));
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === name)!;
const dateInput = () => host.querySelector<HTMLInputElement>('input[type="date"]');
const pick = (value: string) => act(async () => {
  const input = dateInput()!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

it("an existing entry opens ready to edit, with a date input that stops at today", async () => {
  await render(entry);
  expect(host.querySelector("h1")?.textContent).toMatch(/Dec 20/);
  expect(host.querySelector("textarea")?.value).toBe("Cold out.");
  expect(button("Edit")).toBeUndefined();
  expect(button("Preview")).toBeUndefined();
  expect(dateInput()?.value).toBe("2026-12-20");
  expect(dateInput()?.max).toBe("2026-12-23");
});

it("a date-only change on an existing entry is saved with its body and title", async () => {
  await render(entry);
  await pick("2026-12-18");
  await act(async () => button("Done").click());
  expect(api.updateJournalEntry).toHaveBeenCalledExactlyOnceWith("e1", "Cold out.", "Walk", "2026-12-18", "personal", null, null);
});

it("Done with nothing changed writes nothing", async () => {
  await render(entry);
  await act(async () => button("Done").click());
  expect(api.updateJournalEntry).not.toHaveBeenCalled();
  expect(api.captureJournalEntry).not.toHaveBeenCalled();
});

it("a future date isn't taken", async () => {
  await render(entry);
  await pick("2026-12-24");
  expect(dateInput()?.value).toBe("2026-12-20");
  await act(async () => button("Done").click());
  expect(api.updateJournalEntry).not.toHaveBeenCalled();
});

it("a formatted entry previews its formatting, and a tap on the preview goes back to editing", async () => {
  await render({ ...entry, body: "**Cold** out.", body_format: "markdown" } as JournalEntry);
  await act(async () => button("Preview").click());
  expect(host.querySelector("textarea")).toBeNull();
  expect(host.querySelector("article strong")?.textContent).toBe("Cold");
  await act(async () => host.querySelector<HTMLElement>("article")!.click());
  expect(host.querySelector("textarea")?.value).toBe("**Cold** out.");
});

it("a new entry can be backdated", async () => {
  await render(null);
  expect(dateInput()?.value).toBe("2026-12-23");
  await pick("2026-12-22");
  await act(async () => {
    const body = host.querySelector("textarea")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(body, "Late entry.");
    body.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("Done").click());
  expect(api.captureJournalEntry).toHaveBeenCalledExactlyOnceWith(expect.any(String), "personal", "2026-12-22", "Late entry.", "", null, null);
});
