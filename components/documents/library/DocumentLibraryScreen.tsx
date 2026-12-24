"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { IconChevron, IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader, SectionTitle } from "@/components/ui";
import { DocumentUploadForm } from "@/components/documents/DocumentUploadForm";
import { documentSummary } from "@/lib/documents/documentSummary";
import { groupLibrary } from "@/lib/documents/groupLibrary";
import type { LibraryDocument } from "@/lib/documents/LibraryDocument";
import { loadDocumentLibrary } from "@/lib/documents/loadDocumentLibrary";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { LegacyFilesSection } from "./LegacyFilesSection";
import s from "./library.module.css";

function DocumentRows({ documents }: { documents: LibraryDocument[] }) {
  return (
    <div className="card list">
      {documents.map((d) => (
        <Link key={d.id} href={`/tabs/documents/${d.id}`} className={s.docRow}>
          <span className={s.docText}>
            <span className={s.docName}>{d.name}</span>
            <span className={s.meta}>{documentSummary(d)}</span>
          </span>
          <IconChevron size={16} className={s.chev} />
        </Link>
      ))}
    </div>
  );
}

/**
 * Documents (/tabs/documents): the user's resumes, CVs, cover letters, portfolios and other
 * files, by kind, each with its working copy and how many versions it has; archived ones fold
 * away. Upload document makes a new one. Below: files already on applications (copy them in),
 * and a pointer to Resume Base for anyone who wants to build a resume instead. On a database
 * without the library it says so in one line.
 */
export function DocumentLibraryScreen() {
  const load = useCallback(() => loadDocumentLibrary(), []);
  const { result, stale, reload } = useDocumentLoad(load);
  const [uploading, setUploading] = useState(false);

  if (!result) return <PageSkeleton />;

  const header = <ScreenHeader title="Documents" back="/tabs" />;
  if (result.status !== "ready") {
    return (
      <main className="screen">
        {header}
        {result.status === "failed" ? (
          <LoadFailed message="Couldn’t load Documents." onRetry={reload} />
        ) : (
          <p className="muted">Documents aren’t available yet.</p>
        )}
      </main>
    );
  }

  const documents = result.data;
  const { groups, archived } = groupLibrary(documents);
  return (
    <main className="screen">
      {header}
      {stale && <LoadFailed message="Couldn’t refresh Documents; showing what was loaded." onRetry={reload} />}

      <div className={s.toolbar}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setUploading(true)}>
          <IconPlus size={14} /> Upload document
        </button>
      </div>

      {documents.length === 0 && <p className={s.note}>No documents yet. Upload a resume, cover letter or anything else you send.</p>}

      {groups.map((g) => (
        <section key={g.kind} className={s.group} aria-label={g.label}>
          <SectionTitle>{g.label}</SectionTitle>
          <DocumentRows documents={g.documents} />
        </section>
      ))}

      {archived.length > 0 && (
        <details className={s.fold}>
          <summary className="label">Archived ({archived.length})</summary>
          <DocumentRows documents={archived} />
        </details>
      )}

      <LegacyFilesSection documents={documents} onCopied={reload} />

      <p className={s.note}>
        Uploading is all you need. You can also build a resume from reusable sections:{" "}
        <Link href="/tabs/resume" className={s.link}>Build from sections (advanced)</Link>.
      </p>

      {uploading && (
        <Sheet title="Upload document" onClose={() => setUploading(false)}>
          <DocumentUploadForm onSaved={() => (setUploading(false), void reload())} onCancel={() => setUploading(false)} />
        </Sheet>
      )}
    </main>
  );
}
