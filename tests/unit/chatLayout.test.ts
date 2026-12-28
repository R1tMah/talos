// @vitest-environment happy-dom
// 11D: Chat's layout. The transcript scrolls under a solid top strip (never under a bare floating
// EOD button), the message box's whole height (the Question waiting pill included) is reserved
// below the latest message, and Chat stays on its latest message as the space around it changes.
import { readFileSync } from "node:fs";
import { act, createElement, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStickToBottom } from "@/lib/chat/useStickToBottom";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("app/globals.css", "utf8");
const composerCss = readFileSync("app/chat/ChatComposer.module.css", "utf8");
const page = readFileSync("app/chat/page.tsx", "utf8");

function rule(selector: string, sheet = css): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = sheet.match(new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`));
  expect(m, `no rule for ${selector}`).not.toBeNull();
  return m![1];
}

describe("Chat's top strip", () => {
  it("is a solid bar behind the status bar, as tall as a tap target when it holds EOD", () => {
    const strip = rule(".chat-top");
    expect(strip).toMatch(/position:\s*fixed/);
    expect(strip).toMatch(/background:\s*var\(--bar-bg\)/);
    expect(strip).toMatch(/height:\s*var\(--safe-t\)/);
    expect(rule(".chat-top.has-eod")).toMatch(/height:\s*calc\(var\(--safe-t\)\s*\+\s*var\(--tap\)\)/);
  });

  it("holds the EOD button, which no longer floats on its own over the transcript", () => {
    expect(rule(".eod-fab")).not.toMatch(/position:\s*fixed/);
    expect(page).toMatch(/<div className=\{`chat-top\$\{eodShown \? " has-eod" : ""\}`\}>\s*\{eodShown && \(\s*<button[\s\S]*?eod-fab/);
  });

  it("the transcript starts below the strip", () => {
    expect(rule(".chat.chat-under-fab")).toMatch(/padding-top:\s*calc\(var\(--safe-t\)\s*\+\s*var\(--tap\)\s*\+\s*var\(--s-2\)\)/);
  });

  it("focus scrolls to between the strip and the message box", () => {
    expect(rule("html:has(.chat)")).toMatch(/scroll-padding-bottom:\s*calc\([^;]*var\(--composer-h/);
    expect(rule("html:has(.chat-under-fab)")).toMatch(/scroll-padding-top:\s*calc\(var\(--safe-t\)\s*\+\s*var\(--tap\)/);
    expect(rule("html.kb-open:has(.chat)")).toMatch(/scroll-padding-bottom:\s*calc\(var\(--kb\)/);
  });
});

describe("the message box", () => {
  it("counts the Question waiting pill in its own height, so it can't cover the latest receipt", () => {
    expect(rule(".question-pill")).not.toMatch(/position:\s*absolute/);
  });

  it("tracker chips grow with the text size instead of cutting their label off", () => {
    const chip = rule(".tab-chip");
    expect(chip).toMatch(/min-height:\s*30px/);
    expect(chip).not.toMatch(/(?:^|\s|;)height:\s*30px/);
  });

  it("the tracker hint gives its line back while typing, staying the chips' label", () => {
    expect(rule(":global(html.kb-open) .trackerHint", composerCss)).toMatch(/clip-path:\s*inset\(50%\)/);
    expect(page).toContain('aria-labelledby="chat-tracker-hint"');
  });

  it("tracker chips and EOD stay the owner's", () => {
    expect(page).toContain("const composerChips = owner === true ? chips : [];");
    expect(page).toContain("eodButtonShown({ owner, eodTime, interviewing: !!eod, aiOff })");
  });
});

describe("useStickToBottom", () => {
  let height = 2000;
  let scrollY = 0;
  let observed: (() => void) | null = null;
  const scrollTo = vi.fn(({ top }: { top: number }) => {
    scrollY = Math.min(top, height - window.innerHeight);
    window.dispatchEvent(new Event("scroll"));
  });

  beforeEach(() => {
    height = 2000;
    scrollY = 0;
    scrollTo.mockClear();
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, get: () => height });
    Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    globalThis.ResizeObserver = class {
      constructor(cb: () => void) {
        observed = cb;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    } as unknown as typeof ResizeObserver;
  });
  afterEach(() => {
    observed = null;
  });

  function mount() {
    function Probe() {
      const ref = useRef<HTMLDivElement>(null);
      useStickToBottom([ref]);
      return createElement("div", { ref });
    }
    const root = createRoot(document.createElement("div"));
    act(() => root.render(createElement(Probe)));
    return root;
  }

  const at = (y: number) => {
    scrollY = y;
    window.dispatchEvent(new Event("scroll"));
  };

  it("keeps the latest message in view when the space below it grows", () => {
    const root = mount();
    at(1200); // at the bottom
    height = 2120; // the message box grew, or the keyboard opened
    observed!();
    expect(scrollTo).toHaveBeenCalledWith({ top: 2120 });
    expect(scrollY).toBe(1320);
    act(() => root.unmount());
  });

  it("leaves you where you are when you've scrolled up to read", () => {
    const root = mount();
    at(400);
    height = 2120;
    observed!();
    window.dispatchEvent(new Event("resize"));
    expect(scrollTo).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});
