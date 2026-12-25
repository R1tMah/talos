"use client";

import type { Column } from "@/components/DataTable";
import { StatusPill } from "@/components/ui";
import type { ThreadSummary } from "@/lib/callbacksData";
import { fmtDay } from "@/lib/date";
import { eventPillText } from "@/lib/interviews/eventPillText";
import { eventTimeDisplay } from "@/lib/interviews/eventTimeDisplay";
import { firstLine } from "@/lib/interviews/firstLine";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { ThreadCount } from "./ThreadCount";

export type EventRow = InterviewEvent & { id: string };

/**
 * How Callbacks draws an event row, ahead (status) or behind (outcome). Kind, round and time sit
 * under the organization, not in a column of their own: the neutral kinds ("Recruiter screen")
 * are long enough to squeeze the organization out at 375px.
 */
export function eventColumns(ahead: boolean, threads: Record<string, ThreadSummary>, zone: string | null): Column<EventRow>[] {
  return [
    { key: "date", label: "Date", width: "46px", render: (r) => <span className="faint">{r.date ? fmtDay(r.date) : "–"}</span> },
    {
      key: "company", label: "Event", width: "1fr",
      render: (r) => {
        const t = r.startsAt ? eventTimeDisplay(r, zone) : null;
        const sub = firstLine(threads[r.id]?.latest?.body) ?? firstLine(r.debrief) ?? (ahead ? null : "No debrief");
        return (
          <>
            <div className="cell-main">{r.company}</div>
            <div className="cell-sub num" style={{ whiteSpace: "normal" }}>
              {[r.kind, r.score, r.roundLabel, t?.event, t?.yours && `${t.yours} yours`].filter(Boolean).join(" · ")}
            </div>
            {sub && (
              <div className="cell-sub">
                <ThreadCount summary={threads[r.id]} />
                {sub}
              </div>
            )}
          </>
        );
      },
    },
    {
      key: "status", label: ahead ? "Status" : "Outcome", width: "auto", align: "right",
      render: (r) => <StatusPill status={eventPillText(r, ahead)} />,
    },
  ];
}
