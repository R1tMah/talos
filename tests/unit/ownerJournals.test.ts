import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: false as boolean | null }));

vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/journalsData", () => ({ useJournals: () => ({ rows: [{ id: "j1", name: "Gratitude" }], failed: false, reload: () => {} }) }));
vi.mock("@/components/JournalActions", () => ({ JournalActions: () => null }));
vi.mock("@/components/JournalEntries", () => ({
  JournalEntries: ({ kind, title, actions, owner }: { kind: string; title: string; actions: ReactNode; owner: boolean }) =>
    createElement("div", { "data-kind": kind, "data-owner": owner }, title, actions),
}));

const { JournalScreen } = await import("@/components/JournalScreen");
const render = (journal: Parameters<typeof JournalScreen>[0]["journal"]) => renderToStaticMarkup(createElement(JournalScreen, { journal }));

describe("Journal visibility for owner vs beta users", () => {
  it("hides Work and Content from beta users (and while owner status is unresolved)", () => {
    for (const owner of [false, null]) {
      state.owner = owner;
      for (const journal of ["journal", "content"] as const) expect(render(journal)).not.toContain(`data-kind="${journal}"`);
      expect(render("journal")).not.toContain(">Work<");
    }
    state.owner = false;
    expect(render("journal")).toContain("isn’t part of the beta yet");
  });

  it("always shows Personal and custom journals", () => {
    for (const owner of [false, null, true]) {
      state.owner = owner;
      expect(render("personal")).toContain('data-kind="personal"');
      expect(render("personal")).toContain(`data-owner="${owner === true}"`);
      expect(render({ id: "j1" })).toContain('data-kind="custom"');
      expect(render({ id: "j1" })).toContain("Gratitude");
    }
  });

  it("shows Work and Content to the owner", () => {
    state.owner = true;
    expect(render("journal")).toContain('data-kind="journal"');
    expect(render("journal")).toContain(">Work<");
    expect(render("content")).toContain('data-kind="content"');
  });

  it("a custom journal that doesn't exist says so", () => {
    state.owner = true;
    expect(render({ id: "nope" })).toContain("doesn’t exist any more");
  });
});
