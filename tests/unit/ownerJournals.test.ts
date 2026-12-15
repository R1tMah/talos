import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: false as boolean | null }));

vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set<string>(), failed: false, reload: () => {} }) }));
vi.mock("@/lib/journalsData", () => ({ useJournals: () => ({ rows: [], failed: false, reload: () => {} }) }));
vi.mock("@/lib/useGroupTab", () => ({
  useGroupTab: () => ({
    current: { tab: "personal", key: "personal", label: "Personal" },
    options: [{ value: "personal", label: "Personal" }],
    pick: () => {},
  }),
}));
vi.mock("@/components/Notepad", () => ({
  NotepadScreen: ({ kind, switcher }: { kind: string; switcher?: ReactNode }) =>
    createElement("div", { "data-kind": kind }, switcher),
}));

const { Journals } = await import("@/app/tabs/journals/Journals");

describe("Journals visibility for owner vs beta users", () => {
  it("hides Work and Content for beta users (and while owner status is unresolved)", () => {
    for (const owner of [false, null]) {
      state.owner = owner;
      const html = renderToStaticMarkup(createElement(Journals, { initial: null, initialRaw: "work" }));
      expect(html).not.toContain(">Work<");
      expect(html).not.toContain(">Content<");
      expect(html).toContain('data-kind="personal"');
    }
  });

  it("shows Personal, Work, and Content to the owner and opens Work or Content from ?tab=", () => {
    state.owner = true;
    const workHtml = renderToStaticMarkup(createElement(Journals, { initial: null, initialRaw: "work" }));
    expect(workHtml).toContain(">Personal<");
    expect(workHtml).toContain(">Work<");
    expect(workHtml).toContain(">Content<");
    expect(workHtml).toContain('data-kind="journal"');

    const contentHtml = renderToStaticMarkup(createElement(Journals, { initial: null, initialRaw: "content" }));
    expect(contentHtml).toContain('data-kind="content"');
  });
});
