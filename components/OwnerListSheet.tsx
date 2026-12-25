"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { StatusStageNote } from "@/components/StatusStageNote";
import { StatusStageSelect } from "@/components/StatusStageSelect";
import { ownerListApi, type ListWrite } from "@/lib/ownerListApi";
import type { ListKind, ListRow } from "@/lib/ownerLists";
import type { StageOption } from "@/lib/recruiting/STAGE_OPTIONS";
import { setStatusStage } from "@/lib/recruiting/setStatusStage";
import { statusStageOf } from "@/lib/recruiting/statusStageOf";
import { useStageChoices } from "@/lib/recruiting/useStageChoices";

// Each list's words, and which rows stay put. The database refuses the same ones ('protected').
const TEXT: Record<ListKind, {
  title: string; noun: string; protectedText: string; footer: string; canRename: (r: ListRow) => boolean; canRemove: (r: ListRow, live: number) => boolean;
}> = {
  spend: {
    title: "Spending categories", noun: "category",
    protectedText: "Other stays: it's where anything without a category goes.",
    footer: "Renaming moves its purchases and saved spendings along. A removed category leaves the pickers; purchases under it keep it.",
    canRename: (r) => r.key !== "other", canRemove: (r) => r.key !== "other",
  },
  status: {
    title: "Application statuses", noun: "status",
    protectedText: "Applied stays: it's where new applications start. You can rename it.",
    footer: "Renaming moves its applications along and keeps its stage. A removed status leaves the picker; applications in it keep it. A status's stage decides where its applications count.",
    canRename: () => true, canRemove: (r) => r.key !== "applied",
  },
  experience: {
    title: "Recommendation categories", noun: "category",
    protectedText: "Keep at least one category.",
    footer: "Renaming moves its recommendations and experiences along. A removed category leaves the picker; items under it keep it.",
    canRename: () => true, canRemove: (_r, live) => live > 1,
  },
};

/**
 * Edit one of the owner's lists: add, rename, reorder and remove. Renaming moves the rows
 * under it along; removing takes it out of the pickers, and rows under it keep it. Every
 * change has its own Undo. Statuses also get a stage each (contract §2), keyed by status id
 * so a rename keeps it.
 */
export function OwnerListSheet({ kind, list, onClose }: { kind: ListKind; list: ListRow[]; onClose: () => void }) {
  const text = TEXT[kind];
  const api = ownerListApi(kind);
  const live = list.filter((c) => !c.removed);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [newName, setNewName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stages = useStageChoices(kind === "status");

  const run = async (write: Promise<ListWrite>, done?: () => void) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const out = await write;
    setBusy(false);
    if (out.status === "saved" || out.status === "unchanged") return done?.();
    setNotice(
      out.status === "conflict" ? `There's already a ${text.noun} named ${out.name}.`
        : out.status === "invalid" ? "Names are 1 to 40 characters."
          : out.status === "protected" ? text.protectedText
            : out.status === "not_found" ? `That ${text.noun} was removed meanwhile.`
              : "Couldn’t save. Check your connection and try again.",
    );
  };

  const add = () => {
    if (!newName.trim()) return setNotice("Give it a name.");
    run(api.add(newName), () => setNewName(""));
  };
  const pickStage = async (row: ListRow, option: StageOption) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const out = await setStatusStage(row.id, option);
    setBusy(false);
    if (out === "not_found") setNotice(`That ${text.noun} was removed meanwhile.`);
    if (out === "failed") setNotice("Failed to save the stage.");
  };
  const rename = () => renaming && run(api.rename(renaming.id, renaming.name), () => setRenaming(null));
  const label = `New ${text.noun}`;

  return (
    <Sheet title={text.title} onClose={onClose}>
      {kind === "status" && (
        <StatusStageNote status={stages.status} onRetry={stages.retry}
          unclassified={live.filter((c) => statusStageOf(c, list, stages.choices).stage === null).length} />
      )}
      <div className="card list" aria-label={text.title}>
        {live.map((c, i) => (
          <div key={c.id} className={kind === "status" ? "row status-list-row" : "row"} style={{ gap: "var(--s-2)" }}>
            {renaming?.id === c.id ? (
              <>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 0 }}
                  autoFocus
                  maxLength={40}
                  aria-label={`New name for ${c.name}`}
                  value={renaming.name}
                  onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.preventDefault(), rename());
                    if (e.key === "Escape") (e.stopPropagation(), setRenaming(null));
                  }}
                />
                <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={rename}>Save</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRenaming(null)}>Cancel</button>
              </>
            ) : (
              <>
                <span className="row-label" style={{ flex: 1, minWidth: 0 }}>{c.name}</span>
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${c.name} up`} disabled={busy || i === 0}
                  onClick={() => run(api.move(c.id, -1))}>↑</button>
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${c.name} down`} disabled={busy || i === live.length - 1}
                  onClick={() => run(api.move(c.id, 1))}>↓</button>
                {text.canRename(c) && (
                  <button type="button" className="btn btn-sm" onClick={() => (setNotice(null), setRenaming({ id: c.id, name: c.name }))}>Rename</button>
                )}
                {text.canRemove(c, live.length) && (
                  <button type="button" className="btn btn-sm btn-ghost" style={{ color: "var(--danger)" }} disabled={busy}
                    aria-label={`Remove ${c.name}`} onClick={() => run(api.remove(c.id))}>Remove</button>
                )}
                {kind === "status" && (
                  <StatusStageSelect row={c} list={list} choices={stages.choices} disabled={busy || stages.status !== "ready"}
                    onPick={(o) => pickStage(c, o)} />
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <form
        style={{ display: "flex", gap: "var(--s-2)", marginTop: "var(--s-3)" }}
        onSubmit={(e) => (e.preventDefault(), add())}
      >
        <input
          className="input"
          style={{ flex: 1, minWidth: 0 }}
          maxLength={40}
          placeholder={label}
          aria-label={label}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button type="submit" className="btn" disabled={busy}>Add</button>
      </form>
      {notice && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>{notice}</p>}
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>{text.footer}</p>
    </Sheet>
  );
}
