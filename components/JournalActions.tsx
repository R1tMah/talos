"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CustomJournal } from "@/lib/journals";
import { useJournals } from "@/lib/journalsData";
import { DeleteJournalSheet } from "./DeleteJournalSheet";
import { JournalCategorySettings } from "./JournalCategorySettings";
import { JournalNameSheet } from "./JournalNameSheet";

type Modal =
  | { kind: "rename"; journal: CustomJournal }
  | { kind: "delete"; journal: CustomJournal };

/**
 * Under a journal's header: import entries, and a custom category's settings, rename and delete.
 * New categories come from the "+ New" chip.
 */
export function JournalActions({ journal }: { journal: CustomJournal | null }) {
  const router = useRouter();
  const { rows } = useJournals();
  const [modal, setModal] = useState<Modal | null>(null);

  return (
    <>
      <div className="journals-actions">
        <Link className="btn btn-sm btn-ghost" href="/tabs/journals/import">Import entries</Link>
        {journal && (
          <>
            <JournalCategorySettings journal={journal} categories={rows ?? []} />
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setModal({ kind: "rename", journal })}>
              Rename
            </button>
            <button type="button" className="btn btn-sm btn-ghost" style={{ color: "var(--danger)" }} onClick={() => setModal({ kind: "delete", journal })}>
              Delete
            </button>
          </>
        )}
      </div>
      {modal?.kind === "rename" && <JournalNameSheet existing={rows ?? []} journal={modal.journal} onClose={() => setModal(null)} onDone={() => setModal(null)} />}
      {modal?.kind === "delete" && (
        <DeleteJournalSheet journal={modal.journal} onClose={() => setModal(null)} onDeleted={() => { setModal(null); router.push("/tabs/journals"); }} />
      )}
    </>
  );
}
