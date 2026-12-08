"use client";

import { logicalToday } from "@/lib/date";
import { remindersApi, type ReminderResult } from "@/lib/remindersData";
import { showToast } from "@/lib/undo";
import { FormSheet } from "./FormSheet";

/**
 * Mark applied: a to-apply item becomes an application (apply_application_reminder), taking
 * its job description, link, resume files, attachments and Tailor resume drafts with it.
 */
export function MarkAppliedSheet({ item, onClose, onDone }: {
  item: { id: string; company: string };
  onClose: () => void;
  onDone?: (r: ReminderResult) => void;
}) {
  return (
    <FormSheet
      title={`Applied to ${item.company}`}
      submitLabel="Mark applied"
      fields={[
        { name: "date", label: "Date applied", type: "date" },
        { name: "resume", label: "Resume", placeholder: "Optional", full: true },
      ]}
      validate={(v) => (!v.date ? "Date is required." : null)}
      initial={{ date: logicalToday(), resume: "" }}
      onClose={onClose}
      onSubmit={async (v) => {
        onClose();
        const r = await remindersApi.apply(item.id, v.date as string, (v.resume as string) || null);
        if (r.status !== "saved") showToast({ text: "Failed", tone: "error" });
        onDone?.(r);
      }}
    />
  );
}
