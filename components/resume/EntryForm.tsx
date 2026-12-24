"use client";

import { useState } from "react";
import type { EntryFields } from "@/lib/resumeBankData";
import { customSectionProblem } from "@/lib/customSectionProblem";
import { customKind } from "@/lib/resumeTex";
import { TagToggles } from "./TagToggles";
import s from "./bank.module.css";
import r from "./resume.module.css";

export const emptyFields: EntryFields = { title: "", org: "", tech: "", dates_text: "", url: "", raw_tex: "", tags: [] };

/**
 * An entry's fields, labelled for its kind. `newSection`: the entry starts a custom section, so
 * the form also asks the section's title, and onSave gets the kind made from it.
 */
export function EntryForm({
  kind, initial, onSave, onCancel, saveLabel, newSection = false,
}: {
  kind: string;
  initial: EntryFields;
  onSave: (f: EntryFields, kind: string) => Promise<string | null>;
  onCancel: () => void;
  saveLabel: string;
  newSection?: boolean;
}) {
  const [f, setF] = useState(initial);
  const [section, setSection] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof EntryFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const input = (k: keyof EntryFields, label: string, full = false) => (
    <label className={`field ${full ? s.full : ""}`}>
      <span className="label">{label}</span>
      <input className="input" value={f[k] as string} onChange={set(k)} />
    </label>
  );
  const custom = newSection || kind.startsWith("custom:");
  return (
    <div className={s.form}>
      <div className={s.formGrid}>
        {newSection && (
          <label className={`field ${s.full}`}>
            <span className="label">Section title, as it prints</span>
            <input className="input" value={section} placeholder="Publications" onChange={(e) => setSection(e.target.value)} />
          </label>
        )}
        {kind === "experience" && (
          <>
            {input("title", "Role")}
            {input("org", "Organization")}
            {input("dates_text", "Dates", true)}
          </>
        )}
        {kind === "project" && (
          <>
            {input("title", "Name")}
            {input("dates_text", "Date")}
            {input("tech", "Skills / tools", true)}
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
        {kind === "certification" && (
          <>
            {input("title", "Name")}
            {input("org", "Issued by")}
            {input("dates_text", "Date")}
            {input("url", "Link (as written inside \\href)")}
          </>
        )}
        {custom && (
          <>
            {input("title", "Title")}
            {input("org", "Subtitle (organization, place)")}
            {input("dates_text", "Dates")}
            {input("url", "Link (as written inside \\href)")}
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
            const problem = newSection ? customSectionProblem(section) : null;
            if (problem) return setError(problem);
            setBusy(true);
            setError(await onSave(f, newSection ? customKind(section) : kind));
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
