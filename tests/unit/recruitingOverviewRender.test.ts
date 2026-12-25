// @vitest-environment happy-dom
// The Recruiting overview as rendered, against a stand-in loader: what a brand-new account sees
// and can do first, what an account with everything on sees, and that a part whose tracker is
// off isn't offered.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RecruitingOverviewData } from "@/lib/recruiting/overview/RecruitingOverviewData";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/recruiting/overview/loadRecruitingOverview", () => ({ loadRecruitingOverview: load }));
vi.mock("@/lib/useUserTimeZone", () => ({ useUserTimeZone: () => "UTC" }));
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set() }) }));
vi.mock("@/lib/undo", () => ({ useDataChanged: () => {} }));
vi.mock("@/lib/date", async (orig) => ({ ...(await orig<typeof import("@/lib/date")>()), logicalToday: () => "2026-12-25", logicalDateIn: () => "2026-12-25" }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});
vi.mock("@/components/NewJobSheet", () => ({ NewJobSheet: () => "[Add opportunity sheet]" }));
vi.mock("@/components/interviews/ScheduleEventSheet", () => ({ ScheduleEventSheet: () => "[Schedule event sheet]" }));
vi.mock("@/components/documents/DocumentUploadForm", () => ({ DocumentUploadForm: () => "[Upload form]" }));
vi.mock("@/components/FormSheet", () => ({ Sheet: ({ children }: { children: unknown }) => children }));
vi.mock("@/components/recruiting/RecruitingPeriodSummary", () => ({
  RecruitingPeriodSummary: ({ cycles }: { cycles: { name: string }[] }) => `[Summary${cycles.map((c) => ` ${c.name}`).join("")}]`,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { RecruitingOverview } = await import("@/components/recruiting/RecruitingOverview");

const EMPTY: RecruitingOverviewData = { opportunities: [], reminders: new Map(), events: [], contacts: [], documents: 0 };
const saved = (id: string, capturedOn: string): OpportunityRow => ({
  id, organization: `Org ${id}`, role: "Analyst", link: null, description: null, location: null, employmentType: null, capturedOn,
  appliedOn: null, statusLabel: null, stage: "saved", closureReason: null, applicationId: null, toApplyId: `t-${id}`,
  nextActionReminderId: null, resumeName: null, created: `${capturedOn}T00:00:00Z`,
});
const TITLES: Record<string, string> = { applications: "Applications", callbacks: "Callbacks", prep: "Preparation", contacts: "Contacts", resume: "Resume" };

let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => vi.clearAllMocks());
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function render(entries: string[], onOpen = vi.fn()) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement(RecruitingOverview, { entries, titleOf: (c: string) => TITLES[c] ?? c, onOpen })));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}
const buttons = (root: ParentNode) => [...root.querySelectorAll("button")].map((b) => b.textContent?.trim());
const click = async (root: ParentNode, text: string, nth = 0) => {
  const b = [...root.querySelectorAll("button")].filter((x) => x.textContent?.trim() === text)[nth];
  if (!b) throw new Error(`no button "${text}" in: ${buttons(root).join(" | ")}`);
  await act(async () => void b.click());
};

it("a brand-new account with only Applications on is told what to do first, and can save an opportunity from it", async () => {
  load.mockResolvedValue({ ...EMPTY, events: null, contacts: null, documents: null });
  const page = await render(["applications", "prep"]);
  expect(load).toHaveBeenCalledWith(["applications", "prep"], "2026-12-25");
  const start = page.querySelector('section[aria-label="Start here"]')!;
  expect(start.textContent).toContain("Save your first opportunity");
  expect(start.textContent).not.toContain("Upload a resume");
  expect(start.textContent).not.toContain("Log an interview");
  expect(buttons(page)).not.toContain("Log an event");
  expect(buttons(page)).not.toContain("Upload document");
  expect(page.textContent).toContain("Nothing scheduled or due in the next two weeks.");
  expect(page.textContent).not.toMatch(/streak|great|keep it up|goal/i);

  await click(start, "Add opportunity");
  expect(page.textContent).toContain("[Add opportunity sheet]");
});

it("with everything on and empty, each part says what to do first, and each opens its own sheet", async () => {
  load.mockResolvedValue(EMPTY);
  const page = await render(["applications", "callbacks", "prep", "contacts", "resume"]);
  const start = page.querySelector('section[aria-label="Start here"]')!;
  expect([...start.querySelectorAll(".cell-main")].map((p) => p.textContent)).toEqual(["Save your first opportunity", "Upload a resume", "Log an interview"]);
  await click(start, "Log an event");
  expect(page.textContent).toContain("[Schedule event sheet]");
  await click(start, "Upload document");
  expect(page.textContent).toContain("[Upload form]");
});

it("once there's something in each part, no Start here; saved roles list newest first and Show all opens Applications on Saved", async () => {
  const onOpen = vi.fn();
  load.mockResolvedValue({
    ...EMPTY,
    documents: 2,
    events: [{ callbackId: "cb1", status: "completed", date: "2026-12-01" }],
    opportunities: ["01", "02", "03", "04", "05", "06"].map((d) => saved(d, `2026-12-${d}`)),
  });
  const page = await render(["applications", "callbacks", "resume"], onOpen);
  expect(page.querySelector('section[aria-label="Start here"]')).toBeNull();
  const rows = [...page.querySelectorAll('section[aria-label="Saved, not applied"] a')];
  expect(rows.map((a) => a.getAttribute("href"))).toEqual(["06", "05", "04", "03", "02"].map((d) => `/tabs/applications/to-apply/t-${d}`));
  await click(page, "Show all 6 saved");
  expect(onOpen).toHaveBeenCalledWith("applications", "view=saved");
});

it("lists the trackers it was given as ways in, and opening one switches the group to it", async () => {
  const onOpen = vi.fn();
  load.mockResolvedValue({ ...EMPTY, documents: 1, events: [{ callbackId: "x", status: "completed", date: "2026-12-01" }], opportunities: [saved("01", "2026-12-01")] });
  const page = await render(["applications", "callbacks", "contacts"], onOpen);
  const open = page.querySelector('section[aria-label="Open"]')!;
  expect([...open.querySelectorAll("button")].map((b) => b.querySelector("span span")?.textContent)).toEqual(["Applications", "Callbacks", "Contacts"]);
  await click(open, [...open.querySelectorAll("button")][2].textContent!.trim());
  expect(onOpen).toHaveBeenCalledWith("contacts");
});

it("a failed read offers Retry instead of an empty list", async () => {
  load.mockResolvedValue(null);
  const page = await render(["applications"]);
  expect(page.textContent).toContain("Couldn’t load the overview.");
  expect(page.textContent).not.toContain("Nothing scheduled");
});

it("offers the summary each earlier recruiting cycle with an event or an application, from the trackers that are on", async () => {
  load.mockResolvedValue({
    ...EMPTY,
    events: [{ callbackId: "cb1", status: "completed", date: "2025-10-01" }, { callbackId: "cb2", status: "completed", date: "2026-07-01" }],
    opportunities: [{ ...saved("01", "2024-09-01"), appliedOn: "2024-09-02", stage: "applied" }],
  });
  expect((await render(["applications", "callbacks"])).textContent).toContain("[Summary 2025–26 2024–25]");
  await cleanup?.();
  expect((await render(["applications"])).textContent).toContain("[Summary 2024–25]");
});
