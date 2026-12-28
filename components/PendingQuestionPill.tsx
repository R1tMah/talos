"use client";

import { useEffect, useState } from "react";

/**
 * "Question waiting": shown above the composer while an open question is scrolled out of view,
 * so it stays reachable without scrolling back. Tapping it brings the card into view and puts
 * focus on its first control.
 */
export function PendingQuestionPill({ id, title }: { id: string; title: string }) {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = document.querySelector(`[data-msg-id="${CSS.escape(id)}"]`);
        if (!el) return setHidden(true);
        const r = el.getBoundingClientRect();
        // Out of view includes behind Chat's top strip, or behind the composer (which sits above the tab bar).
        const top = document.querySelector(".chat-top")?.getBoundingClientRect().bottom ?? 0;
        const bottom = document.querySelector(".composer")?.getBoundingClientRect().top ?? window.innerHeight;
        setHidden(r.bottom > top && r.top < bottom);
      });
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [id]);
  if (hidden) return null;
  const show = () => {
    const el = document.querySelector<HTMLElement>(`[data-msg-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    (el.querySelector<HTMLElement>("button:not(:disabled), [href]") ?? el).focus({ preventScroll: true });
  };
  return (
    <button type="button" className="question-pill" onClick={show}>
      <span className="question-pill-label">Question waiting</span>
      <span className="question-pill-title">{title}</span>
    </button>
  );
}
