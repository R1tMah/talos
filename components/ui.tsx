"use client";

import Link from "next/link";
import { useContext, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GroupHostContext } from "@/lib/GroupHostContext";
import { IconBack, IconPlus } from "./Icons";
import { TalosAvatar } from "./TalosAvatar";

export function ScreenHeader({
  title, back, right, brand, stickyBack,
}: {
  /** Left out where the page's own content heads it, leaving just the back arrow. */
  title?: string;
  back?: string;
  /** Keeps the back button pinned on screen while the page scrolls (long reading pages). */
  stickyBack?: boolean;
  right?: ReactNode;
  /** The hologram lockup: Talos beside the title in the shimmering wordmark, instead of metal.
      "icon" shows Talos alone, with the title kept for screen readers only. */
  brand?: boolean | "icon";
}) {
  const group = useContext(GroupHostContext);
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
      {brand && title ? (
        <>
          {/* Balances a right-side control so the lockup stays centered. */}
          {right && !back && <span className="header-spacer" aria-hidden />}
          {brand === "icon" ? (
            <div className="talos-lockup talos-lockup-icon">
              <TalosAvatar size={44} />
              <h1 className="visually-hidden">{title}</h1>
            </div>
          ) : (
            <div className="talos-lockup" style={{ "--len": title.length, "--sides": right || back ? 1 : 0 } as CSSProperties}>
              <TalosAvatar size={44} />
              <h1 className="brand wordmark holo-text">{title}</h1>
            </div>
          )}
        </>
      ) : (
        title && <h1>{title}</h1>
      )}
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
  options, value, onChange, scrollable,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  scrollable?: boolean;
}) {
  return (
    <div className={scrollable ? "seg seg-scroll" : "seg"} role="group">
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
  value, min = 0, max = Infinity, step = 1, onChange, label,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const fmt = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" className="btn btn-sm" aria-label={`Fewer ${label}`} disabled={value - step < min - 1e-9} onClick={() => onChange(+(value - step).toFixed(2))}>
        −
      </button>
      <span className="stepper-value num" aria-live="polite">
        {fmt}
      </span>
      <button type="button" className="btn btn-sm" aria-label={`More ${label}`} disabled={value + step > max + 1e-9} onClick={() => onChange(+(value + step).toFixed(2))}>
        +
      </button>
    </span>
  );
}
