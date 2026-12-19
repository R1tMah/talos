// The areas screen as rendered: every area listed with what it turns on, Continue off until one is picked, and the
// "Something else" box only with it picked, holding what was saved (Back from the season).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ rpc: () => new Promise(() => {}) }) }));

import { IntentStep } from "@/components/onboarding/IntentStep";
import { INTENT_OPTIONS } from "@/lib/onboarding/INTENT_OPTIONS";
import type { Intent } from "@/lib/onboarding/types";

const render = (saved: Intent[], savedOther: string | null = null) =>
  renderToStaticMarkup(createElement(IntentStep, { saved, savedOther, onDone: () => {} }));

describe("IntentStep", () => {
  it("lists every area with its description, none ticked, with Continue off and no text box", () => {
    const html = render([]);
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    expect(html).toContain("<h2>What areas of your life would you like to track?</h2>");
    for (const o of INTENT_OPTIONS) {
      expect(html).toContain(esc(o.label));
      expect(html).toContain(esc(o.description));
    }
    expect(html.match(/aria-checked="false"/g)).toHaveLength(INTENT_OPTIONS.length);
    expect(html).toMatch(/<button type="button" class="btn btn-primary btn-block" disabled="">Continue/);
    expect(html).not.toContain("<input");
  });
  it("comes back with the saved answers ticked and the saved text in the box", () => {
    const html = render(["job", "other"], "learn piano");
    expect(html.match(/aria-checked="true"/g)).toHaveLength(2);
    expect(html).toContain('value="learn piano"');
    expect(html).not.toMatch(/btn-block" disabled/);
  });
});
