"use client";

import { IconPlus } from "@/components/Icons";
import { SectionTitle } from "@/components/ui";
import s from "./overview.module.css";

/**
 * What to do first, for each part with nothing in it yet: each says what the part is for and
 * opens the same sheet as its own screen. Nothing shows once every part has something.
 */
export function OverviewStart({ noOpportunities, noDocuments, noEvents, onAdd, onUpload, onLog }: {
  noOpportunities: boolean;
  noDocuments: boolean;
  noEvents: boolean;
  onAdd: () => void;
  onUpload: () => void;
  onLog: () => void;
}) {
  if (!noOpportunities && !noDocuments && !noEvents) return null;
  return (
    <section className={s.section} aria-label="Start here">
      <SectionTitle>Start here</SectionTitle>
      <div className={`card ${s.list}`}>
        {noOpportunities && (
          <div className={s.start}>
            <p className="cell-main">Save your first opportunity</p>
            <p className={s.note}>A role you&rsquo;re considering. Its organization and role are all it needs; mark it applied when you send your application.</p>
            <button type="button" className="btn btn-primary" onClick={onAdd}><IconPlus size={14} /> Add opportunity</button>
          </div>
        )}
        {noDocuments && (
          <div className={s.start}>
            <p className="cell-main">Upload a resume</p>
            <p className={s.note}>Keep the resumes, cover letters and other files you send in one place, each with its versions.</p>
            <button type="button" className="btn" onClick={onUpload}>Upload document</button>
          </div>
        )}
        {noEvents && (
          <div className={s.start}>
            <p className="cell-main">Log an interview</p>
            <p className={s.note}>A recruiter call, assessment or interview, scheduled ahead or already held.</p>
            <button type="button" className="btn" onClick={onLog}>Log an event</button>
          </div>
        )}
      </div>
    </section>
  );
}
