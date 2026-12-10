"use client";

import { useState } from "react";
import type { EntryKind } from "@/lib/resumeBank";
import type { EntryFields } from "@/lib/resumeBankData";
import { TagToggles } from "./TagToggles";
import s from "./bank.module.css";
import r from "./resume.module.css";

export const emptyFields: EntryFields = { title: "", org: "", tech: "", dates_text: "", url: "", raw_tex: "", tags: [] };

export function EntryForm({
  kind, initial, onSave, onCancel, saveLabel,
}: {
  kind: EntryKind | string;
  initial: EntryFields;
  onSave: (f: EntryFields) => Promise<string | null>;
  onCancel: () => void;
  saveLabel: string;
}) {
  const [f, setF] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof EntryFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const input = (k: keyof EntryFields, label: string, full = false) => (
    <label className={`field ${full ? s.full : ""}`}>
      <span className="label">{label}</span>
      <input className="input" value={f[k] as string} onChange={set(k)} />
    </label>
  );
  return (
    <div className={s.form}>
      <div className={s.formGrid}>
        {kind === "experience" && (
          <>
            {input("title", "Role")}
            {input("org", "Company")}
            {input("dates_text", "Dates", true)}
          </>
        )}
        {kind === "project" && (
          <>
            {input("title", "Name")}
            {input("dates_text", "Date")}
            {input("tech", "Tech", true)}
            {input("url", "Link (as written inside \\href)", true)}
          </>
        )}
        {kind === "education" && (
          <>
            {input("title", "Label (not printed)", true)}
            <label className={`field ${s.full}`}>
              <span className="label">LaTeX block, output verbatim</span>
              <textarea className={`input ${s.tex}`} value={f.raw_tex} onChange={set("raw_tex")} />
            </label>
          </>
        )}
      </div>
      <TagToggles tags={f.tags} onChange={(tags) => setF({ ...f, tags })} />
      {error && (
        <p className={r.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.row}>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(await onSave(f));
            setBusy(false);
          }}
        >
          {saveLabel}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
