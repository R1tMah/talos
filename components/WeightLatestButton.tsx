"use client";

import { useEffect, useState, type RefObject } from "react";
import { weekAnchor } from "@/lib/weekAnchor";

/**
 * A floating Latest pill, shown only once the reader is inside the History list (its top has
 * scrolled off) and the newest week is off screen. That covers Oldest first, with the latest
 * at the bottom, and scrolling deep into a long history, and keeps the page quiet above the
 * list, where on a phone the newest week is simply further down. `view` and `order` re-find
 * the anchor after either moves it.
 */
export function WeightLatestButton({
  week, history, view, order, onShow,
}: {
  week: string;
  history: RefObject<HTMLElement | null>;
  view: string;
  order: string;
  onShow: () => void;
}) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const anchor = document.getElementById(weekAnchor(week));
    const section = history.current;
    if (!anchor || !section) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const a = anchor.getBoundingClientRect();
      const onScreen = a.bottom > 0 && a.top < window.innerHeight;
      setShown(section.getBoundingClientRect().top < 0 && !onScreen);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [week, history, view, order]);

  if (!shown) return null;
  return (
    <button type="button" className="weight-history-latest btn btn-sm" onClick={onShow}>
      Latest
    </button>
  );
}
