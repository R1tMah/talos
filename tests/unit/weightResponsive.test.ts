// 10E: Weight's wider desktop column, large-text wrapping and touch targets are opt-in through
// Weight's own class, so Lifts, the other trackers and the rest of a group render as before.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chartTextScale } from "@/lib/chartTextScale";
import { dateLabelIndexes, placePhaseLabels } from "@/components/WeightChart";

const data = {
  entries: [{ id: "e1", date: "2026-12-22", lb: 185, note: null }],
  weeks: [{ week: "2026-12-21", avg: 185, days: 1, partial: true }],
  phases: [], breaks: [], phaseTexts: [], notes: [], phaseRows: [],
};
vi.mock("@/lib/weightData", async (orig) => ({
  ...(await orig<typeof import("@/lib/weightData")>()),
  useWeightData: () => ({ data, failed: false, reload: async () => {} }),
}));
vi.mock("@/lib/archivedTabs", () => ({
  useArchivedTabs: () => ({ archived: new Set<string>(), chessKey: null, failed: false, reload: () => {} }),
  setTabArchived: async () => true,
}));

const css = readFileSync("app/globals.css", "utf8");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? tsxFiles(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("Weight's own width and layout class", () => {
  it("is on Weight's screen", async () => {
    const { WeightScreen } = await import("@/components/WeightScreen");
    const html = renderToStaticMarkup(createElement(WeightScreen));
    expect(html).toMatch(/<main class="screen weight-screen"/);
  });

  it("is used by no other screen", () => {
    const users = [...tsxFiles("components"), ...tsxFiles("app")].filter((f) => /\bweight-screen\b/.test(readFileSync(f, "utf8")));
    expect(users).toEqual(["components/WeightScreen.tsx"]);
  });

  it("widens only Weight on desktop, and a group's strip only above Weight", () => {
    const wide = css.match(/@media \(min-width: 1024px\) \{([\s\S]*?)\n\}/g)?.find((b) => b.includes("760px"));
    expect(wide).toBeDefined();
    const selectors = [...wide!.matchAll(/^\s*([^{}@\n][^{}]*?)\s*\{/gm)].flatMap((m) => m[1].split(",").map((s) => s.trim()));
    expect(selectors.length).toBeGreaterThan(0);
    for (const s of selectors) expect(s).toMatch(/weight-screen|weight-history/);
    expect(selectors).toContain(".group-strip:has(+ .screen.weight-screen)");
    // The shared column stays 560px for everything else.
    expect(css).toMatch(/\.screen \{\s*max-width: 560px;/);
  });
});

describe("Weight chart labels follow the text size", () => {
  it("scales from the 16px default and never shrinks", () => {
    expect(chartTextScale(16)).toBe(1);
    expect(chartTextScale(20)).toBe(1.25);
    expect(chartTextScale(32)).toBe(2);
    expect(chartTextScale(12)).toBe(1);
    expect(chartTextScale(Number.NaN)).toBe(1);
  });

  it("keeps phase names inside their bands at double size", () => {
    const bands = [
      { id: "a", name: "Cut", x0: 4, x1: 45 },
      { id: "b", name: "Maintain", x0: 45, x1: 300 },
    ];
    expect(placePhaseLabels(bands, 306).map((l) => l.id)).toEqual(["a", "b"]);
    const big = placePhaseLabels(bands, 306, 2);
    // "CUT" at 14px a character no longer fits 41px; "MAINTAIN" still fits its band.
    expect(big.map((l) => l.id)).toEqual(["b"]);
    for (const l of big) {
      const band = bands.find((b) => b.id === l.id)!;
      expect(l.x + l.name.length * 14).toBeLessThanOrEqual(band.x1);
    }
  });

  it("spaces dates for their larger width, so none touch", () => {
    const xs = Array.from({ length: 36 }, (_, i) => 8 + i * 8.4);
    const idx = dateLabelIndexes(xs, 302, 2);
    expect(idx.length).toBeLessThan(dateLabelIndexes(xs, 302).length);
    const span = (i: number) => (i === 0 ? [xs[i], xs[i] + 80] : i === xs.length - 1 ? [xs[i] - 80, xs[i]] : [xs[i] - 40, xs[i] + 40]);
    for (let j = 1; j < idx.length; j++) expect(span(idx[j])[0]).toBeGreaterThanOrEqual(span(idx[j - 1])[1]);
  });
});
