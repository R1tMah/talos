"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Change } from "@/lib/types";
import { ChangeList } from "./ChangeList";
import { useSheetFocus } from "@/lib/useSheetFocus";
import { IconX } from "./Icons";

export interface Field {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "time" | "select" | "textarea" | "toggle";
  options?: string[];
  step?: string;
  /** Selects: an unpickable first choice, shown while nothing is picked. */
  placeholder?: string;
  full?: boolean;
  /** Small badge next to the label, e.g. "inferred". */
  badge?: string;
  /** Text is stored trimmed unless this is false (keep exactly as typed). */
  trim?: boolean;
  /** Number fields: an empty input becomes null instead of 0 (missing is not zero). */
  optional?: boolean;
  /**
   * Selects: a last option ("New category…") that asks for a name, makes it with `add`, and
   * picks it. `add` gives back the name to pick, or a message to show.
   */
  addOption?: { label: string; placeholder?: string; add: (name: string) => Promise<{ name: string } | { error: string }> };
  /** Text fields: choices offered as you type. Anything typed is still kept. */
  suggestions?: readonly string[];
  /** Textareas: visible lines. Left out, the shared minimum height applies. */
  rows?: number;
}

// The "New…" option's value. Names are stored trimmed, so none starts with a space.
const NEW_OPTION = " new";

export type Values = Record<string, unknown>;

const show = (f: Field, v: unknown) => (f.type === "toggle" ? (v ? "Yes" : "No") : v == null ? "" : String(v));

let scrollLocks = 0;
let originalOverflow = "";

export function Sheet({ title, onClose, children, portal = false }: { title: string; onClose: () => void; children: ReactNode; portal?: boolean }) {
  const dialog = useRef<HTMLDivElement>(null);
  useSheetFocus(dialog, onClose);
  useEffect(() => {
    if (scrollLocks++ === 0) originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      if (--scrollLocks === 0) document.body.style.overflow = originalOverflow;
    };
  }, []);

  const content = (
    <>
      <div className="scrim" onClick={onClose} />
      <div ref={dialog} tabIndex={-1} className="sheet" role="dialog" aria-modal aria-label={title}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </div>
        {children}
      </div>
    </>
  );
  return portal ? createPortal(content, document.body) : content;
}

/**
 * Add/edit form in a bottom sheet. With `confirm`, saving an edit first shows
 * old to new values and waits for Confirm.
 */
export function FormSheet({
  title, fields, initial, onSubmit, onClose, onDelete, submitLabel = "Save", confirm = false, confirmDelete, validate, extra, intro, preview,
}: {
  title: string;
  /** A line above the fields, such as an entry's details. */
  intro?: ReactNode;
  /** A line under the fields that follows what's typed, such as the totals of a quantity. */
  preview?: (values: Values) => ReactNode;
  fields: Field[];
  initial: object;
  onSubmit: (values: Values) => void;
  onClose: () => void;
  onDelete?: () => void;
  submitLabel?: string;
  /** With `confirm`, deleting also shows a confirm step. */
  confirm?: boolean;
  /** Overrides `confirm` for deleting, when the caller asks its own question (e.g. which occurrences). */
  confirmDelete?: boolean;
  /** Return a message to block saving. */
  validate?: (values: Values) => string | null;
  /** One more action beside Save (e.g. "Save this" on a spending entry), given what's typed once `validate` passes. */
  extra?: { label: string; run: (values: Values) => void; validate?: (values: Values) => string | null };
}) {
  const init = initial as Values;
  const [vals, setVals] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(fields.map((f) => [f.name, f.type === "toggle" ? Boolean(init[f.name]) : show(f, init[f.name])])),
  );
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A select's "New…" option in use: the field, the name typed so far, and any problem.
  const [adding, setAdding] = useState<{ field: string; name: string; busy?: boolean; error?: string } | null>(null);
  // Options made here, until the caller's list has them.
  const [added, setAdded] = useState<Record<string, string[]>>({});

  const addNew = async (f: Field) => {
    if (!adding || !f.addOption || adding.busy) return;
    const name = adding.name.trim();
    if (!name) return setAdding({ ...adding, error: "Give it a name." });
    setAdding({ ...adding, busy: true, error: undefined });
    const out = await f.addOption.add(name);
    if ("error" in out) return setAdding({ ...adding, busy: false, error: out.error });
    setAdded((a) => ({ ...a, [f.name]: [...(a[f.name] ?? []), out.name] }));
    setVals((v) => ({ ...v, [f.name]: out.name }));
    setAdding(null);
  };

  /** A select's choices: the caller's, any made here, and the current value if neither has it (e.g. a removed category). */
  const choices = (f: Field) => {
    const list = [...(f.options ?? []), ...(added[f.name] ?? []).filter((o) => !f.options?.includes(o))];
    const cur = vals[f.name];
    return typeof cur === "string" && cur && !list.includes(cur) ? [cur, ...list] : list;
  };

  const parsed = (): Values =>
    Object.fromEntries(
      fields.map((f) => {
        const v = vals[f.name];
        if (f.type === "number") return [f.name, v === "" ? (f.optional ? null : 0) : Number(v)];
        if (f.type === "toggle") return [f.name, Boolean(v)];
        return [f.name, typeof v === "string" && f.trim !== false ? v.trim() : v];
      }),
    );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (deleting) return onDelete?.();
    const problem = validate?.(parsed()) ?? null;
    setError(problem);
    if (problem) return;
    if (confirm && !changes) {
      const p = parsed();
      const diff = fields
        .filter((f) => show(f, p[f.name]) !== show(f, init[f.name]))
        .map((f) => ({ field: f.label, from: show(f, init[f.name]), to: show(f, p[f.name]) }));
      if (!diff.length) return onClose();
      setChanges(diff);
      return;
    }
    onSubmit(parsed());
  };

  const startDelete = () => {
    if (!(confirmDelete ?? confirm)) return onDelete?.();
    const summary = fields
      .filter((f) => f.type !== "toggle" && f.type !== "textarea")
      .map((f) => show(f, init[f.name]))
      .filter(Boolean)
      .join(" · ");
    setDeleting(true);
    setChanges([{ field: "Entry", from: summary, to: "Deleted" }]);
  };

  return (
    <Sheet title={deleting ? "Confirm delete" : changes ? "Confirm changes" : title} onClose={onClose}>
      <form onSubmit={submit}>
        {intro && !changes && !deleting && <p className="sheet-intro">{intro}</p>}
        {changes ? (
          <ChangeList changes={changes} />
        ) : (
          <div className="form">
            {fields.map((f) => (
              <label key={f.name} className={`field${f.full || f.type === "text" || f.type === "textarea" || f.type === "toggle" ? " full" : ""}`}>
                <span className="field-label">
                  <span className="label">{f.label}</span>
                  {f.badge && <span className="inf">{f.badge}</span>}
                </span>
                {f.type === "textarea" ? (
                  <textarea
                    className="input"
                    rows={f.rows}
                    value={vals[f.name] as string}
                    placeholder={f.placeholder}
                    onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })}
                  />
                ) : f.type === "select" && adding?.field === f.name && f.addOption ? (
                  <span style={{ display: "flex", gap: "var(--s-2)", alignItems: "center", flexWrap: "wrap" }}>
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 0 }}
                      autoFocus
                      maxLength={40}
                      aria-label={f.addOption.label.replace(/…$/, "")}
                      placeholder={f.addOption.placeholder}
                      value={adding.name}
                      onChange={(e) => setAdding({ ...adding, name: e.target.value, error: undefined })}
                      onKeyDown={(e) => {
                        // Enter adds it; it never submits the whole form from here.
                        if (e.key === "Enter") (e.preventDefault(), addNew(f));
                        if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), setAdding(null));
                      }}
                    />
                    <button type="button" className="btn btn-sm" disabled={adding.busy} onClick={() => addNew(f)}>Add</button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAdding(null)}>Cancel</button>
                    {adding.error && <span role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", width: "100%" }}>{adding.error}</span>}
                  </span>
                ) : f.type === "select" ? (
                  <select
                    className="input"
                    value={vals[f.name] as string}
                    onChange={(e) => (e.target.value === NEW_OPTION ? setAdding({ field: f.name, name: "" }) : setVals({ ...vals, [f.name]: e.target.value }))}
                  >
                    {f.placeholder && (
                      <option value="" disabled>
                        {f.placeholder}
                      </option>
                    )}
                    {choices(f).map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                    {f.addOption && <option value={NEW_OPTION}>{f.addOption.label}</option>}
                  </select>
                ) : f.type === "toggle" ? (
                  <span className="toggle">
                    <span className="muted">{vals[f.name] ? "Yes" : "No"}</span>
                    <button
                      type="button"
                      role="switch"
                      className="switch"
                      aria-checked={Boolean(vals[f.name])}
                      onClick={() => setVals({ ...vals, [f.name]: !vals[f.name] })}
                    />
                  </span>
                ) : (
                  <input
                    className="input num"
                    type={f.type === "number" ? "text" : f.type ?? "text"}
                    inputMode={f.type === "number" ? "decimal" : undefined}
                    step={f.step}
                    value={vals[f.name] as string}
                    placeholder={f.placeholder}
                    list={f.suggestions ? `${f.name}-suggestions` : undefined}
                    onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })}
                  />
                )}
                {f.suggestions && (
                  <datalist id={`${f.name}-suggestions`}>
                    {f.suggestions.map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                )}
              </label>
            ))}
          </div>
        )}
        {preview && !changes && !deleting && <p className="sheet-intro" aria-live="polite">{preview(parsed())}</p>}
        {error && !changes && (
          <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>
            {error}
          </p>
        )}
        <div className="sheet-actions">
          {changes ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setChanges(null);
                  setDeleting(false);
                }}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Confirm
              </button>
            </>
          ) : (
            <>
              {onDelete && (
                <button type="button" className="btn btn-ghost" style={{ color: "var(--danger)", flex: "none" }} onClick={startDelete}>
                  Delete
                </button>
              )}
              {extra && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const problem = extra.validate?.(parsed()) ?? null;
                    setError(problem);
                    if (!problem) extra.run(parsed());
                  }}
                >
                  {extra.label}
                </button>
              )}
              <button type="submit" className="btn btn-primary">
                {submitLabel}
              </button>
            </>
          )}
        </div>
      </form>
    </Sheet>
  );
}
