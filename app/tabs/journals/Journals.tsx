"use client";

import { useState } from "react";
import { NotepadScreen } from "@/components/Notepad";
import { Segmented } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { customJournalExport } from "@/lib/customJournalExport";
import type { CustomJournal } from "@/lib/journals";
import { useJournals } from "@/lib/journalsData";
import type { NoteKind } from "@/lib/notesData";
import { GROUPS, type GroupTabName } from "@/lib/tabGroups";
import { useGroupTab } from "@/lib/useGroupTab";
import { DeleteJournalSheet } from "./DeleteJournalSheet";
import { JournalNameSheet } from "./JournalNameSheet";

type Modal =
  | { kind: "new" }
  | { kind: "rename"; journal: CustomJournal }
  | { kind: "delete"; journal: CustomJournal };

/** Personal, Work, Content and any user-created custom journals on one page, switched at the top. */
export function Journals({ initial, initialRaw = null }: { initial: GroupTabName<"journals"> | null; initialRaw?: string | null }) {
  const { current, options, pick } = useGroupTab("journals", initial);
  const { archived } = useArchivedTabs();
  const { rows: customRows } = useJournals();
  const customs = customRows ?? [];
  const [customId, setCustomId] = useState<string | null>(() => (initial ? null : initialRaw));
  const [modal, setModal] = useState<Modal | null>(null);

  const activeCustom = customId ? (customs.find((j) => j.id === customId) ?? null) : null;
  const builtInVisible = GROUPS.journals.filter((t) => (!activeCustom && t.tab === current.tab) || !archived?.has(t.key));
  const switcherOptions = customs.length
    ? [...builtInVisible.map((t) => ({ value: t.tab, label: t.label })), ...customs.map((j) => ({ value: j.id, label: j.name }))]
    : options;

  const setUrlTab = (tab: string) => {
    const q = new URLSearchParams(window.location.search);
    q.set("tab", tab);
    window.history.replaceState(null, "", `/tabs/journals?${q}`);
  };

  const selectTab = (value: string) => {
    if (customs.some((j) => j.id === value)) {
      setCustomId(value);
      setUrlTab(value);
      return;
    }
    setCustomId(null);
    pick(value);
  };

  const kind: NoteKind = activeCustom ? "custom" : (current.key as "personal" | "journal" | "content");

  const switcher = (
    <div className="journals-nav">
      {switcherOptions.length > 0 && (
        <Segmented
          options={switcherOptions}
          value={activeCustom ? activeCustom.id : current.tab}
          onChange={selectTab}
          scrollable={switcherOptions.length > 3}
        />
      )}
      <div className="journals-actions">
        <button type="button" className="btn btn-sm" onClick={() => setModal({ kind: "new" })}>
          + New journal
        </button>
        {activeCustom && (
          <>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setModal({ kind: "rename", journal: activeCustom })}>
              Rename
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ color: "var(--danger)" }}
              onClick={() => setModal({ kind: "delete", journal: activeCustom })}
            >
              Delete
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      <NotepadScreen
        key={activeCustom ? `custom:${activeCustom.id}` : kind}
        kind={kind}
        journalId={activeCustom?.id}
        exportDef={activeCustom ? customJournalExport(activeCustom) : undefined}
        title="Journals"
        switcher={switcher}
      />
      {modal?.kind === "new" && (
        <JournalNameSheet
          existing={customs}
          onClose={() => setModal(null)}
          onDone={(saved) => {
            setModal(null);
            setCustomId(saved.id);
            setUrlTab(saved.id);
          }}
        />
      )}
      {modal?.kind === "rename" && (
        <JournalNameSheet
          existing={customs}
          journal={modal.journal}
          onClose={() => setModal(null)}
          onDone={() => setModal(null)}
        />
      )}
      {modal?.kind === "delete" && (
        <DeleteJournalSheet
          journal={modal.journal}
          onClose={() => setModal(null)}
          onDeleted={() => {
            setModal(null);
            setCustomId(null);
            setUrlTab(current.tab);
          }}
        />
      )}
    </>
  );
}
