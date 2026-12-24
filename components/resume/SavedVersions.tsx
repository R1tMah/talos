"use client";

import { useState } from "react";
import { fmtFullDay, toISO } from "@/lib/date";
import type { ResumeOwner } from "@/lib/resumeData";
import { useSavedVersions, type SavedVersion } from "@/lib/useSavedVersions";
import { TexView } from "./TexView";
import b from "./builder.module.css";
import r from "./resume.module.css";

/**
 * Saved versions: what Copy LaTeX saved with this job, newest first. Each is frozen: View shows
 * its readable text, View .tex its LaTeX, and Start from this version copies it into the draft
 * (the saved version itself never changes).
 */
export function SavedVersions({ owner, templates, onStart }: {
  owner: ResumeOwner;
  templates: { id: string; name: string }[];
  onStart: (v: SavedVersion) => void;
}) {
  const { data, failed, reload } = useSavedVersions(owner);
  const [open, setOpen] = useState<string | null>(null);
  const [tex, setTex] = useState<{ id: string; name: string } | null>(null);
  if (tex) return <TexView id={tex.id} name={tex.name} onClose={() => setTex(null)} />;
  if (failed && !data) {
    return (
      <p className={r.error} role="alert">
        Couldn&apos;t load the saved versions.{" "}
        <button type="button" className="btn btn-sm" onClick={reload}>
          Retry
        </button>
      </p>
    );
  }
  if (!data) return <p className={r.note}>Loading…</p>;
  if (data.length === 0) return <p className={r.note}>Nothing saved with this job yet. Copy LaTeX saves the version you copy, and it never changes after.</p>;
  return (
    <ul className={b.versions}>
      {data.map((v) => {
        const base = v.templateId ? (templates.find((t) => t.id === v.templateId)?.name ?? "a removed base") : "no base";
        const day = fmtFullDay(toISO(new Date(v.created)));
        const shown = open === v.id;
        return (
          <li key={v.id} className={b.version}>
            <div className={b.versionHead}>
              <span>{day}</span>
              <span className={b.pickMeta}>From {base}</span>
            </div>
            <div className={b.actions}>
              <button type="button" className="btn btn-sm btn-ghost" aria-expanded={shown} onClick={() => setOpen(shown ? null : v.id)}>
                {shown ? "Hide" : "View"}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" aria-label={`View .tex of the ${day} version`} onClick={() => setTex({ id: v.id, name: `resume ${day}` })}>
                View .tex
              </button>
              <button type="button" className="btn btn-sm" onClick={() => onStart(v)}>
                Start from this version
              </button>
            </div>
            {shown && (
              <p className={b.plain} aria-label={`The ${day} version's text`}>
                {v.text}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
