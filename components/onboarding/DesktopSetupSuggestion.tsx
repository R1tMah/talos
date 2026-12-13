"use client";

import "@/app/onboarding/onboarding.css";
import Link from "next/link";
import { useState } from "react";
import { IconChevron } from "@/components/Icons";
import type { ChecklistItem } from "@/lib/onboarding/types";
import { useDesktopSetup } from "@/lib/onboarding/useDesktopSetup";

const SUGGESTION_META: Partial<Record<ChecklistItem, { label: string; sub: string; href: string }>> = {
  connector: {
    label: "Connect Claude or Gemini",
    sub: "Log from the chat app you already use",
    href: "/onboarding/connector?from=settings",
  },
  extension: {
    label: "Connect Chrome extension",
    sub: "Save job postings from Chrome in one click",
    href: "/settings/extension",
  },
};

/**
 * Apple-style suggestion card pinned to the top of Settings on desktop/laptop viewports
 * when onboarding is done, not dismissed, and at least one desktop setup item remains.
 */
export function DesktopSetupSuggestion() {
  const { items, active, dismiss } = useDesktopSetup();
  const [busy, setBusy] = useState(false);

  if (!active) return null;

  const onDismiss = async () => {
    setBusy(true);
    try {
      await dismiss();
    } catch {
      // Best effort; keep the card visible if the write failed.
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card list ob-suggestion" aria-label="Desktop setup suggestions">
      <div className="ob-suggestion-head">
        <div>
          <h2 className="ob-suggestion-title">Finish setting up on this computer</h2>
          <p className="ob-suggestion-sub">Connect the tools that run on your laptop.</p>
        </div>
        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={onDismiss}>
          Not now
        </button>
      </div>
      {items.map((item) => {
        const meta = SUGGESTION_META[item];
        if (!meta) return null;
        return (
          <Link key={item} href={meta.href} className="row ob-suggestion-row">
            <span className="row-label">
              <span>{meta.label}</span>
              <span className="cell-sub">{meta.sub}</span>
            </span>
            <IconChevron />
          </Link>
        );
      })}
    </section>
  );
}
