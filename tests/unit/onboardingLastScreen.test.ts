// The last onboarding screen on each device: "You're all set!" and Go to Home. Claude or Gemini
// and the Chrome add-on are never a step there, only one quiet line pointing to Settings, which
// names Claude and Gemini only once AI is known to be on. A computer keeps the phone QR code.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const aiOff = vi.hoisted(() => ({ current: false as boolean | null }));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => aiOff.current }));

import { FinishOnLaptopStep } from "@/components/onboarding/FinishOnLaptopStep";
import { PhoneStep } from "@/components/onboarding/PhoneStep";

const render = (screen: "phone" | "computer", off: boolean | null) => {
  aiOff.current = off;
  return renderToStaticMarkup(
    screen === "phone" ? createElement(FinishOnLaptopStep, { onDone() {} }) : createElement(PhoneStep, { onDone() {}, onPhone() {} }),
  );
};

describe.each(["phone", "computer"] as const)("the %s's last screen", (screen) => {
  it("leads with You're all set! and ends on a large Go to Home button", () => {
    const html = render(screen, false);
    expect(html).toContain('<h1 class="ob-all-set">You’re all set!</h1>');
    expect(html).toMatch(/class="[^"]*btn-primary[^"]*ob-start[^"]*"[^>]*>Go to Home</);
  });
  it("offers no setup for Claude, Gemini or the Chrome add-on: no buttons, no steps", () => {
    const html = render(screen, false);
    for (const gone of ["MCP", "Connect extension", "Set up", "Chrome extension", "Copy link", "Setup checklist", "extension"]) expect(html).not.toContain(gone);
    expect(html.match(/<button/g)?.length).toBe(screen === "phone" ? 1 : 2);
  });
  it("says once, quietly, that they're in Settings › Integrations", () => {
    expect(render(screen, false)).toContain("You can connect Claude or Gemini, or add the Chrome add-on for job applications, any time in Settings › Integrations.");
  });
  it("leaves Claude and Gemini out while AI is off, or not known yet", () => {
    for (const off of [true, null]) {
      const html = render(screen, off);
      expect(html).not.toContain("Claude");
      expect(html).toContain("You can add the Chrome add-on for job applications any time in Settings › Integrations.");
    }
  });
});

describe("the computer's last screen", () => {
  it("keeps the phone QR code and I'm on my phone", () => {
    const html = render("computer", false);
    expect(html).toContain("Also on your phone (optional)");
    expect(html).toContain("I’m on my phone");
  });
});
