"use client";

import { useCallback, useState } from "react";
import { ExportButton } from "@/components/ExportButton";
import { IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { ScreenHeader, SectionTitle } from "@/components/ui";
import { setTabArchived, useArchivedTabs } from "@/lib/archivedTabs";
import { logicalToday } from "@/lib/date";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { loadPrepLog } from "@/lib/prep/loadPrepLog";
import type { PrepEntry } from "@/lib/prep/PrepEntry";
import { prepModulesOn } from "@/lib/prep/prepModulesOn";
import { usePrepHiddenWith } from "@/lib/prep/usePrepHiddenWith";
import { useOpportunityChoices } from "@/lib/interviews/useOpportunityChoices";
import { tabShown } from "@/lib/tabShown";
import { useIsOwner } from "@/lib/useIsOwner";
import { PrepActivitiesSheet } from "./PrepActivitiesSheet";
import { PrepEntryList } from "./PrepEntryList";
import { PrepEntrySheet } from "./PrepEntrySheet";
import { PrepPeriodSummary } from "./PrepPeriodSummary";
import { PrepToolSections } from "./PrepToolSections";
import s from "./prep.module.css";

const PAGE = 50;

/**
 * Preparation (/tabs/prep), the hub for getting ready: a summary of what was done over a period
 * the user picks, counting every source, then a section for each specialist tool they have on
 * (LeetCode, the mocks), then what they did in their own activities, newest first. With only a tool on
 * (Preparation's own log off), it shows just the sections. Works the same with AI off: nothing
 * here calls a model. On a database without the log it says so in one line.
 */
export function PrepScreen() {
  const load = useCallback(() => loadPrepLog(), []);
  const { result, stale, reload } = useDocumentLoad(load);
  const choices = useOpportunityChoices(result?.status === "ready");
  const jobs = Array.isArray(choices) ? choices : null;
  const { archived } = useArchivedTabs();
  const owner = useIsOwner();
  const tools = prepModulesOn(archived, owner);
  const ownLog = tabShown("prep", archived, owner);
  // Restoring Preparation brings back the tools hidden with it; a failed read restores the log alone.
  const hiddenWith = usePrepHiddenWith(archived, owner);
  const [sheet, setSheet] = useState<{ entry?: PrepEntry } | "activities" | null>(null);
  const [shown, setShown] = useState(PAGE);
  const today = logicalToday();

  if (!result) return <PageSkeleton />;

  const header = <ScreenHeader title="Preparation" back="/tabs" right={result.status === "ready" && ownLog ? <><ArchiveButton tab="prep" also={tools} /><ExportButton tab="prep" /></> : undefined} />;
  const sections = tools.length > 0 && <PrepToolSections tools={tools} />;
  if (result.status !== "ready") {
    return (
      <main className="screen">
        {header}
        {result.status === "failed" ? (
          <LoadFailed message="Couldn’t load Preparation." onRetry={reload} />
        ) : (
          <p className="muted">Preparation isn’t available yet.</p>
        )}
        {sections}
      </main>
    );
  }

  const { types, entries } = result.data;
  return (
    <main className="screen">
      {header}
      {/* With a section on, the page is still Preparation: offer the log, not "Hidden". */}
      {tools.length ? !ownLog && (
        <div className="card archived-bar" role="status">
          <span className="muted">Your own preparation log is off.</span>
          <button type="button" className="btn btn-sm" disabled={hiddenWith === undefined} onClick={async () => {
            for (const t of ["prep" as const, ...(hiddenWith ?? [])]) if (!(await setTabArchived(t, false))) return;
          }}>Turn it on</button>
        </div>
      ) : hiddenWith !== undefined && <ArchivedBar tab="prep" also={hiddenWith ?? []} />}
      {stale && <LoadFailed message="Couldn’t refresh Preparation; showing what was loaded." onRetry={reload} />}

      {ownLog && (
        <div className={s.toolbar}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setSheet({})}>
            <IconPlus size={14} /> Log
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setSheet("activities")}>Manage activities</button>
        </div>
      )}

      <PrepPeriodSummary modules={prepModulesOn(archived, owner)} ownLog={ownLog} today={today} />

      {/* Above the entries, which can run long, so the tools are always in reach. */}
      {sections}

      {ownLog && (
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
      )}

      {sheet === "activities" && <PrepActivitiesSheet types={types} onClose={() => setSheet(null)} />}
      {sheet && sheet !== "activities" && (
        <PrepEntrySheet entry={sheet.entry} types={types} jobs={jobs} onClose={() => setSheet(null)} onSaved={() => setSheet(null)} />
      )}
    </main>
  );
}
