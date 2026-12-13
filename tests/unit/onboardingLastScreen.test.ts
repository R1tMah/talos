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

const phone = (off: boolean) => {
  aiOff.current = off;
  return renderToStaticMarkup(createElement(FinishOnLaptopStep, { state: { checklistDone: [] } as unknown as OnboardingState, onDone() {} }));
};

describe("laptopExtras", () => {
  it("offers the connector and the extension, and drops only the connector while AI is off", () => {
    expect(laptopExtras(false)).toEqual(["connector", "extension"]);
    expect(laptopExtras(true)).toEqual(["extension"]);
  });
});

describe("the phone's last screen", () => {
  it("reads as optional and lists both, with Applications off", () => {
    const html = phone(false);
    expect(html).toContain("Also on a laptop (optional)");
    expect(html).toContain("You’re all set. On a computer you can also:");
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
  it("ends on a large Start using Talos", () => {
    expect(phone(false)).toMatch(/class="[^"]*btn-primary[^"]*ob-start[^"]*"[^>]*>Start using Talos</);
    expect(phone(false)).not.toContain(">Done<");
  });
});

describe("the computer's last screen", () => {
  it("reads as optional, keeps I'm on my phone, and ends on a large Start using Talos", () => {
    const html = renderToStaticMarkup(createElement(PhoneStep, { onDone() {}, onPhone() {} }));
    expect(html).toContain("Also on your phone (optional)");
    expect(html).toContain("I’m on my phone");
    expect(html).toMatch(/class="[^"]*ob-start[^"]*"[^>]*>Start using Talos</);
    expect(html).not.toContain(">Done<");
  });
});
