// The software-engineering trackers are optional modules: a non-owner finds LeetCode, System Design
// and AI-Assisted Mocks together inside Preparation in the picker (Behavioral stays the owner's), and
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
const insidePrep = (html: string) => section(html, "Recruiting").split('aria-label="Inside Preparation"')[1]?.split("</div></div>")[0] ?? "";

describe("the software-engineering section", () => {
  beforeEach(() => {
    state.owner = false;
  });

  it("gives a non-owner LeetCode, System Design and AI-Assisted Mocks together inside Preparation, without Behavioral", () => {
    const html = renderToStaticMarkup(createElement(TabSections, { isOn: () => false, onToggle: () => {} }));
    const inside = insidePrep(html);
    for (const label of ["LeetCode", "System Design Mocks", "AI-Assisted Mocks"]) expect(inside).toContain(`aria-label="${label} on"`);
    expect(inside).toContain("Optional, for software-engineering interviews");
    expect(inside).not.toContain('aria-label="Preparation on"');
    expect(html).not.toContain("Behavioral Mocks");
    // Every one of them comes after Preparation's own switch.
    const recruiting = section(html, "Recruiting");
    expect(recruiting.indexOf('aria-label="Preparation on"')).toBeLessThan(recruiting.indexOf('aria-label="LeetCode on"'));
    expect(html).not.toContain("Software engineering prep");
  });

  it("gives the owner all four, Behavioral included", () => {
    state.owner = true;
    const html = renderToStaticMarkup(createElement(TabSections, { isOn: () => true, onToggle: () => {} }));
    expect(insidePrep(html)).toContain('aria-label="Behavioral Mocks on"');
    expect(section(html, "Recruiting")).toContain("9 of 9 on");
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
