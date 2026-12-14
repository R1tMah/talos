// The last onboarding screen on each device: setup is finished, the other device is optional,
// and it ends on Start using Talos. A phone lists what a computer adds: both the connector and
// the extension, the extension even with Applications off, the connector not while AI is off.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const aiOff = vi.hoisted(() => ({ current: false as boolean | null }));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => aiOff.current }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => null }));
vi.mock("@/lib/onboarding/useChecklistFacts", () => ({ useChecklistFacts: () => null }));
// Applications archived: the extension is still offered.
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set(["applications"]), failed: false, reload() {} }) }));

import { FinishOnLaptopStep } from "@/components/onboarding/FinishOnLaptopStep";
import { PhoneStep } from "@/components/onboarding/PhoneStep";
import { checklistText } from "@/lib/onboarding/checklistText";
import { laptopExtras } from "@/lib/onboarding/laptopExtras";
import type { OnboardingState } from "@/lib/onboarding/types";

const phone = (off: boolean, firstLogAt: string | null = null) => {
  aiOff.current = off;
  return renderToStaticMarkup(createElement(FinishOnLaptopStep, { state: { checklistDone: [], firstLogAt } as unknown as OnboardingState, onDone() {} }));
};

describe("laptopExtras", () => {
  it("offers the connector and the extension, and drops only the connector while AI is off", () => {
    expect(laptopExtras(false)).toEqual(["connector", "extension"]);
    expect(laptopExtras(true)).toEqual(["extension"]);
  });
});

describe("the phone's wrap-up screen", () => {
  it("leads with bigger You're all set! first, then optional later-on-laptop features", () => {
    const html = phone(false);
    expect(html).toContain('<h1 class="ob-all-set">You’re all set!</h1>');
    expect(html).toContain("If you want, later on a laptop you can also add these features:");
    expect(html).toContain(checklistText.connector.label);
    expect(html).toContain(checklistText.extension.label);
    expect(html).toContain("Copy link");
    expect(html).toContain("Setup checklist");
  });
  it("leaves out the connector while AI is off, keeping the extension", () => {
    const html = phone(true);
    expect(html).not.toContain(checklistText.connector.label);
    expect(html).toContain(checklistText.extension.label);
  });
  it("ends on a large Log your first item button (or Start using Talos if already logged)", () => {
    expect(phone(false)).toMatch(/class="[^"]*btn-primary[^"]*ob-start[^"]*"[^>]*>Log your first item</);
    expect(phone(false, "2026-12-13T10:00:00Z")).toMatch(/class="[^"]*btn-primary[^"]*ob-start[^"]*"[^>]*>Start using Talos</);
    expect(phone(false)).not.toContain(">Done<");
  });
});

describe("the computer's setup screen", () => {
  it("leads with You're all set!, offers MCP and Chrome extension setup inline, keeps I'm on my phone, and ends on Log your first item", () => {
    aiOff.current = false;
    const html = renderToStaticMarkup(createElement(PhoneStep, { onDone() {}, onPhone() {} }));
    expect(html).toContain('<h1 class="ob-all-set">You’re all set!</h1>');
    expect(html).toContain("Claude or Gemini (MCP)");
    expect(html).toContain("Chrome extension");
    expect(html).toContain("Connect extension");
    expect(html).toContain("Also on your phone (optional)");
    expect(html).toContain("I’m on my phone");
    expect(html).toMatch(/class="[^"]*ob-start[^"]*"[^>]*>Log your first item</);
  });
  it("hides MCP setup while AI is off, keeping Chrome extension setup", () => {
    aiOff.current = true;
    const html = renderToStaticMarkup(createElement(PhoneStep, { onDone() {}, onPhone() {} }));
    expect(html).not.toContain("Claude or Gemini (MCP)");
    expect(html).toContain("Chrome extension");
  });
});
