"use client";

import Link from "next/link";
import { IconChevron } from "@/components/Icons";

/** A clickable Settings row linking to a sub-page or opening an action. */
export function SettingsRow({
  label,
  value,
  badge,
  onClick,
  href,
}: {
  label: string;
  value?: string;
  badge?: string;
  onClick?: () => void;
  href?: string;
}) {
  const inner = (
    <>
      <span className="row-label">{label}</span>
      {badge && (
        <span className="row-value num" style={{ color: "var(--accent)", fontWeight: 600 }}>
          {badge}
        </span>
      )}
      {!badge && value && <span className="row-value num">{value}</span>}
      <IconChevron />
    </>
  );
  return href ? (
    <Link href={href} className="row">
      {inner}
    </Link>
  ) : (
    <button type="button" className="row" onClick={onClick}>
      {inner}
    </button>
  );
}
