"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconChevron } from "@/components/Icons";
import { buildPrompt } from "@/lib/buildPrompt";
import { pickPromptMaterial, SAVED_CHOICE } from "@/lib/pickPromptMaterial";
import { promptMaterials } from "@/lib/promptMaterials";
import { hasJobDescription } from "@/lib/resume";
import { resumeHref } from "@/lib/resumeTab";
import { lastBase, rememberBase, type JobTarget } from "@/lib/resumeData";
import { usePromptSources } from "@/lib/usePromptSources";
import { useSavedResumeTexts } from "@/lib/useSavedResumeTexts";
import { PromptEditor } from "./PromptEditor";
import { baseHref } from "./UseAsBase";
import s from "./resume.module.css";

/**
 * Copy as prompt: the saved wording with the job description, the chosen resume (a base, or one
 * already saved for this job), company and role filled in, put on the clipboard on the tap, for
 * the assistant of the user's choice. It makes no network request and calls no model; everything
 * it needs is loaded beforehand, and What’s included (folded under the button) names everything that goes in. If
 * the clipboard is blocked, the text appears in a pre-selected box to copy by hand. Edit prompt
 * opens the wording itself (the one every job uses), right here.
 */
export function CopyPrompt({ target }: { target: JobTarget }) {
  const { data, state, reload } = usePromptSources();
  const { saved, failed: savedFailed } = useSavedResumeTexts(target);
  const [choice, setChoice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (fallback !== null) box.current?.select();
  }, [fallback]);

  const ready = hasJobDescription(target.jobDescription);
  // Waits for the saved resumes too (or their failure), so a remembered "saved" choice can land.
  const loaded = !!data && (saved !== null || savedFailed);
  const options = loaded ? promptMaterials(data.bases, saved ?? []) : [];
  const value = options.some((o) => o.value === choice) ? choice : loaded ? pickPromptMaterial(data.bases, saved ?? [], lastBase()) : null;
  const chosen = options.find((o) => o.value === value) ?? null;
  const prompt = loaded ? buildPrompt(data.prompt, target, chosen) : null;
  const chosenBase = chosen?.kind === "base" ? data?.bases.find((b) => `base:${b.id}` === chosen.value) : null;

  const pick = (v: string) => {
    setChoice(v);
    const o = options.find((x) => x.value === v);
    if (o) rememberBase(o.kind === "saved" ? SAVED_CHOICE : data!.bases.find((b) => `base:${b.id}` === v)!.name);
  };

  const copy = () => {
    if (!prompt || !ready) return;
    const text = prompt.text;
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
        <span className={s.toolText}>
          <span className={s.toolTitle}>Copy as prompt</span>
          <span className={s.meta}>For the AI chat you use. Nothing is sent from here.</span>
        </span>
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
          <div className={s.pickRow}>
            {options.length > 1 && value && (
              <select className={`input ${s.pick}`} aria-label="Resume to include" value={value} onChange={(e) => pick(e.target.value)}>
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className={`btn btn-primary ${s.copy}`} disabled={!ready || !prompt} onClick={copy}>
              {copied ? "Copied" : "Copy as prompt"}
            </button>
          </div>
          {/* The privacy disclosure: folded, never dropped. */}
          {prompt && ready && (
            <details className={s.included}>
              <summary>
                What’s included <IconChevron size={14} />
              </summary>
              <ul>
                {prompt.included.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </details>
          )}
          {savedFailed && <p className={s.warn}>Couldn’t load this job’s saved resumes. Showing bases only.</p>}
          {!ready ? (
            <p className={s.note}>Save a job description first to copy.</p>
          ) : (
            chosenBase && !chosenBase.text.trim() && (
              <p className={s.warn}>
                The {chosenBase.name} base has no text, so the resume part will be blank. Add it in{" "}
                <Link href={baseHref(chosenBase.id)}>Resume › Base</Link> or <Link href={resumeHref("files")}>Files &amp; prompt</Link>.
              </p>
            )
          )}
          {fallback !== null && (
            <>
              <p className={s.note}>Clipboard blocked. Copy the selected text below.</p>
              <textarea ref={box} className={`input ${s.fallback}`} readOnly value={fallback} onFocus={(e) => e.target.select()} />
            </>
          )}
        </>
      )}
    </section>
  );
}
