// A failed read reports the read error instead of rendering nothing (components/LoadFailed.tsx), so a
// section never passes for "nothing to do". Rendered to markup: hooks are mocked, no browser.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const g = vi.hoisted(() => ({
  general: { rows: null as unknown[] | null, failed: false, reload: () => {} },
  apply: { rows: null as unknown[] | null, failed: false, reload: () => {} },
}));
vi.mock("@/lib/generalReminders", () => ({ useGeneralReminders: () => g.general, generalRemindersApi: {} }));
vi.mock("@/lib/remindersData", () => ({ useReminders: () => g.apply, remindersApi: {} }));
vi.mock("@/lib/jobAttachmentsData", () => ({ useAttachmentCounts: () => null }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

const { LoadFailed } = await import("@/components/LoadFailed");
const { Reminders } = await import("@/components/Reminders");
const { ApplyReminders } = await import("@/components/ApplyReminders");

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

beforeEach(() => {
  g.general = { rows: null, failed: false, reload: () => {} };
  g.apply = { rows: null, failed: false, reload: () => {} };
});

describe("LoadFailed", () => {
  it("is an alert that names the failed read, with Retry when there's a reload", () => {
    const out = html(createElement(LoadFailed, { message: "Couldn’t load Runs.", onRetry: () => {} }));
    expect(out).toContain('role="alert"');
    expect(out).toContain("Couldn’t load Runs.");
    expect(out).toMatch(/<button[^>]*>Retry<\/button>/);
  });

  it("has no Retry when nothing can reload", () => {
    const out = html(createElement(LoadFailed));
    expect(out).toContain("Couldn’t load this data.");
    expect(out).not.toContain("Retry");
  });
});

describe("Reminders on TALOS", () => {
  it("renders nothing while loading", () => {
    expect(html(createElement(Reminders))).toBe("");
  });

  it("reports a read failure under its header", () => {
    g.general.failed = true;
    const out = html(createElement(Reminders));
    expect(out).toContain("Reminders");
    expect(out).toContain("Couldn’t load this data.");
    expect(out).toContain("Retry");
    expect(out).not.toContain("Nothing to remember");
  });

  it("an empty list still says so", () => {
    g.general.rows = [];
    expect(html(createElement(Reminders))).toContain("Nothing to remember.");
  });
});

describe("To apply", () => {
  it("banner and list both report read failures", () => {
    g.apply.failed = true;
    for (const variant of ["banner", "list"] as const) {
      const out = html(createElement(ApplyReminders, { variant }));
      expect(out).toContain("To apply");
      expect(out).toContain("Couldn’t load this data.");
    }
  });

  it("the banner hides when there's nothing to apply to; the list says so", () => {
    g.apply.rows = [];
    expect(html(createElement(ApplyReminders, { variant: "banner" }))).toBe("");
    expect(html(createElement(ApplyReminders, { variant: "list" }))).toContain("Nothing to apply to.");
  });
});
