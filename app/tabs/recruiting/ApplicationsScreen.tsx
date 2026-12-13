"use client";

import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DataTable } from "@/components/DataTable";
import { ApplicationsImport } from "@/components/ApplicationsImport";
import { ApplyReminders } from "@/components/ApplyReminders";
import { ExportButton } from "@/components/ExportButton";
import { JdSearch } from "@/components/resume/JdSearch";
import { AttachmentCount } from "@/components/resume/JobAttachments";
import { useRouter } from "next/navigation";
import { FormSheet } from "@/components/FormSheet";
import { NewJobSheet } from "@/components/NewJobSheet";
import { OwnerListSheet } from "@/components/OwnerListSheet";
import { ownerListField } from "@/components/ownerListField";
import { PageSkeleton } from "@/components/Skeleton";
import { SummaryStrip } from "@/components/StatCard";
import { Fab, ScreenHeader, StatusPill } from "@/components/ui";
import { applicationsApi, useApplicationsData, type AppEntry, type WriteResult } from "@/lib/applicationsData";
import { shownStatuses } from "@/lib/applicationStatuses";
import { fmtDay } from "@/lib/date";
import { jobHref } from "@/lib/jobHref";
import { useAttachmentCounts } from "@/lib/jobAttachmentsData";
import { countBy } from "@/lib/stats";
import { statusColor } from "@/lib/statusColor";
import { useOwnerList } from "@/lib/useOwnerList";

/** The Applications tab of Recruiting. `switcher` is the Applications | Callbacks control. */
export function ApplicationsScreen({ switcher }: { switcher?: ReactNode }) {
  const { data, failed, reload } = useApplicationsData();
  // The paperclip on rows with attachments; read again whenever the list reloads.
  const attachments = useAttachmentCounts(data);
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  // The status pill's quick change, so a status update needn't open the job.
  const [restatus, setRestatus] = useState<AppEntry | null>(null);
  // Watch's job postings link here with ?add=1&company=…&position=… to open the form prefilled.
  const [prefill, setPrefill] = useState<{ company?: string; position?: string }>({});
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("add") !== "1") return;
    setPrefill({ company: q.get("company") ?? undefined, position: q.get("position") ?? undefined });
    setAdding(true);
    // Drop the prefill from the URL (so a refresh doesn't reopen the form); keep ?tab.
    for (const k of ["add", "company", "position"]) q.delete(k);
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
  }, []);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const { list: statusList } = useOwnerList("status");
  const [editStatuses, setEditStatuses] = useState(false);
  const [importing, setImporting] = useState(false);

  const rows = useMemo(() => data ?? [], [data]);
  const counts = countBy(rows, (a) => a.status);
  // The owner's statuses in their order, then any other status in use.
  const statuses = shownStatuses(statusList, Object.keys(counts));
  // Every word must appear somewhere in company, position, status or resume.
  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return rows;
    return rows.filter((a) => {
      const hay = [a.company, a.position, a.status, a.resume ?? ""].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [rows, query]);

  /** Runs a write, reloads, and turns anything but success into a plain message. */
  const run = async (write: Promise<WriteResult>) => {
    setNotice(null);
    const r = await write;
    if (r.status !== "saved") setNotice("Failed");
    await reload();
  };

  if (!data) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="Recruiting" back="/tabs" />
        {switcher}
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

  return (
    <main className="screen">
      <ScreenHeader title="Recruiting" back="/tabs" right={<><ArchiveButton tab="applications" /><ExportButton tab="applications" /></>} />
      {switcher}
      <ArchivedBar tab="applications" />
      <ApplyReminders variant="list" />
      <JdSearch refresh={data} />
      <SummaryStrip
        items={[
          { label: "Total", value: rows.length },
          ...statuses.map((s) => ({ label: s, value: counts[s] ?? 0 })),
        ]}
      />
      <p style={{ margin: 0, display: "flex", justifyContent: "flex-end", gap: "var(--s-2)" }}>
        <button type="button" className="btn btn-sm" onClick={() => setImporting(true)}>Import CSV</button>
        <button type="button" className="btn btn-sm" onClick={() => setEditStatuses(true)}>Edit statuses</button>
      </p>
      {editStatuses && <OwnerListSheet kind="status" list={statusList} onClose={() => setEditStatuses(false)} />}
      {importing && <ApplicationsImport onClose={() => setImporting(false)} />}

      {notice && (
        <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice}
        </p>
      )}

      {rows.length > 0 && (
        <input
          className="input"
          type="search"
          placeholder="Search company, role, status or resume"
          aria-label="Search applications"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}

      <DataTable
        rows={visible}
        empty={query.trim() ? `No applications match “${query.trim()}”.` : "No applications."}
        onAdd={query.trim() ? undefined : () => setAdding(true)}
        // The job's page: its details (all editable), job description and Tailor resume.
        onRowClick={(r) => router.push(jobHref({ kind: "application", id: r.id }))}
        onDelete={(r) => run(applicationsApi.remove(r.id))}
        columns={[
          { key: "date", label: "Date", width: "46px", render: (r) => <span className="faint">{fmtDay(r.date)}</span> },
          {
            key: "company", label: "Company", width: "1fr",
            render: (r) => (
              <>
                <div style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
                  <div className="cell-main">{r.company}</div>
                  <AttachmentCount n={attachments?.applications[r.id]} />
                </div>
                <div className="cell-sub">{r.position}</div>
              </>
            ),
          },
          {
            key: "status", label: "Status", width: "auto", align: "right",
            render: (r) => (
              <button
                type="button"
                className="pill-btn"
                aria-label={`Change status of ${r.company} ${r.position}, now ${r.status}`}
                onClick={(e) => (e.stopPropagation(), setRestatus(r))}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <StatusPill status={r.status} color={statusColor(statusList, r.status)} />
              </button>
            ),
          },
        ]}
      />
      <Fab onClick={() => setAdding(true)} />
      {adding && <NewJobSheet prefill={prefill} onClose={() => (setAdding(false), setPrefill({}))} />}
      {restatus && (
        <FormSheet
          title={`${restatus.company} · ${restatus.position}`}
          submitLabel="Save status"
          fields={[ownerListField("status", statusList, { name: "status", label: "Status", full: true })]}
          initial={{ status: restatus.status }}
          onClose={() => setRestatus(null)}
          onSubmit={(v) => {
            if (v.status !== restatus.status) run(applicationsApi.update(restatus.id, { ...restatus, status: v.status as string }));
            setRestatus(null);
          }}
        />
      )}
    </main>
  );
}
