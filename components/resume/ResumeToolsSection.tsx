"use client";

import Link from "next/link";
import { Disclosure } from "@/components/Disclosure";
import { IconChevron, IconSparkles } from "@/components/Icons";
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
 * account with none (anyone who only uploads documents) gets a row pointing at the optional
 * section builder instead of a screen that can't open.
 */
export function ResumeToolsSection({ job }: { job: JobTarget }) {
  const aiOff = useAiOff();
  const { data, state } = usePromptSources();
  // A failed read counts as having bases, like any unknown state: the owner's Tailor resume never vanishes.
  const tailor = data ? data.bases.length > 0 : state === "failed";
  const builder = !!data && !tailor;
  const summary = [tailor && "Tailor", builder && "Build from sections", aiOff !== true && "Copy as prompt"].filter(Boolean).join(", ");
  return (
    <Disclosure icon={<IconSparkles size={18} />} title="Resume tools" summary={summary || null}>
      {builder && (
        <div className={s.tool}>
          <span className={s.toolText}>
            <Link className={s.toolLink} href={resumeHref("base")}>Build from sections (advanced)</Link>
            <span className={s.meta}>Optional. The document you chose above is enough.</span>
          </span>
          <IconChevron className={s.toolGo} />
        </div>
      )}
      {tailor && (
        <section className={s.tool} aria-label="Tailor resume">
          <span className={s.toolText}>
            <Link className={s.toolLink} href={tailorHref(job)}>Tailor resume</Link>
            <span className={s.meta}>Build one for this job from your templates and bullet bank</span>
          </span>
          <span className="btn btn-sm" aria-hidden>Open</span>
        </section>
      )}
      {aiOff !== true && <CopyPrompt target={job} />}
    </Disclosure>
  );
}
