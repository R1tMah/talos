"use client";

import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DataTable } from "@/components/DataTable";
import { ExportButton } from "@/components/ExportButton";
import { PageSkeleton } from "@/components/Skeleton";
import { SummaryStrip } from "@/components/StatCard";
import { LoadFailed } from "@/components/LoadFailed";
import { EventLists } from "@/components/interviews/EventLists";
import { EventPeriodSummary } from "@/components/interviews/EventPeriodSummary";
import { ScheduleEventSheet } from "@/components/interviews/ScheduleEventSheet";
import { AddDebriefLink } from "@/components/interviews/AddDebriefLink";
import { ThreadCount } from "@/components/interviews/ThreadCount";
import { Fab, ScreenHeader, StatusPill } from "@/components/ui";
import { fmtDay } from "@/lib/date";
import { callbacksApi, useCallbacks } from "@/lib/callbacksData";
import { callbackCountItems } from "@/lib/interviews/callbackCountItems";
import { eventKindChoices } from "@/lib/interviews/eventKindChoices";
import { firstLine } from "@/lib/interviews/firstLine";
import { needsDebrief } from "@/lib/interviews/needsDebrief";
import { newDebriefHref } from "@/lib/interviews/newDebriefHref";
import { useInterviewEvents } from "@/lib/interviews/useInterviewEvents";


/**
 * Callbacks: every recruiter screen, assessment, interview and follow-up, upcoming above past.
 * On a database without the events migration it's the list it always was (and the add sheet
 * only logs what happened).
 */
export function CallbacksScreen() {
  const router = useRouter();
  const { data, failed, reload } = useCallbacks();
  const ev = useInterviewEvents();
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);

  if (!data || ev.state.status === "loading") {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="Callbacks" back="/tabs" />
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>
            Retry
          </button>
        </p>
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  const { rows, counts, threads } = data;
  const events = ev.state.status === "ready" ? ev.state.events : null;
  const kinds = eventKindChoices((events ?? rows).map((r) => r.kind));
  const remove = async (id: string) => {
    const res = await callbacksApi.remove(id);
    setNotice(res.status === "saved" ? null : { text: "Failed", ok: false });
    reload();
    ev.reload();
  };

  return (
    <main className="screen">
      <ScreenHeader title="Callbacks" back="/tabs" right={<><ArchiveButton tab="callbacks" /><ExportButton tab="callbacks" /></>} />
      <ArchivedBar tab="callbacks" />
      {events ? <EventPeriodSummary today={ev.today} /> : <SummaryStrip items={callbackCountItems(counts)} />}
      {ev.state.status === "failed" && <LoadFailed message="Couldn’t load event times and status." onRetry={ev.reload} />}

      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice.text}
        </p>
      )}

      {events ? (
        <EventLists
          events={events}
          threads={threads}
          zone={ev.zone}
          today={ev.today}
          onAdd={() => setAdding(true)}
          onOpen={(id) => router.push(`/tabs/callbacks/${id}`)}
          onDelete={remove}
        />
      ) : (
        <DataTable
          rows={rows}
          empty="No events yet."
          onAdd={() => setAdding(true)}
          onRowClick={(r) => router.push(`/tabs/callbacks/${r.id}`)}
          onDelete={(r) => remove(r.id)}
          columns={[
            { key: "date", label: "Date", width: "46px", render: (r) => <span className="faint">{r.date ? fmtDay(r.date) : "–"}</span> },
            {
              key: "company", label: "Company", width: "1fr",
              render: (r) => (
                <>
                  <div className="cell-main">{r.company}</div>
                  <div className="cell-sub">
                    <ThreadCount summary={threads[r.id]} />
                    {firstLine(threads[r.id]?.latest?.body) ?? firstLine(r.debrief) ??
                      (needsDebrief(r, r.date != null && r.date > ev.today) ? <AddDebriefLink callbackId={r.id} /> : "No debrief")}
                  </div>
                </>
              ),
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
              key: "outcome", label: "Outcome", width: "auto", align: "right",
              render: (r) => (r.outcome ? <StatusPill status={r.outcome} /> : <span className="faint">–</span>),
            },
          ]}
        />
      )}
      {/* Beside +, the quicker way for what just happened: the notes page first, the callback made on Done. */}
      <Link className="fab fab-debrief" href={newDebriefHref()}>
        Add debrief
      </Link>
      <Fab onClick={() => setAdding(true)} />
      {adding && (
        <ScheduleEventSheet
          kinds={kinds}
          userZone={ev.zone}
          today={ev.today}
          canSchedule={!!events}
          onClose={() => setAdding(false)}
          onNotice={(text) => setNotice(text ? { text, ok: true } : null)}
        />
      )}
    </main>
  );
}
