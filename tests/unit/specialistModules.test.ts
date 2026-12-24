// The software-engineering trackers are optional modules: a non-owner finds LeetCode, System Design
// and AI-Assisted Mocks together in their own picker section (Behavioral stays the owner's), and
// Behavioral Mocks, the one of them that needs a model, offers no new round while AI is off. The
// defaults that leave them out of onboarding's Career are in onboardingIntent.test.ts.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: false as boolean | null, aiOff: null as boolean | null }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => state.aiOff }));
vi.mock("@/lib/mock/data", () => ({ useMockHistory: () => ({ rows: [], failed: false, reload: async () => {} }), lastAnswer: () => null, mockApi: {}, readPdf: async () => null }));
vi.mock("@/lib/useDictation", () => ({ useDictation: () => ({}) }));
vi.mock("@/components/TabArchive", () => ({ ArchiveButton: () => null, ArchivedBar: () => null }));

const { TabSections } = await import("@/components/TabSections");
const { BehavioralScreen } = await import("@/components/BehavioralScreen");

const section = (html: string, title: string) => html.split("<details").find((d) => d.includes(`>${title}<`)) ?? "";

describe("the software-engineering section", () => {
  beforeEach(() => {
    state.owner = false;
  });

  it("gives a non-owner LeetCode, System Design and AI-Assisted Mocks together, without Behavioral", () => {
    const html = renderToStaticMarkup(createElement(TabSections, { isOn: () => false, onToggle: () => {} }));
    const prep = section(html, "Software engineering prep");
    for (const label of ["LeetCode", "System Design Mocks", "AI-Assisted Mocks"]) expect(prep).toContain(`aria-label="${label} on"`);
    expect(html).not.toContain("Behavioral Mocks");
    expect(prep).toContain("0 of 3 on");
    expect(section(html, "Recruiting")).not.toContain("LeetCode");
  });

  it("gives the owner all four, Behavioral included", () => {
    state.owner = true;
    const html = renderToStaticMarkup(createElement(TabSections, { isOn: () => true, onToggle: () => {} }));
    const prep = section(html, "Software engineering prep");
    expect(prep).toContain('aria-label="Behavioral Mocks on"');
    expect(prep).toContain("4 of 4 on");
  });
});

describe("Behavioral Mocks with AI off", () => {
  it("offers no new round, and says why", () => {
    state.aiOff = true;
    const html = renderToStaticMarkup(createElement(BehavioralScreen));
    expect(html).toContain("new mocks wait until AI is back on");
    expect(html).not.toContain("Company");
  });

  it("offers a new round while AI is on, or still unknown", () => {
    for (const off of [false, null]) {
      state.aiOff = off;
      const html = renderToStaticMarkup(createElement(BehavioralScreen));
      expect(html).not.toContain("wait until AI is back on");
    }
  });
});
