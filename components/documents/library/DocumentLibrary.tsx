"use client";

import Link from "next/link";
import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { IconChevron, IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { SectionTitle } from "@/components/ui";
import { DocumentUploadForm } from "@/components/documents/DocumentUploadForm";
import type { DocumentLoad } from "@/lib/documents/DocumentLoad";
import { documentSummary } from "@/lib/documents/documentSummary";
import { groupLibrary } from "@/lib/documents/groupLibrary";
import type { LibraryDocument } from "@/lib/documents/LibraryDocument";
import { softBreaks } from "@/lib/softBreaks";
import { documentHref } from "@/lib/resumeTab";
import { LegacyFilesSection } from "./LegacyFilesSection";
import s from "./library.module.css";

function DocumentRows({ documents }: { documents: LibraryDocument[] }) {
  return (
    <div className="card list">
      {documents.map((d) => (
        <Link key={d.id} href={documentHref(d.id)} className={s.docRow}>
          <span className={s.docText}>
            <span className={s.docName}>{softBreaks(d.name)}</span>
            <span className={s.meta}>{softBreaks(documentSummary(d))}</span>
          </span>
          <IconChevron size={16} className={s.chev} />
        </Link>
      ))}
    </div>
  );
}

/**
 * The document library, inside the Resume page's Documents compartment: the user's resumes, CVs,
 * cover letters, portfolios and other files, by kind, each with its working copy and how many
 * versions it has; archived ones fold away. Upload document makes a new one. Below: files already
 * on applications (copy them in). The Resume page reads the library (its closed row counts the
 * documents), so the read comes in as props. On a database without the library it says so in one line.
 */
export function DocumentLibrary({ result, stale, reload }: {
  result: DocumentLoad<LibraryDocument[]>;
  stale: boolean;
  reload: () => Promise<void>;
}) {
  const [uploading, setUploading] = useState(false);

  if (result.status !== "ready") {
    return result.status === "failed"
      ? <LoadFailed message="Couldn’t load Documents." onRetry={reload} />
      : <p className="muted">Documents aren’t available yet.</p>;
  }

  const documents = result.data;
  const { groups, archived } = groupLibrary(documents);
  return (
    <>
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

      {uploading && (
        <Sheet title="Upload document" onClose={() => setUploading(false)}>
          <DocumentUploadForm onSaved={() => (setUploading(false), void reload())} onCancel={() => setUploading(false)} />
        </Sheet>
      )}
    </>
  );
}
