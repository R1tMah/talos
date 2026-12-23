"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import type { LibraryDocument, OpportunityDocument } from "@/lib/documents/LibraryDocument";
import { pickerDocument } from "@/lib/documents/pickerDocument";
import { versionChoiceLabel } from "@/lib/documents/versionChoiceLabel";
import { linkReplacing } from "./linkReplacing";
import s from "@/components/resume/resume.module.css";

/**
 * "Change version" on a job's document: another version of the same library document, linked
 * with the same use before this link is removed, under one Undo.
 */
export function ChangeVersionSheet({ recordId, link, library, libraryFailed, onRetryLibrary, onClose, onSaved }: {
  recordId: string;
  link: OpportunityDocument;
  library: LibraryDocument[] | null;
  libraryFailed: boolean;
  onRetryLibrary: () => void;
  onClose: () => void;
  onSaved: (error: string | null) => void;
}) {
  const doc = library?.find((d) => d.id === link.documentId) ?? null;
  const choices = doc ? pickerDocument(doc).choices : [];
  const [versionId, setVersionId] = useState(link.versionId);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (versionId === link.versionId) return onClose();
    setBusy(true);
    const err = await linkReplacing(recordId, versionId, link.use, [link], `${link.documentName}: version changed on this job`);
    onSaved(err);
    onClose();
  };

  return (
    <Sheet title="Change version" onClose={onClose}>
      {!library ? (
        libraryFailed ? <LoadFailed message="Couldn’t load your library." onRetry={onRetryLibrary} /> : <p className={s.note}>Loading…</p>
      ) : !doc ? (
        <p className="sheet-intro">{link.documentName} was removed from your library, so there’s no other version to choose. This job keeps the one it has.</p>
      ) : (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="sheet-intro">Which version of {link.documentName} goes with this job?</legend>
          {choices.map((v) => (
            <label key={v.id} className={s.fileRow} style={{ cursor: "pointer" }}>
              <input type="radio" name="version" checked={versionId === v.id} onChange={() => setVersionId(v.id)} />
              <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                {versionChoiceLabel(v, doc.workingCopy?.id ?? null)}
                {v.id === link.versionId && <span className={s.meta}> · on this job</span>}
              </span>
            </label>
          ))}
          {!choices.some((v) => v.id === link.versionId) && (
            <p className={s.note}>The version on this job was removed from your library; it stays on this job unless you choose another.</p>
          )}
        </fieldset>
      )}
      <div className="sheet-actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        {doc && (
          <button type="button" className="btn btn-primary" disabled={busy || versionId === link.versionId} onClick={save}>
            {busy ? "Saving…" : "Use this version"}
          </button>
        )}
      </div>
    </Sheet>
  );
}
