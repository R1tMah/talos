"use client";

import Link from "next/link";
import { useCallback, type SyntheticEvent } from "react";
import { DocumentLibrary } from "@/components/documents/library/DocumentLibrary";
import { IconChevron } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { ScreenHeader, SectionTitle } from "@/components/ui";
import { loadDocumentLibrary } from "@/lib/documents/loadDocumentLibrary";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { RESUME_SECTIONS } from "@/lib/resumeTab";
import { resumeSummaryLines } from "@/lib/resumeSummaryLines";
import { useResumeSummary } from "@/lib/useResumeSummary";
import s from "./resumePage.module.css";

function Line({ text }: { text: string | null }) {
  return <span className={`fold-summary ${s.meta}`}>{text ?? " "}</span>;
}

/**
 * The Resume page (/tabs/resume), one card on Home: Documents, which folds out here, then the four
 * tools for building a resume from sections, each a row with one line about it that opens its own
 * page (the builder and the bank go full-screen and wide, too much to fold in place). Short at
 * first glance on a phone; nothing loads twice. `documentsOpen` starts Documents open, for the old
 * Documents address and a document's back button; opening or closing it keeps the address in step,
 * so coming back to the page finds it as it was left. Not components/Disclosure.tsx, whose body
 * sits inside its card: the library's own lists would be cards in a card. Its title and summary
 * styles are shared, so the two read alike.
 */
export function ResumePage({ documentsOpen }: { documentsOpen: boolean }) {
  const load = useCallback(() => loadDocumentLibrary(), []);
  const library = useDocumentLoad(load);
  const summary = useResumeSummary();
  const lines = resumeSummaryLines(summary, library.result);

  const onToggle = (e: SyntheticEvent<HTMLDetailsElement>) => {
    const url = new URL(window.location.href);
    if (e.currentTarget.open) url.searchParams.set("open", "documents");
    else url.searchParams.delete("open");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  };

  return (
    <main className="screen">
      <ScreenHeader title="Resume" back="/tabs" right={<ArchiveButton tab="resume" />} />
      <ArchivedBar tab="resume" />

      <details className={s.compartment} open={documentsOpen} onToggle={onToggle}>
        <summary className={`card ${s.row}`}>
          <span className={s.text}>
            <span className="fold-title">Documents</span>
            <Line text={lines.documents} />
          </span>
          <IconChevron size={16} className={s.chev} />
        </summary>
        <div className={s.body}>
          {library.result ? <DocumentLibrary result={library.result} stale={library.stale} reload={library.reload} /> : <PageSkeleton />}
        </div>
      </details>

      <section className={s.body} aria-label="Build from sections">
        <SectionTitle>Build from sections</SectionTitle>
        <p className={s.note}>Optional: build a resume from reusable sections instead of uploading one.</p>
        <div className="card list">
          {RESUME_SECTIONS.map((sec) => (
            <Link key={sec.tab} href={sec.href} className={s.row}>
              <span className={s.text}>
                <span className="fold-title">{sec.title}</span>
                <Line text={lines[sec.tab]} />
              </span>
              <IconChevron size={16} className={s.chev} />
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
