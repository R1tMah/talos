"use client";

import { IconChevron } from "@/components/Icons";
import Link from "next/link";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { fitTitleScale } from "@/lib/fitTitleScale";
import { useFitWidth } from "@/lib/useFitWidth";
import { StripValue } from "./StripValue";

export interface StatRow {
  id?: string;
  label: string;
  value: ReactNode;
  /** A made-up value (onboarding's examples), shown muted. */
  example?: boolean;
}

export function StatCard({
  title, icon, href, value, unit, rows = [], span, accent, compact, example,
}: {
  title: string;
  /** Optional icon rendered in the card's top-right corner. */
  icon?: ReactNode;
  /** Omit for a display-only card that doesn't navigate. */
  href?: string;
  /** Omit for a card with nothing to count: no big number, only its rows. */
  value?: ReactNode;
  unit?: string;
  rows?: StatRow[];
  span?: 2;
  accent?: boolean;
  /** Shorter card for secondary screens. */
  compact?: boolean;
  /**
   * The big number is onboarding's example, not the user's: muted, tagged "Example", and said so
   * to screen readers. "some" tags a card whose rows are partly examples (a group) but whose big
   * number is real.
   */
  example?: boolean | "some";
}) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const linkTitleRef = useRef<HTMLElement>(null);
  useFitWidth(linkTitleRef, "var(--t-sm)", href ? title : null);

  useLayoutEffect(() => {
    const el = labelRef.current;
    if (!el || href) return;
    const fit = () => {
      el.style.fontSize = "";
      const scale = fitTitleScale(el.clientWidth, el.scrollWidth);
      if (scale < 1) el.style.fontSize = `calc(var(--t-2xs) * ${scale})`;
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    if (ro && el.parentElement) ro.observe(el.parentElement);
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(fit) : null;
    if (mo) mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-size"] });
    return () => {
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [title, icon, href]);

  const className = `card stat${span === 2 ? " span-2" : ""}${compact ? " compact" : ""}${href ? "" : " static"}${example === true ? " example" : ""}`;
  const tag = example && (
    <span className="stat-example-tag">
      Example<span className="visually-hidden">: made-up numbers, not your data</span>
    </span>
  );
  const body = (
    <>
      {href ? (
        <>
          <span className="stat-head" aria-hidden>
            <span className="stat-icon">{icon}</span>
            <IconChevron />
          </span>
          <strong ref={linkTitleRef} className="stat-title">{title}</strong>
          {tag}
        </>
      ) : icon ? (
        <span className="stat-head">
          <span ref={labelRef} className="label">{title}</span>
          <span className="stat-icon" aria-hidden>{icon}</span>
        </span>
      ) : (
        <span ref={labelRef} className="label">{title}</span>
      )}
      {!href && tag}
      {value !== undefined && (
        <span className={`stat-value num${accent ? " accent" : ""}`}>
          {value}
          {unit && <small>{unit}</small>}
        </span>
      )}
      {rows.length > 0 && (
        <span className="stat-rows">
          {rows.map((r) => (
            <span key={r.id ?? r.label} className={`stat-row num${r.example ? " example" : ""}`}>
              <span>{r.label}</span>
              <span>{r.value}</span>
            </span>
          ))}
        </span>
      )}
    </>
  );
  return href ? (
    <Link prefetch={false} href={href} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

export interface StripItem {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
}

/** Horizontal summary at the top of each data tab; `grid` lays four out as 2×2 boxes instead, so nothing scrolls. */
export function SummaryStrip({ items, grid }: { items: StripItem[]; grid?: boolean }) {
  return (
    <div className={grid ? "card strip strip-grid" : "card strip"}>
      {items.map((it) => (
        <div key={it.label}>
          <span className="label">{it.label}</span>
          <StripValue value={it.value} unit={it.unit} />
          {it.sub != null && <span className="strip-sub num">{it.sub}</span>}
        </div>
      ))}
    </div>
  );
}
