"use client";

import { useState } from "react";
import { NotepadScreen } from "@/components/Notepad";
import { Segmented } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { customJournalExport } from "@/lib/customJournalExport";
import { content as contentExport } from "@/lib/exports/content";
import { journal as journalExport } from "@/lib/exports/journal";
import type { CustomJournal } from "@/lib/journals";
import { useJournals } from "@/lib/journalsData";
import type { NoteKind } from "@/lib/notesData";
import { OWNER_JOURNALS } from "@/lib/ownerJournals";
import { GROUPS, type GroupTabName } from "@/lib/tabGroups";
import { useGroupTab } from "@/lib/useGroupTab";
import { useIsOwner } from "@/lib/useIsOwner";
import { DeleteJournalSheet } from "./DeleteJournalSheet";
import { JournalNameSheet } from "./JournalNameSheet";

type Modal =
  | { kind: "new" }
  | { kind: "rename"; journal: CustomJournal }
  | { kind: "delete"; journal: CustomJournal };

/** Personal journal and any user-created custom journals on one page, switched at the top. */
export function Journals({ initial, initialRaw = null }: { initial: GroupTabName<"journals"> | null; initialRaw?: string | null }) {
  const { current, options, pick } = useGroupTab("journals", initial);
  const { archived } = useArchivedTabs();
  const owner = useIsOwner();
  const { rows: customRows } = useJournals();
  const customs = customRows ?? [];
  const archivedKeys = archived as ReadonlySet<string> | null;
  const ownerJournals = owner === true ? OWNER_JOURNALS.filter((j) => !archivedKeys?.has(j.key)) : [];
  const [ownerTab, setOwnerTab] = useState<string | null>(() =>
    !initial && OWNER_JOURNALS.some((j) => j.tab === initialRaw) ? initialRaw : null,
  );
  const [customId, setCustomId] = useState<string | null>(() =>
    initial || OWNER_JOURNALS.some((j) => j.tab === initialRaw) ? null : initialRaw,
  );
  const [modal, setModal] = useState<Modal | null>(null);

  const activeOwner = ownerTab ? (ownerJournals.find((j) => j.tab === ownerTab) ?? null) : null;
  const activeCustom = !activeOwner && customId ? (customs.find((j) => j.id === customId) ?? null) : null;
  const builtInVisible = GROUPS.journals.filter((t) => (!activeCustom && !activeOwner && t.tab === current.tab) || !archived?.has(t.key));
  const switcherOptions =
    ownerJournals.length || customs.length
      ? [
          ...builtInVisible.map((t) => ({ value: t.tab, label: t.label })),
          ...ownerJournals.map((j) => ({ value: j.tab, label: j.label })),
          ...customs.map((j) => ({ value: j.id, label: j.name })),
        ]
      : options;

  const setUrlTab = (tab: string) => {
    const q = new URLSearchParams(window.location.search);
    q.set("tab", tab);
    window.history.replaceState(null, "", `/tabs/journals?${q}`);
  };

  const selectTab = (value: string) => {
    if (OWNER_JOURNALS.some((j) => j.tab === value)) {
      setOwnerTab(value);
      setCustomId(null);
      setUrlTab(value);
      return;
    }
    if (customs.some((j) => j.id === value)) {
      setOwnerTab(null);
      setCustomId(value);
      setUrlTab(value);
      return;
    }
    setOwnerTab(null);
    setCustomId(null);
    pick(value);
  };

  const kind: NoteKind = activeOwner ? activeOwner.key : activeCustom ? "custom" : (current.key as "personal");
  const exportDef = activeOwner
    ? activeOwner.key === "journal"
      ? journalExport
      : contentExport
    : activeCustom
      ? customJournalExport(activeCustom)
      : undefined;

  const switcher = (
    <div className="journals-nav">
      {switcherOptions.length > 0 && (
        <Segmented
          options={switcherOptions}
          value={activeOwner ? activeOwner.tab : activeCustom ? activeCustom.id : current.tab}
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
        key={activeOwner ? activeOwner.key : activeCustom ? `custom:${activeCustom.id}` : kind}
        kind={kind}
        journalId={activeCustom?.id}
        exportDef={exportDef}
        title="Journals"
        switcher={switcher}
      />
      {modal?.kind === "new" && (
        <JournalNameSheet
          existing={customs}
          onClose={() => setModal(null)}
          onDone={(saved) => {
            setModal(null);
            setOwnerTab(null);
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
