import { describe, expect, it } from "vitest";
import { ABOUT_TABS } from "@/lib/about";
import { aboutUserText } from "@/lib/aboutUserText";

describe("aboutUserText", () => {
  const text = aboutUserText({});

  it("leaves out every owner-only tab and keeps every shared one", () => {
    for (const t of ABOUT_TABS) {
      const line = `- ${t.label} (${t.where}`;
      if (t.ownerOnly) expect(text, t.label).not.toContain(line);
      else expect(text, t.label).toContain(line);
    }
  });

  it("drops Watch and the owner's archived marks, and says what it is", () => {
    expect(text).not.toContain("Watch tabs:");
    expect(text).not.toContain(", archived)");
    expect(text.startsWith("This is TALOS as a beta user sees it.")).toBe(true);
  });

  it("uses the owner's edits to a shared entry", () => {
    expect(aboutUserText({ runs: "Edited runs text." })).toContain("- Runs (Home): Edited runs text.");
  });
});
