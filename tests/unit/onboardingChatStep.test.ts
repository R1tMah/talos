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
  renderToStaticMarkup(createElement(ChatStepBar, { kind, intents: SHAPE, logged, onNext() {}, onBack() {}, onConnector() {} }));

describe("stepLabel", () => {
  it("numbers first log 6 of 7 on a phone (after notifications) and 5 of 6 on a computer", () => {
    expect(stepLabel("first_log", "phone", SHAPE)).toBe("Step 6 of 7");
    expect(stepLabel("notifications", "phone", SHAPE)).toBe("Step 5 of 7");
    expect(stepLabel("first_log", "computer", SHAPE)).toBe("Step 5 of 6");
    expect(stepLabel("phone", "computer", SHAPE)).toBe("Step 6 of 6");
  });
});

describe("ChatStepBar", () => {
  it("says which setup step this is, with the setup's dots up to it", () => {
    const html = bar("computer", false);
    expect(html).toContain("<b>Step 5 of 6</b> · log anything below");
    expect(html.match(/<span data-on="">/g)?.length).toBe(5);
    expect(html.match(/<span><\/span>/g)?.length).toBe(1);
    const phone = bar("phone", false);
    expect(phone).toContain("<b>Step 6 of 7</b> · log anything below");
    expect(phone.match(/<span data-on="">/g)?.length).toBe(6);
  });
  it("keeps the connector path one tap away", () => {
    expect(bar("phone", false)).toContain("Use Claude or Gemini");
  });
  it("once logged, says it's moving on, with Next to go at once", () => {
    const html = bar("phone", true);
    expect(html).toContain("On to the next step");
    expect(html).toContain(">Next</button>");
    expect(html).not.toContain("log anything below");
  });
});
