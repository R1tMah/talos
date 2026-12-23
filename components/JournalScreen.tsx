"use client";

import type { ReactNode } from "react";
import { JournalActions } from "@/components/JournalActions";
import { JournalEntries } from "@/components/JournalEntries";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { customJournalExport } from "@/lib/customJournalExport";
import { content as contentExport } from "@/lib/exports/content";
import { journal as journalExport } from "@/lib/exports/journal";
import { useJournals } from "@/lib/journalsData";
import { useIsOwner } from "@/lib/useIsOwner";

/** One journal as its own screen: Personal, the owner's Work and Content, or a custom journal by id. */
export function JournalScreen({ journal }: { journal: "all" | "uncategorized" | "personal" | "journal" | "content" | { id: string } }) {
  const owner = useIsOwner();
  const { rows, failed } = useJournals();
  const custom = typeof journal === "object" ? (rows?.find((j) => j.id === journal.id) ?? null) : null;
  const gone = (text: string): ReactNode => (
    <main className="screen">
      <ScreenHeader title="Journal" back="/tabs" />
      <EmptyState text={text} />
    </main>
  );

  if (typeof journal === "object") {
    if (!rows) return failed ? gone("Couldn’t load this journal.") : <PageSkeleton />;
    if (!custom) return gone("This journal doesn’t exist any more.");
    return <JournalEntries owner={owner === true} journals={rows} journalsFailed={failed} key={custom.id} kind="custom" journalId={custom.id} exportDef={customJournalExport(custom)} title={custom.name} actions={<JournalActions journal={custom} />} />;
  }
  if (journal === "all" || journal === "uncategorized") {
    return <JournalEntries key={journal} owner={owner === true} journals={rows} journalsFailed={failed} kind="uncategorized" allEntries={journal === "all"} title={journal === "all" ? "Journals" : "Uncategorized"} actions={<JournalActions journal={null} />} />;
  }
  if (journal !== "personal") {
    if (owner === null) return <PageSkeleton />;
    if (!owner) return gone("This journal isn’t part of the beta yet.");
  }
  return (
    <JournalEntries
      owner={owner === true}
      journals={rows} journalsFailed={failed}
      key={journal}
      kind={journal}
      exportDef={journal === "journal" ? journalExport : journal === "content" ? contentExport : undefined}
      title={journal === "personal" ? "Personal" : journal === "journal" ? "Work" : "Content"}
      actions={<JournalActions journal={null} />}
    />
  );
}
