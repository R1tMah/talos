"use client";

import { useEffect, useMemo, useState } from "react";
import { ApplicationsImport } from "@/components/ApplicationsImport";
import { CardMenu } from "@/components/CardMenu";
import { ExportButton } from "@/components/ExportButton";
import { ExtensionOffer } from "@/components/ExtensionOffer";
import { FormSheet } from "@/components/FormSheet";
import { IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { MarkAppliedSheet } from "@/components/MarkAppliedSheet";
import { NewJobSheet } from "@/components/NewJobSheet";
import { RecruitingOverviewLink } from "@/components/recruiting/RecruitingOverviewLink";
import { OwnerListSheet } from "@/components/OwnerListSheet";
import { ownerListField } from "@/components/ownerListField";
import { JdSearch } from "@/components/resume/JdSearch";
import { PageSkeleton } from "@/components/Skeleton";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { Fab, ScreenHeader, Segmented } from "@/components/ui";
import { applicationsApi } from "@/lib/applicationsData";
import { logicalDateIn, logicalToday } from "@/lib/date";
import { useAttachmentCounts } from "@/lib/jobAttachmentsData";
import { earlierCycleGroups } from "@/lib/recruiting/cycles/earlierCycleGroups";
import { filterFromQuery } from "@/lib/recruiting/filterFromQuery";
import { filterToQuery } from "@/lib/recruiting/filterToQuery";
import { NO_FILTER } from "@/lib/recruiting/NO_FILTER";
import { OPPORTUNITY_GROUPS } from "@/lib/recruiting/OPPORTUNITY_GROUPS";
import type { OpportunityFilter } from "@/lib/recruiting/OpportunityFilter";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";
import { opportunityView } from "@/lib/recruiting/opportunityView";
import { useApplicationsLayout } from "@/lib/recruiting/useApplicationsLayout";
import { useOpportunities } from "@/lib/recruiting/useOpportunities";
import { remindersApi } from "@/lib/remindersData";
import { showToast } from "@/lib/undo";
import { useUserTimeZone } from "@/lib/useUserTimeZone";
import { EarlierCycles } from "./applications/EarlierCycles";
import { OpportunitiesEmpty } from "./applications/OpportunitiesEmpty";
import { OpportunityFilterBar } from "./applications/OpportunityFilterBar";
import { OpportunityList } from "./applications/OpportunityList";
import { OpportunityPipeline } from "./applications/OpportunityPipeline";
import { RemoveOpportunitySheet } from "./applications/RemoveOpportunitySheet";
import css from "./applications/Opportunities.module.css";

/**
 * The Applications workspace: every opportunity, saved to closed, in one list (or pipeline),
 * with one filter bar. Open ones by default; the filter lives in the URL, so a filtered view
 * can be linked to. The list is this recruiting cycle's (and every saved role); applications
 * from earlier cycles, by the day applied, sit in a fold per cycle below it.
 */
export function ApplicationsScreen() {
  const { data, failed, reload } = useOpportunities();
  // The paperclip on rows with attachments; read again whenever the list reloads.
  const attachments = useAttachmentCounts(data);
  const [layout, setLayout] = useApplicationsLayout();
  const [filter, setFilter] = useState<OpportunityFilter>(NO_FILTER);
  const [adding, setAdding] = useState(false);
  const [applying, setApplying] = useState<OpportunityRow | null>(null);
  const [restatus, setRestatus] = useState<OpportunityRow | null>(null);
  const [removing, setRemoving] = useState<OpportunityRow | null>(null);
  const [editStatuses, setEditStatuses] = useState(false);
  const [importing, setImporting] = useState(false);
  // Watch's job postings link here with ?add=1&company=…&position=… to open the form prefilled.
  const [prefill, setPrefill] = useState<{ company?: string; position?: string }>({});

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setFilter(filterFromQuery(q));
    if (q.get("add") !== "1") return;
    setPrefill({ company: q.get("company") ?? undefined, position: q.get("position") ?? undefined });
    setAdding(true);
    // Drop the prefill from the URL, so a refresh doesn't reopen the form.
    for (const k of ["add", "company", "position"]) q.delete(k);
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
  }, []);

  // Each change goes into the URL, so a filtered view can be linked to and survives a refresh.
  const changeFilter = (f: OpportunityFilter) => {
    setFilter(f);
    const q = filterToQuery(f, new URLSearchParams(window.location.search));
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
  };

  const zone = useUserTimeZone();
  const today = zone ? logicalDateIn(zone) : logicalToday();
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const earlier = useMemo(() => earlierCycleGroups(rows, (o) => o.appliedOn, today), [rows, today]);
  const current = useMemo(() => {
    const old = new Set(earlier.flatMap((g) => g.rows));
    return rows.filter((o) => !old.has(o));
  }, [rows, earlier]);
  const view = useMemo(() => opportunityView(current, filter), [current, filter]);
  const organizations = useMemo(() => [...new Set(rows.map((o) => o.organization))].sort((a, b) => a.localeCompare(b)), [rows]);
  const statuses = data?.statuses ?? [];

  if (!data) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="Applications" back="/tabs" />
        <LoadFailed message="Couldn’t load Applications." onRetry={reload} />
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  const failedToast = () => showToast({ text: "Failed", tone: "error" });
  const remove = async (o: OpportunityRow) => {
    const r = o.applicationId ? await applicationsApi.remove(o.applicationId) : await remindersApi.dismiss(o.toApplyId!);
    if (r.status !== "saved") failedToast();
    await reload();
  };
  const shownGroups = OPPORTUNITY_GROUPS.map((g) => g.key).filter((g) =>
    filter.view === "all" ? g !== "unclassified" || view.counts.unclassified > 0
      : filter.view === "open" ? g !== "closed" && (g !== "unclassified" || view.counts.unclassified > 0)
        : g === filter.view,
  );

  return (
    <main className="screen">
      <ScreenHeader title="Applications" back="/tabs" right={<><ArchiveButton tab="applications" /><ExportButton tab="applications" /></>} />
      <ArchivedBar tab="applications" />
      {failed && <LoadFailed message="Couldn’t refresh Applications; showing what was loaded." onRetry={reload} />}

      <div className={css.toolbar}>
        <span className={css.addGroup}>
          {rows.length > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
              <IconPlus size={14} /> Add opportunity
            </button>
          )}
          <ExtensionOffer />
        </span>
        {rows.length > 0 && (
          <Segmented value={layout} onChange={setLayout} options={[{ value: "list", label: "List" }, { value: "pipeline", label: "Pipeline" }]} />
        )}
        <RecruitingOverviewLink />
        <CardMenu
          title="Applications"
          items={[
            { key: "import", label: "Import CSV", onSelect: () => setImporting(true) },
            { key: "statuses", label: "Edit statuses", onSelect: () => setEditStatuses(true) },
          ]}
        />
      </div>

      {rows.length > 0 && <OpportunityFilterBar filter={filter} onChange={changeFilter} view={view} organizations={organizations} />}
      {filter.jd && <JdSearch q={filter.q} refresh={data} />}

      {view.rows.length === 0 ? (
        <OpportunitiesEmpty
          total={current.length}
          filter={filter}
          view={view}
          onAdd={() => setAdding(true)}
          onImport={() => setImporting(true)}
          onClear={() => changeFilter({ ...NO_FILTER, view: filter.view })}
          onView={(v) => changeFilter({ ...filter, view: v })}
        />
      ) : layout === "pipeline" ? (
        <OpportunityPipeline rows={view.rows} shown={shownGroups} counts={view.counts} statuses={statuses} attachments={attachments}
          onApply={setApplying} onRestatus={setRestatus} />
      ) : (
        <OpportunityList rows={view.rows} counts={view.counts} statuses={statuses} attachments={attachments}
          onGroup={(g) => changeFilter({ ...filter, view: g })} onApply={setApplying} onRestatus={setRestatus} onRemove={setRemoving} />
      )}
      <EarlierCycles groups={earlier} filter={filter} statuses={statuses} attachments={attachments}
        onApply={setApplying} onRestatus={setRestatus} onRemove={setRemoving} />

      <Fab label="Add opportunity" onClick={() => setAdding(true)} />
      {adding && <NewJobSheet prefill={prefill} onClose={() => (setAdding(false), setPrefill({}))} />}
      {editStatuses && <OwnerListSheet kind="status" list={statuses} onClose={() => setEditStatuses(false)} />}
      {importing && <ApplicationsImport onClose={() => setImporting(false)} />}
      {applying && <MarkAppliedSheet item={{ id: applying.toApplyId!, company: applying.organization }} onClose={() => setApplying(null)} />}
      {removing && <RemoveOpportunitySheet o={removing} onRemove={remove} onClose={() => setRemoving(null)} />}
      {restatus && (
        <FormSheet
          title={`${restatus.organization} · ${restatus.role}`}
          submitLabel="Save status"
          fields={[ownerListField("status", statuses, { name: "status", label: "Status", full: true })]}
          initial={{ status: restatus.statusLabel }}
          onClose={() => setRestatus(null)}
          onSubmit={async (v) => {
            const o = restatus;
            setRestatus(null);
            if (v.status === o.statusLabel) return;
            const r = await applicationsApi.update(o.applicationId!, {
              company: o.organization, position: o.role, date: o.appliedOn!, status: v.status as string, resumeName: o.resumeName,
            });
            if (r.status !== "saved") failedToast();
            await reload();
          }}
        />
      )}
    </main>
  );
}

