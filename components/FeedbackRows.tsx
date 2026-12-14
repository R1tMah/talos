"use client";

import Link from "next/link";
import { useState } from "react";
import { useFeedbackUnread } from "@/lib/feedback/useFeedbackUnread";
import { supportPhone } from "@/lib/supportPhone";
import { FeedbackSheet } from "./FeedbackSheet";
import { IconChevron } from "./Icons";

/** Settings' Help section: Send feedback, the owner's number if set, and (owner only) the feedback inbox. */
export function FeedbackRows({ heading = "Help" }: { heading?: string | null } = {}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const phone = supportPhone();
  const unread = useFeedbackUnread();

  return (
    <>
      {heading && <span className="label group-title">{heading}</span>}
      <div className="card list">
        <button type="button" className="row" onClick={() => (setSent(false), setOpen(true))}>
          <span className="row-label">Send feedback</span>
          {sent && <span className="row-value" role="status" style={{ color: "var(--accent)" }}>Sent. Thanks</span>}
          <IconChevron />
        </button>
        {phone && (
          <a className="row" href={phone.sms}>
            <span className="row-label">Something broken? Text me</span>
            <span className="row-value num">{phone.display}</span>
            <IconChevron />
          </a>
        )}
        {unread !== null && (
          <Link href="/settings/feedback" className="row">
            <span className="row-label">Feedback</span>
            {unread === "Failed" ? (
              <span className="row-value" style={{ color: "var(--danger)" }}>Failed</span>
            ) : unread > 0 ? (
              <span className="row-value num" aria-label={`${unread} unread`} style={{ color: "var(--accent)", fontWeight: 600 }}>{unread} new</span>
            ) : null}
            <IconChevron />
          </Link>
        )}
      </div>
      {open && <FeedbackSheet onClose={() => setOpen(false)} onSent={() => (setOpen(false), setSent(true))} />}
    </>
  );
}
