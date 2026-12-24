"use client";

// The Resume tab's Files & prompt section (moved from Settings › Resumes): the Copy as prompt
// wording, each template's base resume as plain text (what {{resume}} becomes), and the resume
// files (download all, purge removed). Base resumes should carry no contact details.

import { useEffect, useState } from "react";
import { IconChevron } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { contactDetails, PROMPT_NOTE } from "@/lib/resume";
import { resumeApi, type BaseResume } from "@/lib/resumeData";
import { usePromptSources } from "@/lib/usePromptSources";
import { DownloadAllResumes, PurgeRemovedResumes } from "./ResumeArchive";
import { PurgeRemovedAttachments } from "./JobAttachments";
import { PromptEditor } from "./PromptEditor";
import { TextEditor } from "./TextEditor";

type Editing = { kind: "prompt" } | { kind: "base"; base: BaseResume } | null;

/** `onFullScreen` hears when an editor covers the screen (the Resume tab hides its switch then). */
export function FilesAndPrompt({ onFullScreen }: { onFullScreen?: (open: boolean) => void }) {
  const { data, state, reload } = usePromptSources();
  const [editing, setEditing] = useState<Editing>(null);
  const covering = editing !== null && !!data;
  useEffect(() => {
    onFullScreen?.(covering);
  }, [covering, onFullScreen]);
  useEffect(() => () => onFullScreen?.(false), [onFullScreen]);

  if (state === "failed" && !data) {
    return (
      <p role="alert" className="muted">
        Failed.{" "}
        <button type="button" className="btn btn-sm" onClick={reload}>
          Retry
        </button>
      </p>
    );
  }
  if (!data) return <PageSkeleton />;

  const done = () => (setEditing(null), reload());

  if (editing?.kind === "prompt") return <PromptEditor initial={data.prompt} onDone={done} />;
  if (editing?.kind === "base") {
    const b = editing.base;
    return (
      <TextEditor
        title={`${b.name} base resume`}
        initial={b.text}
        placeholder={`Paste your ${b.name} resume as plain text, without your name, email or phone`}
        save={(t) => resumeApi.setBaseText(b, t)}
        onDone={done}
      />
    );
  }

  return (
    <>
      <span className="label group-title">Copy as prompt</span>
      <div className="card list">
        <button type="button" className="row" onClick={() => setEditing({ kind: "prompt" })}>
          <span className="row-label">Prompt wording</span>
          <span className="row-value">{data.custom ? "Yours" : "Starter"}</span>
          <IconChevron />
        </button>
      </div>
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        {PROMPT_NOTE} Copying makes no network request and calls no model.
      </p>

      <span className="label group-title">Base resume text</span>
      <div className="card list">
        {data.bases.map((b) => (
          <button key={b.id} type="button" className="row" onClick={() => setEditing({ kind: "base", base: b })}>
            <span className="row-label">{b.name}</span>
            <span className="row-value num">{b.text.trim() ? `${b.text.length.toLocaleString()} chars` : "Empty"}</span>
            <IconChevron />
          </button>
        ))}
      </div>
      {data.bases.map((b) => {
        const found = contactDetails(b.text);
        return found.length ? (
          <p key={b.id} role="alert" style={{ color: "var(--warn)", fontSize: "var(--t-sm)", margin: 0 }}>
            The {b.name} base resume looks like it includes {found.join(", ")}. Remove contact details: they&apos;d go into every prompt.
          </p>
        ) : null;
      })}
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        Plain text of each base resume, used for {"{{resume}}"}. Save as base in Base sets it for you; edit it here only to change the prompt&apos;s text
        by hand. Leave out your name, email and phone.
      </p>

      <span className="label group-title">Files</span>
      <DownloadAllResumes />
      <PurgeRemovedResumes />
      <PurgeRemovedAttachments />
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        The zip holds every resume PDF that isn&apos;t removed, under its saved name. Purging deletes removed files for good.
      </p>
    </>
  );
}
