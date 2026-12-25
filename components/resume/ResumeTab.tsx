"use client";

// One tool of the Resume page, on a page of its own under it: Base edits a template's base resume
// with the builder (tied to no application), Bank is the bullet bank, Templates the LaTeX around
// it, and Files & prompt the Copy as prompt wording, base text and resume files. Back goes to the
// Resume page. Laptop first like the builder; readable on a phone. No model is called anywhere here.

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { BaseBuilder } from "@/components/resume/ResumeBuilder";
import { FilesAndPrompt } from "@/components/resume/FilesAndPrompt";
import { ResumeBank } from "@/components/resume/ResumeBank";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { RESUME_HOME, RESUME_SECTIONS, type ResumeSection } from "@/lib/resumeTab";
import b from "@/components/resume/builder.module.css";
import k from "@/components/resume/bank.module.css";

/** Base's template comes from the URL (/tabs/resume/base?template=…), so the Templates screen's "Edit the base" link lands right. */
function Section({ section }: { section: ResumeSection }) {
  const template = useSearchParams().get("template");
  // While a section shows a full-screen editor, the header isn't rendered behind it,
  // so nothing outside the editor can be tabbed to.
  const [fullScreen, setFullScreen] = useState(false);
  const title = RESUME_SECTIONS.find((s) => s.tab === section)!.title;
  return (
    <main className={`screen ${section === "base" ? b.wide : k.wide}`}>
      {!fullScreen && <ScreenHeader title={title} back={RESUME_HOME} />}
      {section === "base" ? (
        <BaseBuilder templateId={template} onFullScreen={setFullScreen} />
      ) : section === "bank" ? (
        <ResumeBank part="bank" />
      ) : section === "templates" ? (
        <ResumeBank part="templates" />
      ) : (
        <FilesAndPrompt onFullScreen={setFullScreen} />
      )}
    </main>
  );
}

export function ResumeTab({ section }: { section: ResumeSection }) {
  // useSearchParams needs a Suspense boundary.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Section section={section} />
    </Suspense>
  );
}
