"use client";

import { useState } from "react";
import { FormSheet } from "@/components/FormSheet";
import { EmptyState, Tag } from "@/components/ui";
import { betaCandidatesApi, type BetaEntry } from "@/lib/betaCandidatesData";
import { betaDayLabel } from "@/lib/betaDayLabel";
import type { BetaDay } from "@/lib/betaGroupByDay";
import type { BetaEvent, BetaEventKind } from "@/lib/betaTimeline";
import styles from "./BetaCandidates.module.css";

const KIND_LABELS: Record<BetaEventKind, string> = {
  feedback: "Feedback",
  update: "Update",
  status: "Status",
  in_app: "In app",
  added: "Added",
  invited: "Invited",
  joined: "Joined",
};

/** One person's timeline, newest first by day. Tapping one of the owner's entries edits or deletes it. */
export function BetaTimeline({ days, today, onError }: { days: BetaDay<BetaEvent>[]; today: string; onError: (text: string) => void }) {
  const [editing, setEditing] = useState<BetaEntry | null>(null);

  const done = (res: { status: string; detail?: string }, what: string) => {
    setEditing(null);
    if (res.status !== "saved") onError(res.status === "failed" || !res.detail ? `Couldn't ${what}.` : res.detail);
  };

  if (!days.length) return <div className="card"><EmptyState text="Nothing yet." /></div>;
  return (
    <>
      {days.map((day) => (
        <section key={day.date} style={{ display: "contents" }}>
          <span className={`label ${styles.dayHead}`}>{betaDayLabel(day.date, today, day.approx)}</span>
          <div className="card list">
            {day.items.map((ev) => {
              const head = (
                <span className={styles.itemHead}>
                  <Tag tone={ev.kind === "feedback" ? "tag-accent" : ev.kind === "in_app" ? "tag-outline" : ""}>{KIND_LABELS[ev.kind]}</Tag>
                  {ev.approx && !day.approx && <span>date approximate</span>}
                  {ev.path && <span className="cell-sub">{ev.path}</span>}
                </span>
              );
              const body = ev.kind === "feedback" || ev.kind === "update" || ev.kind === "in_app"
                ? <span className={styles.body}>{ev.body}</span>
                : <span className={styles.event}>{ev.body}</span>;
              return ev.entry ? (
                <button key={ev.key} type="button" className={styles.item} onClick={() => setEditing(ev.entry!)} aria-label={`Edit ${KIND_LABELS[ev.kind].toLowerCase()}: ${ev.body.slice(0, 60)}`}>
                  {head}
                  {body}
                </button>
              ) : (
                <div key={ev.key} className={styles.item}>
                  {head}
                  {body}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {editing && (
        <FormSheet
          title={KIND_LABELS[editing.kind]}
          intro={editing.dateApprox ? "From an old undated note, so the day is approximate. Change it to set the real day." : undefined}
          confirm
          fields={[
            { name: "body", label: "Note", type: "textarea" },
            { name: "date", label: "Day", type: "date", full: true },
          ]}
          initial={{ body: editing.body, date: editing.notedOn }}
          validate={(v) => {
            const b = String(v.body ?? "");
            if (!b || b.length > 4000) return "Write something (up to 4,000 characters).";
            if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.date ?? ""))) return "Pick a day.";
            return null;
          }}
          onClose={() => setEditing(null)}
          onDelete={async () => done(await betaCandidatesApi.removeEntry(editing.id), "delete it")}
          onSubmit={async (v) => done(await betaCandidatesApi.updateEntry(editing.id, String(v.body), String(v.date)), "save it")}
        />
      )}
    </>
  );
}
