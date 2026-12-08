"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Segmented } from "@/components/ui";
import { fillPrompt, hasJobDescription } from "@/lib/resume";
import { resumeHref } from "@/lib/resumeTab";
import { lastBase, rememberBase, usePromptSources, type JobTarget } from "@/lib/resumeData";
import { PromptEditor } from "./PromptEditor";
import { baseHref } from "./UseAsBase";
import s from "./resume.module.css";

/**
 * Copy as prompt: the saved wording with the job description, the chosen base resume,
 * company and role filled in, put on the clipboard on the tap. It makes no network
 * request and calls no model; everything it needs is loaded beforehand. If the clipboard
 * is blocked, the text appears in a pre-selected box to copy by hand. Edit prompt opens the
 * wording itself (the one every job uses), right here.
 */
export function CopyPrompt({ target }: { target: JobTarget }) {
  const { data, state, reload } = usePromptSources();
  const [base, setBase] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  // The switch remembers the last choice on this device.
  useEffect(() => {
    if (!data || base) return;
    const saved = lastBase();
    setBase(data.bases.find((b) => b.name === saved)?.name ?? data.bases[0]?.name ?? null);
  }, [data, base]);

  useEffect(() => {
    if (fallback !== null) box.current?.select();
  }, [fallback]);

  const ready = hasJobDescription(target.jobDescription);
  const chosen = data?.bases.find((b) => b.name === base) ?? null;

  const copy = () => {
    if (!data || !ready) return;
    const text = fillPrompt(data.prompt, {
      job_description: target.jobDescription,
      resume: chosen?.text ?? "",
      company: target.company,
      role: target.position,
    });
    setFallback(null);
    setCopied(false);
    // Called during the tap, with the text already built, so Safari allows it.
    const write = navigator.clipboard?.writeText?.(text);
    if (!write) return setFallback(text);
    write.then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => setFallback(text),
    );
  };

  if (editing && data) return <PromptEditor initial={data.prompt} onDone={() => (setEditing(false), reload())} />;

  return (
    <section className={`card pad ${s.section}`} aria-label="Copy as prompt">
      <div className={s.head}>
        <span className="label">Copy as prompt</span>
        {data && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(true)}>
            Edit prompt
          </button>
        )}
      </div>
      {state === "failed" && !data ? (
        <p className={s.error} role="alert">
          Failed to load.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>
            Retry
          </button>
        </p>
      ) : (
        <>
          {data && data.bases.length > 1 && base && (
            <Segmented
              options={data.bases.map((b) => ({ value: b.name, label: b.name }))}
              value={base}
              onChange={(v) => {
                setBase(v);
                rememberBase(v);
              }}
            />
          )}
          <div className={s.actions}>
            <button type="button" className="btn btn-primary btn-sm" disabled={!ready || !data} onClick={copy}>
              {copied ? "Copied" : "Copy as prompt"}
            </button>
          </div>
          {!ready ? (
            <p className={s.note}>Save a job description first: the prompt is built around it.</p>
          ) : (
            data && chosen && !chosen.text.trim() && (
              <p className={s.warn}>
                No {chosen.name} base resume yet, so the resume part will be empty. Save one in{" "}
                <Link href={baseHref(chosen.id)}>Resume › Base</Link>, or paste it in <Link href={resumeHref("files")}>Resume › Files &amp; prompt</Link>.
              </p>
            )
          )}
          {fallback !== null && (
            <>
              <p className={s.note}>The clipboard is blocked here. The text is selected below; copy it from there.</p>
              <textarea ref={box} className={`input ${s.fallback}`} readOnly value={fallback} onFocus={(e) => e.target.select()} />
            </>
          )}
        </>
      )}
    </section>
  );
}
