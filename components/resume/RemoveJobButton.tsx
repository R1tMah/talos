"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { applicationsApi } from "@/lib/applicationsData";
import { remindersApi } from "@/lib/remindersData";
import type { JobTarget } from "@/lib/resumeData";
import { showToast } from "@/lib/undo";

/** Delete an application, or remove a saved role, after asking. Undo brings it back. */
export function RemoveJobButton({ job }: { job: JobTarget }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const app = job.kind === "application";
  const what = `${job.company} · ${job.position}`;
  return (
    <>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <button type="button" className="btn btn-sm btn-ghost" style={{ color: "var(--danger)" }} onClick={() => setAsking(true)}>
          {app ? "Delete application" : "Remove from saved"}
        </button>
      </div>
      {asking && (
        <ConfirmSheet
          title={app ? "Delete application?" : "Remove from saved?"}
          confirmLabel={app ? "Delete" : "Remove"}
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            const r = app ? await applicationsApi.remove(job.id) : await remindersApi.dismiss(job.id);
            if (r.status !== "saved") return showToast({ text: "Failed", tone: "error" });
            router.push("/tabs/applications");
          }}
        >
          {what} comes off your list, with its files and notes kept. Undo brings it back.
        </ConfirmSheet>
      )}
    </>
  );
}
