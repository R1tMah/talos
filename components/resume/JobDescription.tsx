"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Disclosure } from "@/components/Disclosure";
import { FullScreenEditor } from "@/components/Editor";
import { IconText } from "@/components/Icons";
import { fmtDay, toISO } from "@/lib/date";
import { firstLine } from "@/lib/jobFolds/firstLine";
import { resumeApi, type JobTarget } from "@/lib/resumeData";
import s from "./resume.module.css";

/**
 * Text shown as typed (line breaks kept), collapsed after 6 lines with "Show all".
 * Always rendered as text, never HTML.
 */
export function ClampedText({ text, onTap }: { text: string; onTap?: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [text, open]);

  const body = (
    <p ref={ref} className={`${s.clamp}${open ? "" : ` ${s.clamped}`}`}>
      {text}
    </p>
  );
  return (
    <>
      {onTap ? (
        <button type="button" className={s.tapText} onClick={onTap} aria-label="Edit job description">
          {body}
        </button>
      ) : (
        body
      )}
      {(long || open) && (
        <div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen((o) => !o)}>
            {open ? "Show less" : "Show all"}
          </button>
        </div>
      )}
    </>
  );
}

/**
 * The job description, full screen, saved exactly as typed. Edits stay local while typing
 * and save on Done or when the app goes to the background (the callback debrief's pattern).
 */
export function JobDescriptionEditor({ target, onDone }: { target: JobTarget; onDone: () => void }) {
  const [text, setText] = useState(target.jobDescription);
  const [error, setError] = useState<string | null>(null);
  const saved = useRef(target.jobDescription);

  const save = useCallback(async () => {
    if (text === saved.current) return true;
    const res = await resumeApi.setJobDescription(target, text);
    if (res.status !== "saved") {
      setError(res.status === "invalid" ? res.detail : "Failed");
      return false;
    }
    saved.current = text;
    setError(null);
    return true;
  }, [target, text]);

  // iOS fires visibilitychange when switching apps or locking the phone.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && save();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [save]);

  return (
    <FullScreenEditor
      title={`${target.company}, job description`}
      value={text}
      placeholder="Paste the job description"
      onChange={setText}
      // Stay in the editor if the save failed, so nothing typed is lost.
      onDone={async () => (await save()) && onDone()}
      right={error ? <span title={error} style={{ color: "var(--danger)", fontSize: "var(--t-sm)", alignSelf: "center" }}>Failed</span> : undefined}
    />
  );
}

/** "Updated Nov 3" */
const updated = (iso: string | null) => (iso ? `Updated ${fmtDay(toISO(new Date(iso)))}` : null);

/**
 * The Job description row: the saved text (collapsed after 6 lines) or a prompt to paste
 * one. Tapping it opens the editor, unless `readOnly` (the callback screen's sheet). `folded`
 * puts it in a Disclosure (the job page) whose closed row shows the posting's first line.
 */
export function JobDescriptionSection({ target, onEdit, folded = false }: { target: JobTarget; onEdit?: () => void; folded?: boolean }) {
  const has = target.jobDescription.trim() !== "";
  const when = updated(target.jobDescriptionUpdatedAt);
  if (folded) {
    return (
      <Disclosure icon={<IconText size={18} />} title="Job description" label="Job description" summary={has ? firstLine(target.jobDescription) : "None saved"}>
        {has && <ClampedText text={target.jobDescription} onTap={onEdit} />}
        {!has && !onEdit && <p className={s.note}>Add it on the application.</p>}
        {onEdit && (
          <div className={s.actions}>
            <button type="button" className="btn btn-sm" onClick={onEdit}>
              {has ? "Edit" : "Paste"}
            </button>
            {has ? when && <span className={s.meta}>{when}</span> : <span className={s.meta}>Save the posting before it disappears</span>}
          </div>
        )}
      </Disclosure>
    );
  }
  return (
    <section className={`card pad ${s.section}`} aria-label="Job description">
      <div className={s.head}>
        <span className="label">Job description</span>
        {onEdit && (
          <button type="button" className="btn btn-sm" onClick={onEdit}>
            {has ? "Edit" : "Paste"}
          </button>
        )}
      </div>
      {has ? (
        <>
          <ClampedText text={target.jobDescription} onTap={onEdit} />
          {when && <span className={s.meta}>{when}</span>}
        </>
      ) : (
        <p className={s.note}>{onEdit ? "None saved yet. Paste the posting before it disappears." : "None saved."}</p>
      )}
    </section>
  );
}
