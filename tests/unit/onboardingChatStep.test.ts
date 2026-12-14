// The first log in Chat reads as a step of setup: the step number for this device, the
// setup's dots, and once the entry is seen, a move on by itself.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatStepBar } from "@/components/onboarding/ChatStepBar";
import { stepLabel } from "@/lib/onboarding/stepLabel";

// "Get in shape", so the targets screen is in the order.
const SHAPE = ["shape" as const];

const bar = (kind: "phone" | "computer", logged: boolean) =>
  renderToStaticMarkup(createElement(ChatStepBar, { kind, intents: SHAPE, logged, onNext() {}, onBack() {} }));

describe("stepLabel", () => {
  it("numbers first log last: 6 of 6 on a phone and 5 of 5 on a computer", () => {
    expect(stepLabel("first_log", "phone", SHAPE)).toBe("Step 6 of 6");
    expect(stepLabel("notifications", "phone", SHAPE)).toBe("Step 4 of 6");
    expect(stepLabel("laptop", "phone", SHAPE)).toBe("Step 5 of 6");
    expect(stepLabel("phone", "computer", SHAPE)).toBe("Step 4 of 5");
    expect(stepLabel("first_log", "computer", SHAPE)).toBe("Step 5 of 5");
  });
});

describe("ChatStepBar", () => {
  it("says which setup step this is, with the setup's dots up to it", () => {
    const html = bar("computer", false);
    expect(html).toContain("<b>Step 5 of 5</b> · log anything below");
    expect(html.match(/<span data-on="">/g)?.length).toBe(5);
    expect(html.match(/<span><\/span>/g)).toBeNull();
    const phone = bar("phone", false);
    expect(phone).toContain("<b>Step 6 of 6</b> · log anything below");
    expect(phone.match(/<span data-on="">/g)?.length).toBe(6);
  });
  it("is Chat-only without a connector branch", () => {
    expect(bar("phone", false)).not.toContain("Use Claude or Gemini");
  });
  it("once logged, celebrates finishing with Done to go straight in", () => {
    const html = bar("phone", true);
    expect(html).toContain("You’re all set!");
    expect(html).toContain(">Done</button>");
    expect(html).not.toContain("log anything below");
  });
});
