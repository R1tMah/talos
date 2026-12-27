"use client";

import { useEffect, useState, type RefObject } from "react";
import { weekAnchor } from "@/lib/weekAnchor";

/**
 * A floating Latest pill, shown only while the History list is on screen and its newest week
 * isn't. That covers Oldest first (latest at the bottom) and scrolling deep into a long
 * history, and keeps the page quiet at the top, where the list hasn't been reached yet.
 * `view` and `order` re-find the anchor after either moves it.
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
  const [historyOn, setHistoryOn] = useState(false);
  const [latestOn, setLatestOn] = useState(true);

  useEffect(() => {
    const anchor = document.getElementById(weekAnchor(week));
    const section = history.current;
    if (!anchor || !section || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((records) => {
      for (const r of records) {
        if (r.target === anchor) setLatestOn(r.isIntersecting);
        else setHistoryOn(r.isIntersecting);
      }
    });
    io.observe(anchor);
    io.observe(section);
    return () => io.disconnect();
  }, [week, history, view, order]);

  if (!historyOn || latestOn) return null;
  return (
    <button type="button" className="weight-history-latest btn btn-sm" onClick={onShow}>
      Latest
    </button>
  );
}
