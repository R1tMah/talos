"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * A person's note on the Timeline, exactly as written. Past a few lines it's clamped, with
 * Show more beside it; the full text is always in the page and one tap away. Tapping the text
 * opens it for editing, as the rows did before.
 */
export function WeightNoteText({ text, label, onEdit, className = "" }: { text: string; label: string; onEdit: () => void; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);

  // Measured rather than guessed from length, since a note's line count depends on the width.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, expanded]);

  return (
    <div className={`weight-note ${className}`}>
      <button type="button" className="weight-note-text" onClick={onEdit}>
        <span className="visually-hidden">{label}: </span>
        <span ref={ref} className={expanded ? undefined : "weight-note-clamp"}>
          {text}
        </span>
      </button>
      {long && (
        <button type="button" className="weight-note-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
