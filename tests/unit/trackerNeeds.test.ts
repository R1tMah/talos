// Chess says it needs a chess.com username only once we know there isn't one, on both pickers'
// rows (onboarding's TrackerPicker and Settings > Trackers share TabSections).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ rpc: () => new Promise(() => {}) }) }));

import { TrackerPicker } from "@/components/onboarding/TrackerPicker";
import { ARCHIVABLE } from "@/lib/tabs";
import { trackerNeeds } from "@/lib/trackerNeeds";

const NEED = "Needs your chess.com username";

describe("trackerNeeds", () => {
  it("asks for the username only when it's known to be missing", () => {
    expect(trackerNeeds("chess", null)).toContain(NEED);
    expect(trackerNeeds("chess", "uid:hikaru")).toBeNull();
    expect(trackerNeeds("chess", undefined)).toBeNull();
  });
  it("says nothing for any other tracker", () => {
    for (const { key } of ARCHIVABLE) if (key !== "chess") expect(trackerNeeds(key, null), key).toBeNull();
  });
});

describe("the Chess row", () => {
  const render = (chessKey: string | null | undefined) =>
    renderToStaticMarkup(createElement(TrackerPicker, { isOn: () => false, onToggle: () => {}, disabled: false, needs: (k) => trackerNeeds(k, chessKey) }));
  it("shows the need, in the description's style, with no username", () => {
    const html = render(null);
    expect(html).toMatch(new RegExp(`<span class="tracker-row-desc">${NEED}[^<]*</span>`));
    expect(html.match(new RegExp(NEED, "g"))).toHaveLength(1);
  });
  it("leaves it out once a username is set, or while it's unknown", () => {
    expect(render("uid:hikaru")).not.toContain(NEED);
    expect(render(undefined)).not.toContain(NEED);
  });
});
