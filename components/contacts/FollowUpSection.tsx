"use client";

import { useState } from "react";
import { Disclosure } from "@/components/Disclosure";
import { FormSheet } from "@/components/FormSheet";
import { IconBell } from "@/components/Icons";
import type { ContactFollowUp, LinkedOpportunity } from "@/lib/contacts/Contact";
import { contactsApi } from "@/lib/contacts/contactsApi";
import { contactWriteProblem } from "@/lib/contacts/contactWriteProblem";
import { followUpFold } from "@/lib/contactFolds/followUpFold";
import { followUpDue } from "@/lib/contacts/followUpDue";
import { fmtFullDay, logicalToday } from "@/lib/date";
import { InteractionSheet } from "./InteractionSheet";
import s from "./contacts.module.css";

/**
 * The contact's one follow-up: an ordinary reminder in the user's words, due when they pick
 * (it shows on Reminders too). Set, change, clear or mark done. Done offers, never makes, a
 * logged conversation.
 */
export function FollowUpSection({ contactId, followUp, jobs }: { contactId: string; followUp: ContactFollowUp | null; jobs: readonly LinkedOpportunity[] }) {
  const [editing, setEditing] = useState(false);
  // The words of a follow-up just marked done, while offering to log it.
  const [done, setDone] = useState<string | null>(null);
  const [logging, setLogging] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = logicalToday();

  const complete = async (f: ContactFollowUp) => {
    setError(null);
    const r = await contactsApi.completeFollowUp(f);
    if (r.status === "saved") setDone(f.body);
    else setError(r.status === "not_found" ? "That follow-up was removed meanwhile." : "Couldn’t save. Try again.");
  };
  const clear = async () => {
    setError(null);
    const w = await contactsApi.clearFollowUp(contactId);
    if (w.status !== "saved") setError(contactWriteProblem(w));
  };

  // Done clears the follow-up, which would close a fold that opened for it: the "Log it?" offer keeps it open.
  const fold = followUpFold(followUp, today);

  return (
    <>
      <Disclosure icon={<IconBell size={18} />} title="Follow-up" label="Follow-up" summary={fold.summary}
        open={fold.open || done !== null || !!error}>
        {followUp && (
          <div className={s.item}>
            <span className={s.itemText}>
              <span className={s.summary}>{followUp.body}</span>
              <span className={s.meta} title={followUp.due ? fmtFullDay(followUp.due) : undefined}>{followUpDue(followUp.due, today)}</span>
            </span>
            <span className={s.actions}>
              <button type="button" className="btn btn-sm" onClick={() => void complete(followUp)}>Done</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void clear()}>Clear</button>
            </span>
          </div>
        )}
        {done !== null && !followUp && (
          <div className={s.item} role="status">
            <span className={s.itemText}>Done. Log it as a conversation?</span>
            <span className={s.actions}>
              <button type="button" className="btn btn-sm" onClick={() => (setLogging(done), setDone(null))}>Log it</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDone(null)}>No thanks</button>
            </span>
          </div>
        )}
        {error && <p className={s.error} role="alert">{error}</p>}
        <div className={s.foldActions}>
          <button type="button" className="btn btn-sm" onClick={() => (setDone(null), setEditing(true))}>{followUp ? "Change" : "Set"}</button>
          {!followUp && <span className={s.note}>Also shows on Reminders</span>}
        </div>
      </Disclosure>

      {editing && (
        <FormSheet
          title={followUp ? "Change follow-up" : "Set follow-up"}
          intro="It also shows on Reminders, like any reminder."
          fields={[
            { name: "body", label: "What to do", full: true, trim: false },
            { name: "due", label: "Due", type: "date" },
          ]}
          initial={{ body: followUp?.body ?? "", due: followUp?.due ?? "" }}
          validate={(v) => (String(v.body ?? "").trim() ? null : "Say what to do.")}
          onClose={() => setEditing(false)}
          onSubmit={async (v) => {
            setEditing(false);
            setError(null);
            const body = String(v.body);
            const due = v.due ? String(v.due) : null;
            if (followUp) {
              if (body === followUp.body && due === followUp.due) return;
              const r = await contactsApi.changeFollowUp(followUp, body, due);
              if (r.status !== "saved") setError("Couldn’t save. Try again.");
            } else {
              const w = await contactsApi.setFollowUp(contactId, body, due, today);
              if (w.status !== "saved") setError(contactWriteProblem(w));
            }
          }}
        />
      )}
      {logging !== null && (
        <InteractionSheet contactId={contactId} jobs={jobs} summary={logging} onClose={() => setLogging(null)} onSaved={() => setLogging(null)} />
      )}
    </>
  );
}
