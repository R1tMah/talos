"use client";

import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DataTable } from "@/components/DataTable";
import { ApplyReminders } from "@/components/ApplyReminders";
import { ExportButton } from "@/components/ExportButton";
import { IconChevron } from "@/components/Icons";
import { JdSearch } from "@/components/resume/JdSearch";
import { AttachmentCount } from "@/components/resume/JobAttachments";
import Link from "next/link";
import { FormSheet, type Field } from "@/components/FormSheet";
import { OwnerListSheet } from "@/components/OwnerListSheet";
import { ownerListField } from "@/components/ownerListField";
import { PageSkeleton } from "@/components/Skeleton";
import { SummaryStrip } from "@/components/StatCard";
import { Fab, ScreenHeader, StatusPill } from "@/components/ui";
import {
  applicationsApi, useApplicationsData, type AppEntry, type AppInput, type WriteResult,
} from "@/lib/applicationsData";
import { appliedStatus, DEFAULT_STATUSES, shownStatuses } from "@/lib/applicationStatuses";
import { fmtDay, logicalToday } from "@/lib/date";
import { useAttachmentCounts } from "@/lib/jobAttachmentsData";
import { applicationsExport, jdExportOption } from "@/lib/screenExports";
import { countBy } from "@/lib/stats";
import { useOwnerList } from "@/lib/useOwnerList";

function validate(v: Record<string, unknown>) {
  if (!String(v.company ?? "").trim()) return "Company is required.";
  if (!String(v.position ?? "").trim()) return "Position is required.";
  if (!v.date) return "Date is required.";
  return null;
}

const toInput = (v: Record<string, unknown>): AppInput => ({
  company: v.company as string,
  position: v.position as string,
  date: v.date as string,
  status: v.status as string,
  resume: (v.resume as string) || null,
});


/** The Applications tab of Recruiting. `switcher` is the Applications | Callbacks control. */
export function ApplicationsScreen({ switcher }: { switcher?: ReactNode }) {
  const { data, failed, reload } = useApplicationsData();
  // The paperclip on rows with attachments; read again whenever the list reloads.
  const attachments = useAttachmentCounts(data);
  const [sheet, setSheet] = useState<AppEntry | "new" | null>(null);
  // Watch's job postings link here with ?add=1&company=…&position=… to open the form prefilled.
  const [prefill, setPrefill] = useState<{ company?: string; position?: string }>({});
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("add") !== "1") return;
    setPrefill({ company: q.get("company") ?? undefined, position: q.get("position") ?? undefined });
    setSheet("new");
    // Drop the prefill from the URL (so a refresh doesn't reopen the form); keep ?tab.
    for (const k of ["add", "company", "position"]) q.delete(k);
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
  }, []);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const { list: statusList } = useOwnerList("status");
  const [editStatuses, setEditStatuses] = useState(false);

  const rows = useMemo(() => data ?? [], [data]);
  const counts = countBy(rows, (a) => a.status);
  // The owner's statuses in their order, then any other status in use.
  const statuses = shownStatuses(statusList, Object.keys(counts));
  // A renamed starting status keeps its color.
  const colorOf = (status: string) => {
    const key = statusList.find((c) => c.name === status)?.key;
    return key && key in DEFAULT_STATUSES ? DEFAULT_STATUSES[key as keyof typeof DEFAULT_STATUSES] : status;
  };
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

  const fields: Field[] = [
    { name: "company", label: "Company" },
    { name: "position", label: "Position" },
    ownerListField("status", statusList, { name: "status", label: "Status" }),
    { name: "date", label: "Date", type: "date" },
    { name: "resume", label: "Resume", placeholder: "Optional" },
  ];

  return (
    <main className="screen">
      <ScreenHeader title="Recruiting" back="/tabs" right={<><ArchiveButton tab="applications" /><ExportButton tab="applications" source={applicationsExport(rows)} option={jdExportOption(rows)} /></>} />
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
      <p style={{ margin: 0, display: "flex", justifyContent: "flex-end" }}>
        <button type="button" className="btn btn-sm" onClick={() => setEditStatuses(true)}>Edit statuses</button>
      </p>
      {editStatuses && <OwnerListSheet kind="status" list={statusList} onClose={() => setEditStatuses(false)} />}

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
        onAdd={query.trim() ? undefined : () => setSheet("new")}
        onRowClick={(r) => setSheet(r)}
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
          { key: "status", label: "Status", width: "auto", align: "right", render: (r) => <StatusPill status={r.status} color={colorOf(r.status)} /> },
          // Opens the application's page (job description, resume, Copy as prompt); the row itself still edits.
          {
            key: "open", label: "", width: "32px", align: "right",
            render: (r) => (
              <Link href={`/tabs/applications/${r.id}`} className="icon-btn" aria-label={`Open ${r.company} ${r.position}`} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                <IconChevron />
              </Link>
            ),
          },
        ]}
      />
      <Fab onClick={() => setSheet("new")} />
      {sheet && (
        <FormSheet
          title={sheet === "new" ? "Add application" : "Edit application"}
          fields={fields}
          confirm={sheet !== "new"}
          validate={validate}
          initial={sheet === "new" ? { date: logicalToday(), status: appliedStatus(statusList), resume: "", ...prefill } : { ...sheet, resume: sheet.resume ?? "" }}
          onClose={() => (setSheet(null), setPrefill({}))}
          onDelete={sheet !== "new" ? () => (run(applicationsApi.remove(sheet.id)), setSheet(null)) : undefined}
          onSubmit={(v) => {
            run(sheet === "new" ? applicationsApi.save(toInput(v)) : applicationsApi.update(sheet.id, toInput(v)));
            setSheet(null);
            setPrefill({});
          }}
        />
      )}
    </main>
  );
}
