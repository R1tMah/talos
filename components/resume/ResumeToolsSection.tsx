"use client";

import Link from "next/link";
import { useAiOff } from "@/lib/ai/useAiOff";
import type { JobTarget } from "@/lib/resumeData";
import { tailorHref } from "@/lib/tailorHref";
import { CopyPrompt } from "./CopyPrompt";
import s from "./resume.module.css";

/**
 * Tailor resume and Copy as prompt, folded away: power tools, not setup. Copy as prompt builds
 * text for an AI chat, so it's hidden in no-AI mode.
 */
export function ResumeToolsSection({ job }: { job: JobTarget }) {
  const aiOff = useAiOff();
  return (
    <details className={s.tools}>
      <summary className="label">Resume tools</summary>
      <div className={s.section}>
        <section className={`card pad ${s.section}`} aria-label="Tailor resume">
          <div className={s.head}>
            <span className="label">Tailor resume</span>
            <Link className="btn btn-sm" href={tailorHref(job)}>Open</Link>
          </div>
          <p className={s.note}>Build a resume for this job from your templates and bullet bank.</p>
        </section>
        {aiOff !== true && <CopyPrompt target={job} />}
      </div>
    </details>
  );
}
