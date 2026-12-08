"use client";

import Link from "next/link";
import { useState } from "react";
import { fmtOpenFor } from "@/lib/date";
import { useAttachmentCounts } from "@/lib/jobAttachmentsData";
import { remindersApi, useReminders, type Reminder } from "@/lib/remindersData";
import { jobHref } from "@/lib/jobHref";
import { showToast } from "@/lib/undo";
import { MarkAppliedSheet } from "./MarkAppliedSheet";
import { NewJobSheet } from "./NewJobSheet";
import { AttachmentCount } from "./resume/JobAttachments";
import { IconCheck, IconPlus, IconX } from "./Icons";
import { LoadFailed } from "./LoadFailed";
import { Tag } from "./ui";

/**
 * "Apply to X" reminders. `banner` is the compact strip on the Tabs page (hidden
 * when there are none); `list` is the section at the top of the Applications tab,
 * with an Add button. Check = record the application; X = dismiss.
 */
export function ApplyReminders({ variant }: { variant: "banner" | "list" }) {
  const { rows, failed, reload } = useReminders();
  // The paperclip on items with attachments (the list only; the banner stays compact).
  const attachments = useAttachmentCounts(rows, variant === "list");
  const [applying, setApplying] = useState<Reminder | null>(null);
  const [adding, setAdding] = useState(false);

  const report = (r: { status: string }) => {
    if (r.status !== "saved") showToast({ text: "Failed", tone: "error" });
  };

  if (!rows && !failed) return null;
  if (variant === "banner" && rows?.length === 0) return null;

  return (
    <>
      <section className={`card reminders ${variant}`} aria-label="Applications to send">
        <div className="reminders-head">
          <span className="label">To apply</span>
          {variant === "list" && (
            <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
              <IconPlus size={14} /> Add
            </button>
          )}
        </div>
        {!rows ? (
          <LoadFailed onRetry={reload} />
        ) : rows.length === 0 ? (
          <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
            Nothing to apply to.
          </p>
        ) : (
          rows.map((r) => (
            <div key={r.id} className="reminder-row">
              {/* Opens the item's page: job description and Copy as prompt, before applying. */}
              <Link href={jobHref({ kind: "reminder", id: r.id })} className="reminder-text" style={{ color: "inherit", textDecoration: "none" }}>
                <span className="cell-main">Apply to {r.company}</span>
                <span className="reminder-meta">
                  <Tag tone="tag-outline">{fmtOpenFor(r.created)}</Tag>
                  {variant === "list" && <AttachmentCount n={attachments?.reminders[r.id]} />}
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
      {adding && <NewJobSheet onClose={() => setAdding(false)} />}
    </>
  );
}
