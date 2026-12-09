// Deleting a Watch source for good: the question asked (lib), the sheet that asks it, and the
// way in from every kind's settings and from the Watch list, rendered to markup (no browser).

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { WatchKind } from "@/lib/watch/types";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

const { deleteWording } = await import("@/lib/watch/deleteWording");
const { DeleteSourceSheet } = await import("@/components/watch/DeleteSourceSheet");
const { SourceForm, DEFAULTS } = await import("@/components/watch/SourceForm");
const { SourceRows } = await import("@/components/watch/SourceRows");

const KINDS: WatchKind[] = ["espn_team", "espn_news", "headlines", "jobs", "weather", "transit", "newsletter", "calendar"];

describe("Watch: the delete question", () => {
  it("asks to delete for good, says everything it saved goes, and that it can't be undone", () => {
    const w = deleteWording({ kind: "newsletter", title: "Morning Brew", enabled: true });
    expect(w.title).toBe("Delete Morning Brew for good?");
    expect(w.body).toBe("This removes it and everything it saved. This can't be undone.");
  });

  it("names what else goes for the kinds that keep more, and that a calendar's events stay in Google", () => {
    expect(deleteWording({ kind: "jobs", title: "Jobs", enabled: true }).body).toMatch(/everything it saved\. That includes every posting it has seen.*This can't be undone\.$/);
    expect(deleteWording({ kind: "espn_team", title: "Blazers", enabled: true }).body).toContain("followed players and saved stats");
    expect(deleteWording({ kind: "calendar", title: "Calendar", enabled: true }).body).toContain("Your events stay in Google Calendar");
  });

  it("offers Hide instead only while the source is shown", () => {
    expect(deleteWording({ kind: "jobs", title: "Jobs", enabled: true }).hideInstead).toBe(true);
    expect(deleteWording({ kind: "jobs", title: "Jobs", enabled: false }).hideInstead).toBe(false);
  });
});

describe("Watch: the delete sheet", () => {
  const sheet = (enabled: boolean, onHide?: () => void) => renderToStaticMarkup(createElement(DeleteSourceSheet, {
    source: { kind: "headlines", title: "Tech", enabled }, busy: false, onCancel: () => {}, onHide, onDelete: () => {},
  }));

  it("asks with Cancel, Hide instead and a danger Delete, in that order", () => {
    const html = sheet(true, () => {});
    expect(html).toContain("Delete Tech for good?");
    expect(html).toContain("This can&#x27;t be undone.");
    expect(html).toMatch(/>Cancel<\/button>[\s\S]*>Hide instead<\/button>[\s\S]*style="background:var\(--danger\)"[^>]*>Delete<\/button>/);
  });

  it("has no Hide instead for a hidden source", () => {
    expect(sheet(false, () => {})).not.toContain("Hide instead");
    expect(sheet(false, () => {})).toContain(">Delete</button>");
  });
});

describe("Watch: Delete on every kind's settings", () => {
  const form = (kind: WatchKind, id?: string, onDelete?: () => void) => {
    const d = DEFAULTS[kind]!;
    return renderToStaticMarkup(createElement(SourceForm, {
      source: { id, kind, title: d.title, config: d.config as Record<string, unknown>, enabled: true, everyMinutes: d.every },
      onSubmit: () => {}, onClose: () => {}, onDelete,
    }));
  };
  const deleteButton = /<button[^>]*style="color:var\(--danger\)[^"]*"[^>]*>Delete( team| calendar)?<\/button>/;

  it.each(KINDS)("%s: an existing source has Delete", (kind) => {
    expect(form(kind, "x", () => {})).toMatch(deleteButton);
  });

  it.each(KINDS)("%s: no Delete while adding one, or with nothing to call", (kind) => {
    expect(form(kind, undefined, () => {})).not.toMatch(deleteButton);
    expect(form(kind, "x")).not.toMatch(deleteButton);
  });
});

describe("Watch: deleting from the list", () => {
  it("has an × on every source row, beside the link that opens it", () => {
    const html = renderToStaticMarkup(createElement("div", null, createElement(SourceRows, {
      sources: [{ id: "a", title: "Morning Brew", enabled: false }, { id: "b", title: "NFL", enabled: false }],
      busy: false, onDelete: () => {},
    })));
    const rows = html.split('class="row watch-src"').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(/href="\/watch\/a"[\s\S]*Morning Brew[\s\S]*aria-label="Delete Morning Brew"/);
    expect(rows[1]).toContain('aria-label="Delete NFL"');
  });
});
