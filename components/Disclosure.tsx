"use client";

import type { DragEventHandler, ReactNode } from "react";
import { IconChevron } from "@/components/Icons";

/**
 * A fold that reads as a control: icon, title, a one-line summary on the closed row, and a
 * chevron that turns when open. `open` is only where it starts; once the user taps it, their
 * choice stands until `open` itself changes (a list that loads with rows can open it).
 * `label` names the fold for screen readers and tests when the title alone is ambiguous; the drag
 * handlers let a whole fold, closed or open, take dropped files.
 */
export function Disclosure({
  icon,
  title,
  summary,
  open = false,
  className,
  label,
  onDragOver,
  onDragLeave,
  onDrop,
  children,
}: {
  icon?: ReactNode;
  title: string;
  summary?: ReactNode;
  open?: boolean;
  className?: string;
  label?: string;
  onDragOver?: DragEventHandler<HTMLDetailsElement>;
  onDragLeave?: DragEventHandler<HTMLDetailsElement>;
  onDrop?: DragEventHandler<HTMLDetailsElement>;
  children: ReactNode;
}) {
  return (
    <details className={`card fold${className ? ` ${className}` : ""}`} open={open} aria-label={label}
      onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      <summary>
        {icon && <span className="fold-icon">{icon}</span>}
        <span className="fold-text">
          <span className="fold-title">{title}</span>
          {summary && <span className="fold-summary">{summary}</span>}
        </span>
        <IconChevron className="fold-chevron" />
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
