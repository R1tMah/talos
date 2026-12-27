// @vitest-environment happy-dom
// App-wide fixes 10E found in shared code (docs/weight/10e-audit.md O3, F2, T4): screen titles
// never break mid-word, swipe rows keep their focus ring inside the clipping frame, and summary
// sub-lines are at least 12px. Each held for Weight alone before; now every screen gets them.
import { readFileSync } from "node:fs";
import { act, createElement, useRef } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { useFitHeading } from "@/lib/useFitHeading";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("app/globals.css", "utf8");

function rule(selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`));
  expect(m, `no rule for ${selector}`).not.toBeNull();
  return m![1];
}

function rem(token: string): number {
  const m = css.match(new RegExp(`--${token}:\\s*([\\d.]+)rem;`));
  expect(m).not.toBeNull();
  return Number(m![1]);
}

describe("screen titles wrap only between words", () => {
  for (const [row, title] of [[".header", ".header h1"], [".group-strip-head", ".group-strip-title"]]) {
    it(`${title}: at least its longest word wide, and its row wraps the actions below`, () => {
      expect(rule(row)).toMatch(/flex-wrap:\s*wrap/);
      const h = rule(title);
      expect(h).toMatch(/min-width:\s*min-content/);
      expect(h).not.toMatch(/overflow-wrap:\s*anywhere|word-break:\s*break-all/);
    });
  }

  it("leaves no Weight-only copy of the header rule", () => {
    expect(css).not.toMatch(/\.weight-screen\s*>\s*\.header/);
  });
});

describe("swipe rows keep their focus ring", () => {
  it("draws it inside the clipping frame", () => {
    expect(rule(".swipe")).toMatch(/overflow:\s*hidden/);
    expect(rule(".swipe :focus-visible")).toMatch(/outline-offset:\s*-\d/);
    expect(css).not.toMatch(/\.weight-screen \.swipe/);
  });
});

describe("summary sub-lines", () => {
  it("are at least 12px at the default text size", () => {
    const size = rule(".strip-sub").match(/font-size:\s*var\(--([\w-]+)\)/)?.[1];
    expect(size).toBeDefined();
    expect(rem(size!) * 16).toBeGreaterThanOrEqual(12);
  });
});

describe("useFitHeading", () => {
  function mount(rowWidth: number, titleWidth: number) {
    const host = document.createElement("div");
    document.body.append(host);
    function Probe() {
      const ref = useRef<HTMLHeadingElement>(null);
      useFitHeading(ref, "var(--t-2xl)", "Notifications");
      return createElement("header", null, createElement("h1", { ref }, "Notifications"));
    }
    const proto = HTMLElement.prototype;
    const cw = Object.getOwnPropertyDescriptor(proto, "clientWidth");
    const rect = proto.getBoundingClientRect;
    Object.defineProperty(proto, "clientWidth", { configurable: true, get() { return this.tagName === "HEADER" ? rowWidth : 0; } });
    proto.getBoundingClientRect = function () { return { width: this.tagName === "H1" ? titleWidth : 0 } as DOMRect; };
    try {
      act(() => createRoot(host).render(createElement(Probe)));
    } finally {
      if (cw) Object.defineProperty(proto, "clientWidth", cw);
      else delete (proto as { clientWidth?: number }).clientWidth;
      proto.getBoundingClientRect = rect;
    }
    return host.querySelector("h1")!;
  }

  it("leaves a title that fits alone", () => {
    expect(mount(343, 200).style.fontSize).toBe("");
  });

  it("shrinks a word wider than the row so it fits whole", () => {
    expect(mount(343, 400).style.fontSize).toBe("calc(var(--t-2xl) * 0.85)");
  });
});
