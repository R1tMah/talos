"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { appliedStatus } from "@/lib/applicationStatuses";
import { logicalToday } from "@/lib/date";
import { jobHref } from "@/lib/jobHref";
import { jobLink } from "@/lib/jobLink";
import { jobsApi } from "@/lib/jobsApi";
import { liveNames } from "@/lib/ownerLists";
import { tailorHref } from "@/lib/tailorHref";
import { useOwnerList } from "@/lib/useOwnerList";
import { Sheet } from "./FormSheet";

/**
 * The Applications tab's +: a role in one sheet (company, position, link, the pasted job
 * description), then Save and tailor (straight to its Tailor resume screen) or Save. Not
 * applied yet, it's a to-apply item, which becomes an application when marked applied; with
 * "Already applied" on, it's an application at once, with its date and status.
 */
export function NewJobSheet({ prefill, onClose }: { prefill?: { company?: string; position?: string }; onClose: () => void }) {
  const router = useRouter();
  const { list: statuses } = useOwnerList("status");
  const [company, setCompany] = useState(prefill?.company ?? "");
  const [position, setPosition] = useState(prefill?.position ?? "");
  const [link, setLink] = useState("");
  const [jd, setJd] = useState("");
  const [applied, setApplied] = useState(false);
  const [date, setDate] = useState(logicalToday);
  // Until picked, the owner's name for Applied, once their list has loaded.
  const [picked, setStatus] = useState<string | null>(null);
  const status = picked ?? appliedStatus(statuses);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; open?: string } | null>(null);

  const save = async (tailor: boolean) => {
    if (busy) return;
    if (!company.trim()) return setError({ text: "Company is required." });
    if (!position.trim()) return setError({ text: "Position is required." });
    if (applied && !date) return setError({ text: "Date is required." });
    const url = jobLink(link);
    if ("error" in url) return setError({ text: url.error });
    setError(null);
    setBusy(true);
    const r = await jobsApi.add({
      company: company.trim(), position: position.trim(), link: url.url, jobDescription: jd,
      date: applied ? date : logicalToday(), applied, status,
    });
    setBusy(false);
    if (r.status === "saved") {
      onClose();
      if (tailor) router.push(tailorHref(r));
      return;
    }
    if (r.status === "conflict") {
      return setError({
        text: `${company.trim()} ${position.trim()} is already on your to-apply list.`,
        open: r.existingId ? (tailor ? tailorHref({ kind: "reminder", id: r.existingId }) : jobHref({ kind: "reminder", id: r.existingId })) : undefined,
      });
    }
    setError({ text: r.status === "invalid" ? r.detail : "Failed. Try again." });
  };

  const options = liveNames(statuses);
  return (
    <Sheet title="New role" onClose={onClose}>
      <form onSubmit={(e) => (e.preventDefault(), save(true))}>
        <div className="form">
          <label className="field">
            <span className="label">Company</span>
            <input className="input" value={company} onChange={(e) => setCompany(e.target.value)} autoFocus={!company} />
          </label>
          <label className="field">
            <span className="label">Position</span>
            <input className="input" value={position} onChange={(e) => setPosition(e.target.value)} />
          </label>
          <label className="field full">
            <span className="label">Link</span>
            <input className="input" type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" placeholder="Optional" value={link} onChange={(e) => setLink(e.target.value)} />
          </label>
          <label className="field full">
            <span className="label">Job description</span>
            <textarea className="input" placeholder="Paste the posting (optional; you can add it later)" value={jd} onChange={(e) => setJd(e.target.value)} />
          </label>
          <label className="field full">
            <span className="label">Already applied</span>
            <span className="toggle">
              <span className="muted">{applied ? "Yes: log it as an application" : "No: save it to apply to"}</span>
              <button type="button" role="switch" className="switch" aria-checked={applied} aria-label="Already applied" onClick={() => setApplied(!applied)} />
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
          <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>
            {error.text}{" "}
            {error.open && (
              <Link href={error.open} onClick={onClose}>
                Open it
              </Link>
            )}
          </p>
        )}
        <div className="sheet-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => save(false)}>
            Save
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save and tailor"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
