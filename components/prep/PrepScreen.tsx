"use client";

import { useCallback, useState } from "react";
import { ExportButton } from "@/components/ExportButton";
import { IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { ScreenHeader, SectionTitle } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { logicalToday } from "@/lib/date";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { loadPrepLog } from "@/lib/prep/loadPrepLog";
import type { PrepEntry } from "@/lib/prep/PrepEntry";
import { prepModulesOn } from "@/lib/prep/prepModulesOn";
import { useOpportunityChoices } from "@/lib/interviews/useOpportunityChoices";
import { PrepActivitiesSheet } from "./PrepActivitiesSheet";
import { PrepEntryList } from "./PrepEntryList";
import { PrepEntrySheet } from "./PrepEntrySheet";
import { PrepPeriodSummary } from "./PrepPeriodSummary";
import s from "./prep.module.css";

const PAGE = 50;

/**
 * Preparation (/tabs/prep): what the user did to prepare, in their own activities, newest first,
 * with a summary over a period they pick that keeps what they logged apart from what came back.
 * Works the same with AI off: nothing here calls a model. On a database without the log it says
 * so in one line.
 */
export function PrepScreen() {
  const load = useCallback(() => loadPrepLog(), []);
  const { result, stale, reload } = useDocumentLoad(load);
  const choices = useOpportunityChoices(result?.status === "ready");
  const jobs = Array.isArray(choices) ? choices : null;
  const { archived } = useArchivedTabs();
  const [sheet, setSheet] = useState<{ entry?: PrepEntry } | "activities" | null>(null);
  const [shown, setShown] = useState(PAGE);
  const today = logicalToday();

  if (!result) return <PageSkeleton />;

  const header = <ScreenHeader title="Preparation" back="/tabs" right={result.status === "ready" ? <><ArchiveButton tab="prep" /><ExportButton tab="prep" /></> : undefined} />;
  if (result.status !== "ready") {
    return (
      <main className="screen">
        {header}
        {result.status === "failed" ? (
          <LoadFailed message="Couldn’t load Preparation." onRetry={reload} />
        ) : (
          <p className="muted">Preparation isn’t available yet.</p>
        )}
      </main>
    );
  }

  const { types, entries } = result.data;
  return (
    <main className="screen">
      {header}
      <ArchivedBar tab="prep" />
      {stale && <LoadFailed message="Couldn’t refresh Preparation; showing what was loaded." onRetry={reload} />}

      <div className={s.toolbar}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setSheet({})}>
          <IconPlus size={14} /> Log
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setSheet("activities")}>Manage activities</button>
      </div>

      <PrepPeriodSummary modules={prepModulesOn(archived)} today={today} />

      <section className={s.section} aria-label="Entries">
        <SectionTitle>Entries</SectionTitle>
        {entries.length === 0 ? (
          <p className={s.note}>Nothing logged yet.</p>
        ) : (
          <>
            <PrepEntryList entries={entries.slice(0, shown)} jobs={jobs} onEdit={(entry) => setSheet({ entry })} />
            {entries.length > shown && (
              <button type="button" className="btn btn-sm" onClick={() => setShown(shown + PAGE)}>Show older</button>
            )}
          </>
        )}
      </section>

      {sheet === "activities" && <PrepActivitiesSheet types={types} onClose={() => setSheet(null)} />}
      {sheet && sheet !== "activities" && (
        <PrepEntrySheet entry={sheet.entry} types={types} jobs={jobs} onClose={() => setSheet(null)} onSaved={() => setSheet(null)} />
      )}
    </main>
  );
}
