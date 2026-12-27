"use client";

import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { DocumentUploadForm } from "@/components/documents/DocumentUploadForm";
import { Sheet } from "@/components/FormSheet";
import { IconChevron, IconPlus } from "@/components/Icons";
import { ScheduleEventSheet } from "@/components/interviews/ScheduleEventSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { NewJobSheet } from "@/components/NewJobSheet";
import { PageSkeleton } from "@/components/Skeleton";
import { SectionTitle } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { fmtDay } from "@/lib/date";
import { eventKindChoices } from "@/lib/interviews/eventKindChoices";
import { jobHref } from "@/lib/jobHref";
import { prepModulesOn } from "@/lib/prep/prepModulesOn";
import { earlierCycleGroups } from "@/lib/recruiting/cycles/earlierCycleGroups";
import { savedNotApplied } from "@/lib/recruiting/overview/savedNotApplied";
import { upcomingItems } from "@/lib/recruiting/overview/upcomingItems";
import { useRecruitingOverview } from "@/lib/recruiting/overview/useRecruitingOverview";
import { useIsOwner } from "@/lib/useIsOwner";
import { OverviewEntryPoints } from "./OverviewEntryPoints";
import { OverviewStart } from "./OverviewStart";
import { OverviewUpcoming } from "./OverviewUpcoming";
import { RecruitingPeriodSummary } from "./RecruitingPeriodSummary";
import s from "./overview.module.css";

const SAVED_SHOWN = 5;

/**
 * A recruiting group's first screen: the actions that start everything (each the same sheet its
 * own screen opens, manual, no model), what's coming up, saved roles not applied to yet, a way
 * into each of the group's trackers, and what was logged apart from what came back. `entries` are
 * the trackers the user has on (overviewEntryPoints); a part whose tracker is off isn't shown.
 */
export function RecruitingOverview({ entries, titleOf, onOpen, header }: {
  entries: readonly string[];
  /** The screen's own header when it isn't inside a group (the group's strip heads it there). */
  header?: ReactNode;
  titleOf: (card: string) => string;
  /** Switches the group to a tracker, with query parameters for its screen (Applications' filter). */
  onOpen: (card: string, query?: string) => void;
}) {
  const { data, failed, reload, today, zone } = useRecruitingOverview(entries);
  const { archived } = useArchivedTabs();
  const owner = useIsOwner();
  const [sheet, setSheet] = useState<"add" | "upload" | "log" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const has = (card: string) => entries.includes(card);

  const [callbacksOn, applicationsOn, contactsOn] = [has("callbacks"), has("applications"), has("contacts")];
  const upcoming = useMemo(() => data && upcomingItems({
    events: callbacksOn ? data.events : null,
    opportunities: applicationsOn ? data.opportunities : null,
    reminders: data.reminders,
    contacts: contactsOn ? data.contacts : null,
    now: new Date(),
    today,
  }), [data, today, callbacksOn, applicationsOn, contactsOn]);
  const saved = useMemo(() => (data && applicationsOn ? savedNotApplied(data.opportunities) : []), [data, applicationsOn]);
  // The earlier recruiting cycles the summary offers: those with an event or an application in them.
  const cycles = useMemo(() => data && earlierCycleGroups([
    ...(callbacksOn ? data.events ?? [] : []).map((e) => e.date),
    ...(applicationsOn ? data.opportunities : []).map((o) => o.appliedOn),
  ], (d) => d, today).map((g) => g.cycle), [data, today, callbacksOn, applicationsOn]);

  if (!data) {
    return failed
      ? <main className="screen">{header}<LoadFailed message="Couldn’t load the overview." onRetry={reload} /></main>
      : <PageSkeleton />;
  }

  const canAdd = applicationsOn;
  const canUpload = has("resume") && data.documents != null;
  const canLog = callbacksOn;
  // LeetCode and the mocks are counted with Preparation, their hub, when it's among the ways in.
  const modules = has("prep") ? prepModulesOn(archived, owner) : [];

  return (
    <main className={`screen ${s.page}`}>
      {header}
      {failed && <LoadFailed message="Couldn’t refresh the overview; showing what was loaded." onRetry={reload} />}
      {(canAdd || canUpload || canLog) && (
        <div className={s.actions}>
          {canAdd && <button type="button" className="btn btn-primary" onClick={() => setSheet("add")}><IconPlus size={14} /> Add opportunity</button>}
          {canUpload && <button type="button" className="btn" onClick={() => setSheet("upload")}>Upload document</button>}
          {canLog && <button type="button" className="btn" onClick={() => setSheet("log")}>Log an event</button>}
        </div>
      )}
      {notice && <p role="status" className={s.note}>{notice}</p>}

      <OverviewStart
        noOpportunities={canAdd && data.opportunities.length === 0}
        noDocuments={canUpload && data.documents === 0}
        noEvents={canLog && data.events != null && data.events.length === 0}
        onAdd={() => setSheet("add")}
        onUpload={() => setSheet("upload")}
        onLog={() => setSheet("log")}
      />

      <div className={s.columns}>
        <div className={s.column}>
          <OverviewUpcoming items={upcoming ?? []} zone={zone} today={today} />
          {saved.length > 0 && (
            <section className={s.section} aria-label="Saved, not applied">
              <SectionTitle>Saved, not applied</SectionTitle>
              <div className={`card ${s.list}`}>
                {saved.slice(0, SAVED_SHOWN).map((o) => (
                  <Link key={o.id} href={jobHref({ kind: "reminder", id: o.toApplyId! })} className={s.row}>
                    <span className={s.text}>
                      <span className={s.top}>
                        <span className={s.title}>{o.organization}</span>
                        <span className={s.when}>Saved {fmtDay(o.capturedOn)}</span>
                      </span>
                      {o.role && <span className={s.sub}>{o.role}</span>}
                    </span>
                    <IconChevron size={16} className={s.chev} />
                  </Link>
                ))}
              </div>
              {saved.length > SAVED_SHOWN && (
                <button type="button" className={`btn ${s.more}`} onClick={() => onOpen("applications", "view=saved")}>
                  Show all {saved.length} saved
                </button>
              )}
            </section>
          )}
        </div>
        <div className={s.column}>
          <OverviewEntryPoints cards={entries} titleOf={titleOf} onOpen={(card) => onOpen(card)} />
          <RecruitingPeriodSummary modules={modules} today={today} applications={applicationsOn} prep={has("prep")} cycles={cycles ?? []} />
        </div>
      </div>

      {sheet === "add" && <NewJobSheet onClose={() => setSheet(null)} />}
      {sheet === "upload" && (
        <Sheet title="Upload document" onClose={() => setSheet(null)}>
          <DocumentUploadForm onSaved={() => (setSheet(null), void reload())} onCancel={() => setSheet(null)} />
        </Sheet>
      )}
      {sheet === "log" && (
        <ScheduleEventSheet
          kinds={eventKindChoices((data.events ?? []).map((e) => e.kind))}
          userZone={zone}
          today={today}
          canSchedule={data.events != null}
          onClose={() => setSheet(null)}
          onNotice={setNotice}
        />
      )}
    </main>
  );
}
