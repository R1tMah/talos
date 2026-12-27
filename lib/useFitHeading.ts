"use client";

import { useLayoutEffect, type RefObject } from "react";
import { fitTitleScale } from "@/lib/fitTitleScale";

/**
 * Shrinks a screen title whose longest word is wider than its whole row (a long word at large
 * text on a phone). The CSS keeps the title at least that word wide (`min-width: min-content`),
 * so it never breaks mid-word; this only scales it back inside the row, down to 40%. A word that
 * doesn't fit even then breaks anywhere rather than push the page sideways. `size` is the CSS
 * font-size the title has by default.
 */
export function useFitHeading(ref: RefObject<HTMLElement | null>, size: string, text: string | undefined) {
  useLayoutEffect(() => {
    const el = ref.current;
    const row = el?.parentElement;
    if (!el || !row) return;
    const fit = () => {
      el.style.fontSize = "";
      el.style.overflowWrap = "";
      const scale = fitTitleScale(row.clientWidth, el.getBoundingClientRect().width, 0);
      if (scale < 0.4) el.style.overflowWrap = "anywhere";
      else if (scale < 1) el.style.fontSize = `calc(${size} * ${scale})`;
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    ro?.observe(row);
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(fit) : null;
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-size"] });
    return () => {
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [ref, size, text]);
}
