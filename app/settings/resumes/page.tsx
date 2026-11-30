"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FullScreenEditor } from "@/components/Editor";
import { IconChevron } from "@/components/Icons";
import { DownloadAllResumes, PurgeRemovedResumes } from "@/components/resume/ResumeArchive";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { contactDetails, STARTER_PROMPT } from "@/lib/resume";
import { resumeApi, usePromptSources, type BaseResume, type ResumeWrite } from "@/lib/resumeData";

type Editing = { kind: "prompt" } | { kind: "base"; base: BaseResume } | null;

/** A plain-text editor that saves on Done and when the app goes to the background. */
function TextEditor({
  title, initial, placeholder, save, onDone, left,
}: {
  title: string;
  initial: string;
  placeholder: string;
  save: (text: string) => Promise<ResumeWrite>;
  onDone: () => void;
  left?: (set: (t: string) => void) => React.ReactNode;
}) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState(false);
  const saved = useRef(initial);

  const flush = useCallback(async () => {
    if (text === saved.current) return true;
    const res = await save(text);
    if (res.status !== "saved") {
      setError(true);
      return false;
    }
    saved.current = text;
    setError(false);
    return true;
  }, [save, text]);

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [flush]);

  return (
    <FullScreenEditor
      title={title}
      value={text}
      placeholder={placeholder}
      onChange={setText}
      onDone={async () => (await flush()) && onDone()}
      left={left?.(setText)}
      right={error ? <span style={{ color: "var(--danger)", fontSize: "var(--t-sm)", alignSelf: "center" }}>Failed</span> : undefined}
    />
  );
}

/**
 * Settings > Resumes: the Copy as prompt wording, and each base resume as plain text
 * (what {{resume}} becomes). Base resumes should carry no contact details.
 */
export default function ResumeSettingsPage() {
  const { data, state, reload } = usePromptSources();
  const [editing, setEditing] = useState<Editing>(null);

  if (state === "failed" && !data) {
    return (
      <main className="screen">
        <ScreenHeader title="Resumes" back="/settings" />
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>
            Retry
          </button>
        </p>
      </main>
    );
  }
  if (!data) return <PageSkeleton />;

  const done = () => (setEditing(null), reload());

  if (editing?.kind === "prompt") {
    return (
      <TextEditor
        title="Prompt wording"
        initial={data.prompt}
        placeholder="Wording for Copy as prompt"
        // Saving the starter wording unchanged keeps following it (stored as none).
        save={(t) => resumeApi.setPrompt(t === STARTER_PROMPT ? "" : t)}
        onDone={done}
        left={(set) => (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => set(STARTER_PROMPT)}>
            Reset
          </button>
        )}
      />
    );
  }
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
    <main className="screen">
      <ScreenHeader title="Resumes" back="/settings" />

      <span className="label group-title">Copy as prompt</span>
      <div className="card list">
        <button type="button" className="row" onClick={() => setEditing({ kind: "prompt" })}>
          <span className="row-label">Prompt wording</span>
          <span className="row-value">{data.custom ? "Yours" : "Starter"}</span>
          <IconChevron />
        </button>
      </div>
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        {"{{job_description}}, {{resume}}, {{company}} and {{role}} are filled in wherever they appear. Copying makes no network request and calls no model."}
      </p>

      <span className="label group-title">Base resumes</span>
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
        Plain text of each base resume, used for {"{{resume}}"}. Leave out your name, email and phone.
      </p>

      <span className="label group-title">LaTeX</span>
      <div className="card list">
        <Link className="row" href="/tabs/applications/resume-bank">
          <span className="row-label">Bullet bank and templates</span>
          <span className="row-value">Preamble, header, sections</span>
          <IconChevron />
        </Link>
      </div>
      <span className="label group-title">Files</span>
      <DownloadAllResumes />
      <PurgeRemovedResumes />
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        The zip holds every resume PDF that isn&apos;t removed, under its saved name. Purging deletes removed files for good.
      </p>
    </main>
  );
}
