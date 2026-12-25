"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { announceLoggedWrite } from "@/lib/recruiting/announceLoggedWrite";
import { dataChanged } from "@/lib/undo";
import type { LoggedWrite } from "@/lib/recruiting/parseLoggedWrite";
import { movedTypeOrder } from "@/lib/prep/movedTypeOrder";
import type { PrepActivityType } from "@/lib/prep/PrepEntry";
import { prepApi } from "@/lib/prep/prepApi";
import { loggedWriteProblem } from "@/lib/recruiting/loggedWriteProblem";
import s from "./prep.module.css";

/**
 * The user's activities: add, rename, reorder, archive and bring back, each with its own Undo.
 * Nothing is required and nothing is made for them: the list starts empty until they log or add.
 * A rename shows on every past entry (entries point at the activity, not its old name); an
 * archived activity leaves the Log picker and keeps its entries.
 */
export function PrepActivitiesSheet({ types, onClose }: { types: readonly PrepActivityType[]; onClose: () => void }) {
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [newName, setNewName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sorted = [...types].sort((a, b) => a.position - b.position);
  const shown = sorted.filter((t) => !t.archived);
  const archived = sorted.filter((t) => t.archived);

  const run = async (text: string, write: Promise<LoggedWrite>, done?: () => void) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const w = await write;
    setBusy(false);
    if (w.status !== "saved") return setNotice(loggedWriteProblem(w, "activity"));
    announceLoggedWrite(text, w);
    done?.();
    // A rename shows on past entries and in the summary's per-activity lines.
    dataChanged();
  };

  const add = () => {
    const name = newName.trim();
    if (!name) return setNotice("Give it a name.");
    void run(`added ${name}`, prepApi.addType(name), () => setNewName(""));
  };
  const rename = () => {
    if (!renaming) return;
    const name = renaming.name.trim();
    if (!name) return setNotice("Give it a name.");
    void run(`renamed to ${name}`, prepApi.renameType(renaming.id, name), () => setRenaming(null));
  };
  const move = (t: PrepActivityType, dir: -1 | 1) => {
    const ids = movedTypeOrder(types, t.id, dir);
    if (ids) void run(`moved ${t.name}`, prepApi.reorderTypes(ids));
  };

  return (
    <Sheet title="Activities" onClose={onClose}>
      {shown.length === 0 && archived.length === 0 && (
        <p className="sheet-intro">No activities yet. Add the ones you want to track, or log one and it&rsquo;s added for you.</p>
      )}
      {shown.length > 0 && (
        <div className="card list" aria-label="Activities">
          {shown.map((t, i) => (
            <div key={t.id} className={`row ${s.typeRow}`}>
              {renaming?.id === t.id ? (
                <>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 0 }}
                    autoFocus
                    maxLength={60}
                    aria-label={`New name for ${t.name}`}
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
                  <span className={s.typeName}>{t.name}</span>
                  <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${t.name} up`} disabled={busy || i === 0} onClick={() => move(t, -1)}>↑</button>
                  <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${t.name} down`} disabled={busy || i === shown.length - 1} onClick={() => move(t, 1)}>↓</button>
                  <button type="button" className="btn btn-sm" onClick={() => (setNotice(null), setRenaming({ id: t.id, name: t.name }))}>Rename</button>
                  <button type="button" className="btn btn-sm btn-ghost" disabled={busy} aria-label={`Archive ${t.name}`}
                    onClick={() => void run(`archived ${t.name}`, prepApi.archiveType(t.id, true))}>Archive</button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <form style={{ display: "flex", gap: "var(--s-2)", marginTop: "var(--s-3)" }} onSubmit={(e) => (e.preventDefault(), add())}>
        <input className="input" style={{ flex: 1, minWidth: 0 }} maxLength={60} placeholder="New activity" aria-label="New activity"
          value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="btn" disabled={busy}>Add</button>
      </form>

      {archived.length > 0 && (
        <details className={s.fold} style={{ marginTop: "var(--s-3)" }}>
          <summary>Archived ({archived.length})</summary>
          <div className="card list" aria-label="Archived activities">
            {archived.map((t) => (
              <div key={t.id} className={`row ${s.typeRow}`}>
                <span className={s.typeName}>{t.name}</span>
                <button type="button" className="btn btn-sm" disabled={busy} aria-label={`Bring back ${t.name}`}
                  onClick={() => void run(`brought back ${t.name}`, prepApi.archiveType(t.id, false))}>Bring back</button>
              </div>
            ))}
          </div>
        </details>
      )}

      {notice && <p role="alert" className={s.error} style={{ marginTop: "var(--s-3)" }}>{notice}</p>}
      <p className={s.note} style={{ marginTop: "var(--s-3)" }}>
        Renaming changes the name on past entries too. Archived activities leave the Log picker; their entries stay as they are.
      </p>
    </Sheet>
  );
}
