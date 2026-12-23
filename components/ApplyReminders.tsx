"use client";

import Link from "next/link";
import { useState } from "react";
import { fmtOpenFor } from "@/lib/date";
import { remindersApi, useReminders, type Reminder } from "@/lib/remindersData";
import { jobHref } from "@/lib/jobHref";
import { showToast } from "@/lib/undo";
import { MarkAppliedSheet } from "./MarkAppliedSheet";
import { IconCheck, IconX } from "./Icons";
import { LoadFailed } from "./LoadFailed";
import { Tag } from "./ui";

/**
 * "Apply to X" reminders: the compact strip on the Tabs page, hidden when there are none. Check =
 * record the application; X = dismiss. The Applications tab lists the same rows as Saved.
 */
export function ApplyReminders() {
  const { rows, failed, reload } = useReminders();
  const [applying, setApplying] = useState<Reminder | null>(null);

  const report = (r: { status: string }) => {
    if (r.status !== "saved") showToast({ text: "Failed", tone: "error" });
  };

  if (!rows && !failed) return null;
  if (rows?.length === 0) return null;

  return (
    <>
      <section className="card reminders banner" aria-label="Applications to send">
        <div className="reminders-head">
          <span className="label">To apply</span>
        </div>
        {!rows ? (
          <LoadFailed onRetry={reload} />
        ) : (
          rows.map((r) => (
            <div key={r.id} className="reminder-row">
              {/* Opens the item's page: job description and Copy as prompt, before applying. */}
              <Link href={jobHref({ kind: "reminder", id: r.id })} className="reminder-text" style={{ color: "inherit", textDecoration: "none" }}>
                <span className="cell-main">Apply to {r.company}</span>
                <span className="reminder-meta">
                  <Tag tone="tag-outline">{fmtOpenFor(r.created)}</Tag>
                  <span className="cell-sub">{r.position}</span>
                </span>
              </Link>
              <button type="button" className="icon-btn" aria-label={`Dismiss ${r.company}`} onClick={async () => report(await remindersApi.dismiss(r.id))}>
                <IconX size={18} />
              </button>
              <button type="button" className="icon-btn reminder-check" aria-label={`Applied to ${r.company}`} onClick={() => setApplying(r)}>
                <IconCheck size={18} />
              </button>
            </div>
          ))
        )}
      </section>

      {applying && <MarkAppliedSheet item={applying} onClose={() => setApplying(null)} />}
    </>
  );
}
