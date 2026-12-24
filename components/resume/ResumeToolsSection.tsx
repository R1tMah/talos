"use client";

import Link from "next/link";
import { useAiOff } from "@/lib/ai/useAiOff";
import type { JobTarget } from "@/lib/resumeData";
import { resumeHref } from "@/lib/resumeTab";
import { tailorHref } from "@/lib/tailorHref";
import { usePromptSources } from "@/lib/usePromptSources";
import { CopyPrompt } from "./CopyPrompt";
import s from "./resume.module.css";

/**
 * Tailor resume and Copy as prompt, folded away: power tools, not setup. Copy as prompt builds
 * text for an AI chat, so it's hidden in no-AI mode. Tailor resume needs a base resume, so an
 * account with none (anyone who only uploads documents) gets a line pointing at the optional
 * section builder instead of a screen that can't open.
 */
export function ResumeToolsSection({ job }: { job: JobTarget }) {
  const aiOff = useAiOff();
  const { data, state } = usePromptSources();
  // A failed read counts as having bases, like any unknown state: the owner's Tailor resume never vanishes.
  const tailor = data ? data.bases.length > 0 : state === "failed";
  return (
    <details className={s.tools}>
      <summary className="label">Resume tools</summary>
      <div className={s.section}>
        {data && !tailor && (
          <p className={s.note}>
            Choosing a document above is all an application needs. You can also build a resume from reusable sections:{" "}
            <Link href={resumeHref("base")}>Build from sections (advanced)</Link>.
          </p>
        )}
        {tailor && (
          <section className={`card pad ${s.section}`} aria-label="Tailor resume">
            <div className={s.head}>
              <span className="label">Tailor resume</span>
              <Link className="btn btn-sm" href={tailorHref(job)}>Open</Link>
            </div>
            <p className={s.note}>Build a resume for this job from your templates and bullet bank.</p>
          </section>
        )}
        {aiOff !== true && <CopyPrompt target={job} />}
      </div>
    </details>
  );
}
