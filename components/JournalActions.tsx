"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { customJournalCard } from "@/lib/customJournalCard";
import type { CustomJournal } from "@/lib/journals";
import { journalsGroup } from "@/lib/journalsGroup";
import { useDashboardOrder } from "@/lib/useDashboardOrder";
import { useGroupActions } from "@/lib/useGroupActions";
import { useJournals } from "@/lib/journalsData";
import { useTrackerGroupList } from "@/lib/useTrackerGroupList";
import { DeleteJournalSheet } from "./DeleteJournalSheet";
import { JournalCategorySettings } from "./JournalCategorySettings";
import { JournalNameSheet } from "./JournalNameSheet";

type Modal =
  | { kind: "new" }
  | { kind: "rename"; journal: CustomJournal }
  | { kind: "delete"; journal: CustomJournal };

/**
 * Under a journal's header: make a new journal, and rename or delete this one when it's a
 * custom journal. A new journal joins the Journals group when there is one, and opens there;
 * otherwise it's a card of its own.
 */
export function JournalActions({ journal }: { journal: CustomJournal | null }) {
  const router = useRouter();
  const { rows } = useJournals();
  const { groups, reload } = useTrackerGroupList();
  const { order, replace } = useDashboardOrder();
  const commitOrder = useCallback((next: string[]) => replace(next), [replace]);
  const actions = useGroupActions({ order, groups, reload, commitOrder });
  const [modal, setModal] = useState<Modal | null>(null);

  async function created(saved: CustomJournal) {
    setModal(null);
    const group = journalsGroup(groups);
    const card = customJournalCard(saved.id);
    if (group && await actions.update(group, { name: group.name, icon: group.icon, rows: group.rows, memberIds: [...group.memberIds, card] })) {
      router.push(`/tabs/group/${group.id}?tab=${encodeURIComponent(card)}`);
    } else {
      router.push(`/tabs/journals/${saved.id}`);
    }
  }

  return (
    <>
      <div className="journals-actions">
        <button type="button" className="btn btn-sm" onClick={() => setModal({ kind: "new" })}>
          + New category
        </button>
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
      {modal?.kind === "new" && <JournalNameSheet existing={rows ?? []} onClose={() => setModal(null)} onDone={(saved) => void created(saved)} />}
      {modal?.kind === "rename" && <JournalNameSheet existing={rows ?? []} journal={modal.journal} onClose={() => setModal(null)} onDone={() => setModal(null)} />}
      {modal?.kind === "delete" && (
        <DeleteJournalSheet journal={modal.journal} onClose={() => setModal(null)} onDeleted={() => { setModal(null); router.push("/tabs/journals"); }} />
      )}
    </>
  );
}
