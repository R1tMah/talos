"use client";

// The Resume tab: one place for your resume. Base edits a template's base resume with the
// builder (tied to no application), Bank is the bullet bank, Templates the LaTeX around it,
// and Files & prompt the Copy as prompt wording, base text and resume files. Always on, laptop
// first like the builder; readable on a phone. No model is called anywhere here.

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BaseBuilder } from "@/components/resume/ResumeBuilder";
import { FilesAndPrompt } from "@/components/resume/FilesAndPrompt";
import { ResumeBank } from "@/components/resume/ResumeBank";
import { ScreenHeader, Segmented } from "@/components/ui";
import { RESUME_SECTIONS, resumeSection, type ResumeSection } from "@/lib/resumeTab";
import b from "@/components/resume/builder.module.css";
import k from "@/components/resume/bank.module.css";

/**
 * The section and Base's template come from the URL (?tab=…&template=…), so back, refresh and
 * links from one section to another (the Templates section's "Edit the base") all land right.
 */
export function ResumeTab() {
  const params = useSearchParams();
  const tab = resumeSection(params.get("tab"));
  const template = params.get("template");
  // While a section shows a full-screen editor, the header and switch aren't rendered behind it,
  // so nothing outside the editor can be tabbed to (switching section would drop its unsaved text).
  const [fullScreen, setFullScreen] = useState(false);
  const pick = (t: ResumeSection) => {
    // Keep the template picked in Base; only the section changes.
    const q = new URLSearchParams(window.location.search);
    q.set("tab", t);
    window.history.replaceState(null, "", `/tabs/resume?${q}`);
    window.scrollTo({ top: 0 });
  };
  return (
    <main className={`screen ${tab === "base" ? b.wide : k.wide}`}>
      {!fullScreen && (
        <>
          <ScreenHeader title="Resume" back="/tabs" />
          <Segmented options={RESUME_SECTIONS.map((s) => ({ value: s.tab, label: s.label }))} value={tab} onChange={pick} />
        </>
      )}
      {tab === "base" ? (
        <BaseBuilder templateId={template} onFullScreen={setFullScreen} />
      ) : tab === "bank" ? (
        <ResumeBank part="bank" />
      ) : tab === "templates" ? (
        <ResumeBank part="templates" />
      ) : (
        <FilesAndPrompt onFullScreen={setFullScreen} />
      )}
    </main>
  );
}
