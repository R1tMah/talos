"use client";

import Link from "next/link";
import { useContext, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GroupHostContext } from "@/lib/GroupHostContext";
import { useFitHeading } from "@/lib/useFitHeading";
import { IconBack, IconPlus } from "./Icons";

export function ScreenHeader({
  title, back, right, stickyBack,
}: {
  /** Left out where the page's own content heads it, leaving just the back arrow. */
  title?: string;
  back?: string;
  /** Keeps the back button pinned on screen while the page scrolls (long reading pages). */
  stickyBack?: boolean;
  right?: ReactNode;
}) {
  const group = useContext(GroupHostContext);
  const heading = useRef<HTMLHeadingElement>(null);
  useFitHeading(heading, "var(--t-2xl)", title);
  if (group) {
    const { menu } = group;
    return right && menu ? createPortal(
      <div className="group-member-actions" onClick={(event) => {
        const target = event.target;
        if (target instanceof Element && menu.contains(target) && target.closest("button")) {
          menu.hidePopover();
        }
      }}>
        {right}
      </div>,
      menu,
    ) : null;
  }
  return (
    <header className={back && stickyBack ? "header header-sticky-back" : "header"}>
      {back && (
        <Link href={back} className="back" aria-label={back === "/tabs" ? "Back to Home" : "Back"}>
          <IconBack />
        </Link>
      )}
      {title && <h1 ref={heading}>{title}</h1>}
      {right}
    </header>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="section-title">
      <span className="label">{children}</span>
      {right}
    </div>
  );
}

export function Fab({ onClick, label = "Add" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className="fab" onClick={onClick} aria-label={label}>
      <IconPlus size={24} />
    </button>
  );
}

export function EmptyState({ text, onAdd }: { text: string; onAdd?: () => void }) {
  return (
    <div className="empty">
      <span>{text}</span>
      {onAdd && (
        <button type="button" className="btn btn-sm" onClick={onAdd}>
          <IconPlus size={14} /> Add
        </button>
      )}
    </div>
  );
}

export function Segmented<T extends string>({
  options, value, onChange, scrollable, wrap,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  scrollable?: boolean;
  /** An option too wide for its share (large text) wraps to its own row. */
  wrap?: boolean;
}) {
  return (
    <div className={scrollable ? "seg seg-scroll" : wrap ? "seg seg-wrap" : "seg"} role="group">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const TONES: Record<string, string> = {
  Easy: "tag-1", Medium: "tag-2", Hard: "tag-3",
  typed: "", saved: "tag-1", estimate: "tag-outline",
};

export function Tag({ children, tone }: { children: ReactNode; tone?: string }) {
  return <span className={`tag ${tone ?? TONES[String(children)] ?? ""}`}>{children}</span>;
}

const STATUS_DOTS: Record<string, string> = {
  Applied: "var(--text-3)",
  OA: "var(--tag-2)",
  "OA Stage": "var(--tag-2)",
  Interview: "var(--accent)",
  Offer: "var(--tag-1)",
  Rejected: "var(--border-strong)",
  "No response": "var(--border-strong)",
  Scheduled: "var(--tag-2)",
  Completed: "var(--text-3)",
};

/** `color`: the status whose dot it takes, when that's not its own name (a renamed starting status). */
export function StatusPill({ status, color }: { status: string; color?: string }) {
  return (
    <span className="pill" style={{ "--dot": STATUS_DOTS[color ?? status] ?? "var(--text-3)" } as React.CSSProperties}>
      {status}
    </span>
  );
}

/** − value + control. Visually compact, 44px tap targets. */
export function Stepper({
  value, min = 0, max = Infinity, step = 1, onChange, label, editable = false,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
  editable?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const fmt = Number.isInteger(value) ? String(value) : value.toFixed(1);
  const adjust = (delta: number) => {
    setDraft(null);
    const next = +(value + delta).toFixed(2);
    onChange(editable ? Math.max(min, next) : next);
  };
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" className="btn btn-sm" aria-label={`Fewer ${label}`} disabled={editable ? value <= min : value - step < min - 1e-9} onClick={() => adjust(-step)}>
        −
      </button>
      {editable ? (
        <input
          className="input num stepper-input"
          aria-label={label}
          inputMode="decimal"
          value={draft ?? String(value)}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const next = Number(text.replace(",", "."));
            if (/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text) && Number.isFinite(next) && next >= min && next <= max) {
              onChange(next);
            }
          }}
          onBlur={() => setDraft(null)}
        />
      ) : (
        <span className="stepper-value num" aria-live="polite">{fmt}</span>
      )}
      <button type="button" className="btn btn-sm" aria-label={`More ${label}`} disabled={value + step > max + 1e-9} onClick={() => adjust(step)}>
        +
      </button>
    </span>
  );
}
