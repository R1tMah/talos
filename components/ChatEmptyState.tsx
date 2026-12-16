"use client";

import styles from "./ChatEmptyState.module.css";
import type { EmptyStatePill } from "@/lib/chat/emptyState";

/**
 * Compact, tab-aware empty Chat state. Renders guidance for new users, active-tab examples,
 * and saved-meal / status shortcuts for returning users without auto-sending on tap.
 */
export function ChatEmptyState({
  heading,
  subtext,
  pills,
  onPick,
}: {
  heading?: string;
  subtext?: string;
  pills: readonly EmptyStatePill[];
  onPick: (text: string) => void;
}) {
  return (
    <div className="talos-hello talos-empty">
      {heading && <h2 className="empty-head">{heading}</h2>}
      {subtext && <p className="empty-sub">{subtext}</p>}
      {pills.length > 0 && (
        <div className="empty-pills" role="group" aria-label="Example messages">
          <p className={styles.caption}>Example messages · Select one to edit before sending</p>
          {pills.map((p) => (
            <button key={`${p.label}:${p.text}`} type="button" className={`empty-pill ${styles.example}`} onClick={() => onPick(p.text)}>
              <span className="empty-pill-text">{p.text}</span>
              <span className={styles.label}>{p.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
