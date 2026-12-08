"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { spendCategoriesApi, type CategoryWrite } from "@/lib/spendCategoriesApi";
import type { SpendCategoryRow } from "@/lib/spending";

/**
 * Finances > Spending's category list: add, rename, reorder and remove. Renaming moves the
 * entries along; removing takes it out of the pickers, and entries under it keep it. Other
 * is the fallback, so it stays. Every change has its own Undo.
 */
export function SpendCategoriesSheet({ list, onClose }: { list: SpendCategoryRow[]; onClose: () => void }) {
  const live = list.filter((c) => !c.removed);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [newName, setNewName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (write: Promise<CategoryWrite>, done?: () => void) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const out = await write;
    setBusy(false);
    if (out.status === "saved" || out.status === "unchanged") return done?.();
    setNotice(
      out.status === "conflict" ? `There's already a category named ${out.name}.`
        : out.status === "invalid" ? "Names are 1 to 40 characters."
          : out.status === "protected" ? "Other stays: it's where anything without a category goes."
            : out.status === "not_found" ? "That category was removed meanwhile."
              : "Failed.",
    );
  };

  const add = () => {
    if (!newName.trim()) return setNotice("Give it a name.");
    run(spendCategoriesApi.add(newName), () => setNewName(""));
  };
  const rename = () => renaming && run(spendCategoriesApi.rename(renaming.id, renaming.name), () => setRenaming(null));

  return (
    <Sheet title="Spending categories" onClose={onClose}>
      <div className="card list" aria-label="Spending categories">
        {live.map((c, i) => (
          <div key={c.id} className="row" style={{ gap: "var(--s-2)" }}>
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
                  onClick={() => run(spendCategoriesApi.move(c.id, -1))}>↑</button>
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${c.name} down`} disabled={busy || i === live.length - 1}
                  onClick={() => run(spendCategoriesApi.move(c.id, 1))}>↓</button>
                {c.key !== "other" && (
                  <>
                    <button type="button" className="btn btn-sm" onClick={() => (setNotice(null), setRenaming({ id: c.id, name: c.name }))}>Rename</button>
                    <button type="button" className="btn btn-sm btn-ghost" style={{ color: "var(--danger)" }} disabled={busy}
                      aria-label={`Remove ${c.name}`} onClick={() => run(spendCategoriesApi.remove(c.id))}>Remove</button>
                  </>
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
          placeholder="New category"
          aria-label="New category"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button type="submit" className="btn" disabled={busy}>Add</button>
      </form>
      {notice && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>{notice}</p>}
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>
        Renaming moves its purchases and saved spendings along. A removed category leaves the pickers; purchases under it keep it.
      </p>
    </Sheet>
  );
}
