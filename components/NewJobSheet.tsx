"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { appliedStatus } from "@/lib/applicationStatuses";
import type { DuplicateCandidate } from "@/lib/capture/DuplicateCandidate";
import { findCaptureDuplicates, type DuplicateMatch } from "@/lib/capture/findCaptureDuplicates";
import { linkCheck, type LinkCheck } from "@/lib/capture/linkCheck";
import { loadDuplicateCandidates } from "@/lib/capture/loadDuplicateCandidates";
import { newOpportunityOf } from "@/lib/capture/newOpportunityOf";
import { normalizeCapture } from "@/lib/capture/normalizeCapture";
import { logicalToday } from "@/lib/date";
import { jobHref } from "@/lib/jobHref";
import { liveNames } from "@/lib/ownerLists";
import { addOpportunity } from "@/lib/recruiting/addOpportunity";
import { EMPLOYMENT_TYPES } from "@/lib/recruiting/EMPLOYMENT_TYPES";
import { hasResumeTemplates } from "@/lib/recruiting/hasResumeTemplates";
import { leftoverText } from "@/lib/recruiting/leftoverText";
import { tailorHref } from "@/lib/tailorHref";
import { showToast } from "@/lib/undo";
import { useOwnerList } from "@/lib/useOwnerList";
import { createClient } from "@/utils/supabase/client";
import { Sheet } from "./FormSheet";
import styles from "./NewJobSheet.module.css";

type Check = { matches: DuplicateMatch[]; tailor: boolean } | { failed: true; tailor: boolean };

/**
 * Add opportunity: the Applications tab's +. Organization and role are all it needs; a link,
 * and under More details the job description, location, employment type and a note, are
 * optional. Not applied yet, it's a to-apply item, which becomes an application when marked
 * applied; with "Already applied" on, it's an application at once, with its date and status.
 * Before saving it looks for the same link (an exact match) or the same organization and role (a
 * possible one) among live applications and to-apply items, and asks (capture contract §3).
 * A link is checked as soon as it's typed or pasted, before anything else is filled in: how it
 * will be saved, and any job that already has it. Nothing is fetched from the link.
 * Save and tailor shows only once there's a base resume to tailor from.
 */
export function NewJobSheet({ prefill, onClose }: { prefill?: { company?: string; position?: string }; onClose: () => void }) {
  const router = useRouter();
  const { list: statuses } = useOwnerList("status");
  const [company, setCompany] = useState(prefill?.company ?? "");
  const [position, setPosition] = useState(prefill?.position ?? "");
  const [link, setLink] = useState("");
  const [more, setMore] = useState(false);
  const [jd, setJd] = useState("");
  const [location, setLocation] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [notes, setNotes] = useState("");
  const [applied, setApplied] = useState(false);
  const [date, setDate] = useState(logicalToday);
  // Until picked, the owner's name for Applied, once their list has loaded.
  const [picked, setStatus] = useState<string | null>(null);
  const status = picked ?? appliedStatus(statuses);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; open?: string } | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [canTailor, setCanTailor] = useState(false);
  const checkHead = useRef<HTMLParagraphElement>(null);
  // Read once, when a link is first typed; the save reads them again, fresh.
  const candidates = useRef<Promise<DuplicateCandidate[] | null> | null>(null);
  const [linkState, setLinkState] = useState<LinkCheck>({ state: "empty" });

  useEffect(() => {
    if (!link.trim()) return setLinkState({ state: "empty" });
    let live = true;
    const t = setTimeout(async () => {
      candidates.current ??= loadDuplicateCandidates(createClient());
      const rows = await candidates.current;
      if (live) setLinkState(linkCheck(link, rows));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [link]);

  useEffect(() => {
    let live = true;
    hasResumeTemplates().then((has) => live && setCanTailor(has));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (check) checkHead.current?.focus();
  }, [check]);

  // What the duplicate check looked at changed: its answer, and any error, no longer apply.
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setCheck(null);
    setError(null);
  };

  const save = async (tailor: boolean, anyway = false) => {
    if (busy) return;
    const n = normalizeCapture({ employer: company, role: position, url: link, description: jd, location, employmentType }, "manual");
    if (!n.ok) return setError({ text: n.error });
    if (applied && !date) return setError({ text: "Date applied is required." });
    const capture = n.capture;
    setError(null);
    setBusy(true);

    if (!anyway) {
      const rows = await loadDuplicateCandidates(createClient());
      const matches = rows && findCaptureDuplicates(capture, rows);
      if (!matches || matches.length) {
        setBusy(false);
        return setCheck(matches ? { matches, tailor } : { failed: true, tailor });
      }
    }

    const r = await addOpportunity(newOpportunityOf(capture, { applied, date: applied ? date : logicalToday(), status, notes }));
    setBusy(false);
    if (r.status === "saved") {
      onClose();
      if (r.leftovers.length) {
        showToast({
          text: leftoverText(`${company.trim()} ${position.trim()}`, r.leftovers),
          tone: "error",
          action: { label: "Open", run: () => router.push(jobHref(r)) },
        });
      }
      if (tailor) router.push(tailorHref(r));
      return;
    }
    setCheck(null);
    if (r.status === "conflict") {
      return setError({
        text: `${company.trim()} ${position.trim()} is already on your to-apply list.`,
        open: r.existingId ? (tailor ? tailorHref({ kind: "reminder", id: r.existingId }) : jobHref({ kind: "reminder", id: r.existingId })) : undefined,
      });
    }
    setError({ text: r.status === "invalid" ? r.detail : "Couldn't save. Try again." });
  };

  // add_job refuses a second open to-apply item with the same name, so Save anyway can't help.
  const onToApplyList = !!check && "matches" in check && !applied && check.matches.some((m) => m.kind === "reminder" && m.sameName);
  const options = liveNames(statuses);
  return (
    <Sheet title="Add opportunity" onClose={onClose}>
      {/* noValidate: captureLink, not the browser, checks the link, so a bare "jobs.example.com/…" is fine. */}
      <form noValidate onSubmit={(e) => (e.preventDefault(), save(false))}>
        <div className="form">
          <label className="field full">
            <span className="label">Organization</span>
            <input className="input" placeholder="Company, employer or school" value={company} onChange={(e) => edit(setCompany)(e.target.value)} autoFocus={!company} />
          </label>
          <label className="field full">
            <span className="label">Role</span>
            <input className="input" placeholder="Job title" value={position} onChange={(e) => edit(setPosition)(e.target.value)} autoFocus={!!company && !position} />
          </label>
          <label className="field full">
            <span className="label">Link</span>
            <input className="input" type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" placeholder="Optional. Paste the posting’s address" value={link} onChange={(e) => edit(setLink)(e.target.value)} />
            {linkState.state === "ok" && linkState.changed && !linkState.matches.length && (
              <span className={`faint ${styles.linkNote}`}>Saved as {linkState.url}</span>
            )}
          </label>
          {linkState.state === "ok" && linkState.matches.length > 0 && !check && (
            <div role="status" className={`field full ${styles.check} ${styles.linkCheck}`}>
              <p className={styles.checkHead}>You already have a job with this link.</p>
              <ul className={styles.matches}>
                {linkState.matches.slice(0, 3).map((m) => (
                  <li key={m.id}>
                    <span className={styles.matchName}>
                      {m.company} · {m.position}
                    </span>
                    <span className="muted">{m.kind === "application" ? "Applied" : "To apply"}</span>
                    <Link href={jobHref(m)} onClick={onClose}>
                      Open it
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="field full">
            <button type="button" className={`btn btn-sm btn-ghost ${styles.more}`} aria-expanded={more} aria-controls="new-job-more" onClick={() => setMore(!more)}>
              <span aria-hidden className={styles.chevron}>›</span> More details
            </button>
          </div>
          {more && (
            <div id="new-job-more" className={`field full ${styles.moreFields}`}>
              <div className="form">
                <label className="field full">
                  <span className="label">Job description</span>
                  <textarea className="input" placeholder="Paste the posting (optional; you can add it later)" value={jd} onChange={(e) => setJd(e.target.value)} />
                </label>
                <label className="field">
                  <span className="label">Location</span>
                  <input className="input" placeholder="City, or Remote" maxLength={200} value={location} onChange={(e) => setLocation(e.target.value)} />
                </label>
                <label className="field">
                  <span className="label">Employment type</span>
                  <input className="input" list="employment-types" placeholder="e.g. Full-time" maxLength={100} value={employmentType} onChange={(e) => setEmploymentType(e.target.value)} />
                  <datalist id="employment-types">
                    {EMPLOYMENT_TYPES.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </label>
                <label className="field full">
                  <span className="label">Notes</span>
                  <textarea className="input" placeholder="Optional. Saved as a note on this opportunity." value={notes} onChange={(e) => setNotes(e.target.value)} />
                </label>
              </div>
            </div>
          )}
          <label className="field full">
            <span className="label">Already applied</span>
            <span className="toggle">
              <span className="muted">{applied ? "Yes: log it as an application" : "No: save it to apply to"}</span>
              <button type="button" role="switch" className="switch" aria-checked={applied} aria-label="Already applied" onClick={() => edit(setApplied)(!applied)} />
            </span>
          </label>
          {applied && (
            <>
              <label className="field">
                <span className="label">Date applied</span>
                <input className="input num" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label className="field">
                <span className="label">Status</span>
                <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
                  {(options.includes(status) ? options : [status, ...options]).map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
        {error && (
          <p role="alert" className={styles.error}>
            {error.text}{" "}
            {error.open && (
              <Link href={error.open} onClick={onClose}>
                Open it
              </Link>
            )}
          </p>
        )}
        {check && (
          <div role="alert" className={styles.check}>
            {"failed" in check ? (
              <p ref={checkHead} tabIndex={-1} className={styles.checkHead}>
                Couldn&rsquo;t check whether you already have this.
              </p>
            ) : (
              <>
                <p ref={checkHead} tabIndex={-1} className={styles.checkHead}>
                  {onToApplyList
                    ? "This is already on your to-apply list."
                    : check.matches[0]?.strength === "exact"
                      ? "You already have a job with this link."
                      : "You may already have this."}
                </p>
                <ul className={styles.matches}>
                  {check.matches.slice(0, 3).map((m) => (
                    <li key={m.id}>
                      <span className={styles.matchName}>
                        {m.company} · {m.position}
                      </span>
                      <span className="muted">
                        {m.kind === "application" ? "Applied" : "To apply"}
                        {m.sameLink ? " · same link" : " · same organization and role"}
                      </span>
                      <Link href={jobHref(m)} onClick={onClose}>
                        Open it
                      </Link>
                    </li>
                  ))}
                </ul>
                {check.matches.length > 3 && <p className="muted">And {check.matches.length - 3} more.</p>}
                {onToApplyList && <p className="muted">Open it, or turn on Already applied to log it as an application.</p>}
              </>
            )}
            <div className={styles.checkActions}>
              {"failed" in check && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => save(check.tailor)}>
                  Try again
                </button>
              )}
              {!onToApplyList && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => save(check.tailor, true)}>
                  {busy ? "Saving…" : "Save anyway"}
                </button>
              )}
              <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setCheck(null)}>
                Back
              </button>
            </div>
          </div>
        )}
        {!check && (
          <div className="sheet-actions">
            {canTailor && (
              <button type="button" className="btn" disabled={busy} onClick={() => save(true)}>
                Save and tailor
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        )}
      </form>
    </Sheet>
  );
}
