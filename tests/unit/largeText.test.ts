// @vitest-environment happy-dom
// Large-text follow-ups to sharedA11y.test.ts: at 375px with 200% text nothing scrolls sideways
// (Nutrition's week, Finances' switch, Lifts' and Finances' summary numbers, Weight's summary and
// Go to, Resume's bank headers) and no tab label or contact/document title breaks mid-word.
import { readFileSync } from "node:fs";
import { act, createElement, useRef } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Segmented } from "@/components/ui";
import { softBreaks } from "@/lib/softBreaks";
import { useFitHeading } from "@/lib/useFitHeading";
import { useFitWidth } from "@/lib/useFitWidth";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("app/globals.css", "utf8");
const src = (p: string) => readFileSync(p, "utf8");

function rule(selector: string, sheet = css): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = sheet.match(new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`));
  expect(m, `no rule for ${selector}`).not.toBeNull();
  return m![1];
}

describe("tab bar labels", () => {
  it("stay on one line and stop growing at the cell's width", () => {
    expect(rule(".tabbar a")).toMatch(/container-type:\s*inline-size/);
    const label = rule(".tab-label");
    expect(label).toMatch(/white-space:\s*nowrap/);
    expect(label).toMatch(/font-size:\s*min\(var\(--t-xs\),\s*\d+cqi\)/);
    expect(label).not.toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("the bar's height has a ceiling, so large text doesn't make it cover more of the screen", () => {
    expect(css).toMatch(/--tabbar-h:\s*clamp\(60px,\s*3\.6rem,\s*\d+px\);/);
  });
});

describe("Nutrition's week picker", () => {
  it("lets the days shrink, with each day's number capped by its width", () => {
    expect(rule(".days")).toMatch(/repeat\(7,\s*minmax\(0,\s*1fr\)\)/);
    expect(rule(".day")).toMatch(/container-type:\s*inline-size/);
    expect(rule(".day b")).toMatch(/font-size:\s*min\(var\(--t-md\),\s*\d+cqi\)/);
  });
});

describe("Finances' switch", () => {
  it("wraps an option that doesn't fit instead of overflowing", () => {
    expect(rule(".seg-wrap")).toMatch(/flex-wrap:\s*wrap/);
    expect(rule(".seg-wrap button")).toMatch(/min-width:\s*max-content/);
    const html = renderToStaticMarkup(createElement(Segmented, { options: [{ value: "a", label: "A" }], value: "a", onChange: () => {}, wrap: true }));
    expect(html).toContain('class="seg seg-wrap"');
    expect(src("app/finances/page.tsx")).toMatch(/<Segmented[\s\S]*?\n\s+wrap\n/);
  });

  it("leaves the plain switch as it was", () => {
    const html = renderToStaticMarkup(createElement(Segmented, { options: [{ value: "a", label: "A" }], value: "a", onChange: () => {} }));
    expect(html).toContain('class="seg"');
  });
});

describe("summary numbers", () => {
  it("shrink to fit instead of breaking mid-number on a phone", () => {
    expect(src("components/StatCard.tsx")).toContain("<StripValue value={it.value} unit={it.unit} />");
    expect(css).toMatch(/\.strip:not\(\.strip-grid\) \.strip-value \{[^}]*overflow-wrap:\s*normal/);
  });
});

describe("Weight at large text", () => {
  it("wraps Go to's button below the date, and the summary titles once two don't fit", () => {
    expect(rule(".weight-history-go", css.slice(css.indexOf("/* Large text: rows that sat")))).toMatch(/flex-wrap:\s*wrap/);
    expect(rule(".weight-screen .strip")).toMatch(/container-type:\s*inline-size/);
    expect(css).toMatch(/@container \(max-width: \d+rem\) \{\s*\.weight-screen \.strip > div > \.label \{\s*white-space: normal;/);
  });
});

describe("Resume bank headers", () => {
  it("wrap the Add button below the heading", () => {
    expect(rule(".groupHead", src("components/resume/bank.module.css"))).toMatch(/flex-wrap:\s*wrap/);
  });
});

describe("contact and document titles", () => {
  for (const [page, sheet] of [
    ["components/contacts/ContactPage.tsx", "components/contacts/contacts.module.css"],
    ["components/documents/library/DocumentPage.tsx", "components/documents/library/library.module.css"],
  ]) {
    it(`${page}: whole words only, and a too-wide word shrinks`, () => {
      const title = rule(".title", src(sheet));
      expect(title).toMatch(/min-width:\s*min-content/);
      expect(title).not.toMatch(/overflow-wrap:\s*anywhere|word-break:\s*break-all/);
      expect(rule(".titleRow", src(sheet))).toMatch(/flex-wrap:\s*wrap/);
      expect(src(page)).toMatch(/useFitHeading\(heading, "var\(--t-xl\)"/);
      expect(src(page)).toMatch(/<h1 ref=\{heading\} className=\{s\.title\}>/);
    });
  }
});

describe("softBreaks", () => {
  it("lets a file name wrap after its underscores", () => {
    expect(renderToStaticMarkup(createElement("span", null, softBreaks("jane_doe_resume")))).toBe("<span>jane_<wbr/>doe_<wbr/>resume</span>");
  });

  it("leaves a name without underscores alone", () => {
    expect(softBreaks("Resume 2026")).toBe("Resume 2026");
  });
});

// Text `natural` px wide in a box `box` px wide, shrinking with the font-size scale set inline.
function withWidths(box: number, natural: number, run: () => void) {
  const proto = HTMLElement.prototype;
  const cw = Object.getOwnPropertyDescriptor(proto, "clientWidth");
  const sw = Object.getOwnPropertyDescriptor(proto, "scrollWidth");
  const scaleOf = (el: HTMLElement) => Number(el.style.fontSize.match(/\* ([\d.]+)\)/)?.[1] ?? 1);
  Object.defineProperty(proto, "clientWidth", { configurable: true, get() { return this.tagName === "STRONG" ? box : 0; } });
  Object.defineProperty(proto, "scrollWidth", {
    configurable: true,
    get() {
      if (this.tagName !== "STRONG") return 0;
      return this.style.overflowWrap === "anywhere" ? box : Math.max(box, Math.ceil(natural * scaleOf(this)));
    },
  });
  try {
    run();
  } finally {
    for (const [k, d] of [["clientWidth", cw], ["scrollWidth", sw]] as const) {
      if (d) Object.defineProperty(proto, k, d);
      else delete (proto as unknown as Record<string, unknown>)[k];
    }
  }
}

describe("useFitWidth", () => {
  function mount(box: number, natural: number) {
    const host = document.createElement("div");
    document.body.append(host);
    function Probe() {
      const ref = useRef<HTMLElement>(null);
      useFitWidth(ref, "var(--t-sm)", "Recommendations");
      return createElement("div", null, createElement("strong", { ref }, "Recommendations"));
    }
    withWidths(box, natural, () => act(() => createRoot(host).render(createElement(Probe))));
    return host.querySelector("strong")!;
  }

  it("leaves text that fits alone", () => {
    const el = mount(132, 120);
    expect(el.style.fontSize).toBe("");
    expect(el.style.overflowWrap).toBe("");
  });

  it("shrinks a word wider than its box until it fits", () => {
    const el = mount(115, 205);
    expect(el.style.fontSize).toMatch(/^calc\(var\(--t-sm\) \* 0\.5\d\)$/);
    expect(Math.ceil(205 * Number(el.style.fontSize.match(/\* ([\d.]+)/)![1]))).toBeLessThanOrEqual(115);
  });

  it("breaks the word at full size when even half size won't fit", () => {
    const el = mount(100, 400);
    expect(el.style.fontSize).toBe("");
    expect(el.style.overflowWrap).toBe("anywhere");
  });
});

describe("useFitHeading's last resort", () => {
  it("breaks a word that wouldn't fit even at 40%", () => {
    const host = document.createElement("div");
    document.body.append(host);
    function Probe() {
      const ref = useRef<HTMLHeadingElement>(null);
      useFitHeading(ref, "var(--t-xl)", "x");
      return createElement("div", null, createElement("h1", { ref }, "x"));
    }
    const proto = HTMLElement.prototype;
    const cw = Object.getOwnPropertyDescriptor(proto, "clientWidth");
    const rect = proto.getBoundingClientRect;
    Object.defineProperty(proto, "clientWidth", { configurable: true, get() { return this.tagName === "DIV" ? 343 : 0; } });
    proto.getBoundingClientRect = function () { return { width: this.tagName === "H1" ? 1000 : 0 } as DOMRect; };
    try {
      act(() => createRoot(host).render(createElement(Probe)));
    } finally {
      if (cw) Object.defineProperty(proto, "clientWidth", cw);
      else delete (proto as { clientWidth?: number }).clientWidth;
      proto.getBoundingClientRect = rect;
    }
    const h = host.querySelector("h1")!;
    expect(h.style.fontSize).toBe("");
    expect(h.style.overflowWrap).toBe("anywhere");
  });
});

describe("switch options", () => {
  it("grow when their words wrap, rather than spill out of a fixed height", () => {
    const seg = rule(".seg button");
    expect(seg).toMatch(/min-height:\s*34px/);
    expect(seg).not.toMatch(/(^|[^-])height:/);
  });
});
