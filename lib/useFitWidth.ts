"use client";

import { useLayoutEffect, type RefObject } from "react";
import { fitTitleScale } from "@/lib/fitTitleScale";

/**
 * Shrinks text that is wider than its own box: a number that can't wrap in a summary cell, or a
 * word longer than a narrow card at large text. Steps the font down (no further than `minScale`
 * of `size`, the element's CSS font-size by default) until it fits. If even that doesn't fit, it
 * goes back to full size and lets the text break anywhere: a broken word beats a page that
 * scrolls sideways. `key` re-runs the fit when the text changes.
 */
export function useFitWidth(ref: RefObject<HTMLElement | null>, size: string, key: unknown, minScale = 0.5) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      el.style.overflowWrap = "";
      el.style.whiteSpace = "";
      let scale = 1;
      // A step at a time, because a part sized apart from the parent (a unit in rem) doesn't shrink with it.
      for (let i = 0; i < 4 && scale > minScale && el.scrollWidth > el.clientWidth; i++) {
        scale = Math.max(minScale, scale * fitTitleScale(el.clientWidth, el.scrollWidth, 0));
        el.style.fontSize = `calc(${size} * ${scale})`;
      }
      if (el.scrollWidth > el.clientWidth) {
        el.style.fontSize = "";
        el.style.overflowWrap = "anywhere";
        el.style.whiteSpace = "normal";
      }
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    if (el.parentElement) ro?.observe(el.parentElement);
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(fit) : null;
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-size"] });
    return () => {
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [ref, size, key, minScale]);
}
