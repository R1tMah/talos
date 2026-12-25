"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { useJobTarget } from "@/lib/resumeData";
import { createClient } from "@/utils/supabase/client";
import { JobAttachmentsSection } from "./JobAttachments";
import { JobDescriptionSection } from "./JobDescription";
import { ResumeFilesSection } from "./ResumeFiles";
import s from "./resume.module.css";

/** The application a callback is tied to: its id, null for none, undefined while loading. */
function useCallbackApplication(callbackId: string) {
  const [appId, setAppId] = useState<string | null | "failed" | undefined>(undefined);
  const reload = useCallback(() => {
    createClient().from("callbacks").select("application_id").eq("id", callbackId).maybeSingle()
      .then(({ data, error }) => setAppId(error ? "failed" : (data?.application_id ?? null)));
  }, [callbackId]);
  useEffect(reload, [reload]);
  return { appId, reload };
}

/**
 * The job description, resume files and attachments of one application, read-only, with a link to
 * edit them. `folded` (the callback screen) makes each a closed row with its summary.
 */
export function ApplicationJobPanel({ applicationId, link = true, folded = false }: { applicationId: string; link?: boolean; folded?: boolean }) {
  const { data, state } = useJobTarget("application", applicationId);
  if (state === "missing") return <p className={s.note}>The application was deleted.</p>;
  if (state === "failed") return <p className={s.error}>Failed to load.</p>;
  if (!data) return <p className={s.note}>Loading…</p>;
  return (
    <div className={s.section}>
      <JobDescriptionSection target={data} folded={folded} />
      <ResumeFilesSection owner={{ kind: "application", id: applicationId }} readOnly folded={folded} />
      <JobAttachmentsSection owner={{ kind: "application", id: applicationId }} readOnly folded={folded} />
      {link && (
        <Link href={`/tabs/applications/${applicationId}`} className="btn btn-sm" style={{ alignSelf: "flex-start" }}>
          Open application
        </Link>
      )}
    </div>
  );
}

/**
 * The callback screen's Job description and Resume rows. `inline` shows them in place, as folds;
 * `button` is a "Job" button that opens them in a sheet (for the full-screen debrief).
 * Callbacks not tied to an application show nothing.
 */
export function CallbackJob({ callbackId, variant }: { callbackId: string; variant: "inline" | "button" }) {
  const { appId, reload } = useCallbackApplication(callbackId);
  const [open, setOpen] = useState(false);
  // A failed read isn't "not tied to an application": say so, or the Job rows just vanish.
  if (appId === "failed") return <LoadFailed onRetry={reload} />;
  if (!appId) return null;
  if (variant === "inline") return <ApplicationJobPanel applicationId={appId} folded />;
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        Job
      </button>
      {open && (
        <Sheet title="Job description and resume" onClose={() => setOpen(false)}>
          {/* No link away from here: the debrief under this sheet saves on Done, not on navigation. */}
          <ApplicationJobPanel applicationId={appId} link={false} />
        </Sheet>
      )}
    </>
  );
}
