"use client";

import { DataTable, type Column } from "@/components/DataTable";
import { SectionTitle, StatusPill } from "@/components/ui";
import type { ThreadSummary } from "@/lib/callbacksData";
import { fmtDay } from "@/lib/date";
import { eventPillText } from "@/lib/interviews/eventPillText";
import { eventTimeDisplay } from "@/lib/interviews/eventTimeDisplay";
import { firstLine } from "@/lib/interviews/firstLine";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { splitUpcoming } from "@/lib/interviews/splitUpcoming";
import { ThreadCount } from "./ThreadCount";

type EventRow = InterviewEvent & { id: string };

/** Upcoming (soonest first) above Past (latest first), each row opening the event. */
export function EventLists({
  events, threads, zone, today, onAdd, onOpen, onDelete,
}: {
  events: InterviewEvent[];
  threads: Record<string, ThreadSummary>;
  zone: string | null;
  today: string;
  onAdd: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  if (!events.length) return <DataTable rows={[]} columns={[]} empty="No events yet." onAdd={onAdd} />;
  const { upcoming, past } = splitUpcoming(events.map((e) => ({ ...e, id: e.callbackId })), new Date(), today);

  const columns = (ahead: boolean): Column<EventRow>[] => [
    { key: "date", label: "Date", width: "46px", render: (r) => <span className="faint">{r.date ? fmtDay(r.date) : "–"}</span> },
    {
      key: "company", label: "Company", width: "1fr",
      render: (r) => {
        const t = r.startsAt ? eventTimeDisplay(r, zone) : null;
        const sub = firstLine(threads[r.id]?.latest?.body) ?? firstLine(r.debrief) ?? (ahead ? null : "No debrief");
        return (
          <>
            <div className="cell-main">{r.company}</div>
            {(t || r.roundLabel) && (
              <div className="cell-sub num">
                {[t?.event, t?.yours && `${t.yours} yours`, r.roundLabel].filter(Boolean).join(" · ")}
              </div>
            )}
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
      key: "kind", label: "Type", width: "auto",
      render: (r) => (
        <span className="muted">
          {r.kind}
          {r.score && <span className="num"> · {r.score}</span>}
        </span>
      ),
    },
    {
      key: "status", label: ahead ? "Status" : "Outcome", width: "auto", align: "right",
      render: (r) => <StatusPill status={eventPillText(r, ahead)} />,
    },
  ];

  return (
    <>
      {upcoming.length > 0 && (
        <>
          <SectionTitle>Upcoming</SectionTitle>
          <DataTable rows={upcoming} columns={columns(true)} onRowClick={(r) => onOpen(r.id)} onDelete={(r) => onDelete(r.id)} />
        </>
      )}
      <SectionTitle>Past</SectionTitle>
      <DataTable rows={past} columns={columns(false)} empty="Nothing in the past yet." onRowClick={(r) => onOpen(r.id)} onDelete={(r) => onDelete(r.id)} />
    </>
  );
}
