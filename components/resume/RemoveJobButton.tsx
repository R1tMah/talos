"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { applicationsApi } from "@/lib/applicationsData";
import { removalWords } from "@/lib/recruiting/removalWords";
import { remindersApi } from "@/lib/remindersData";
import type { JobTarget } from "@/lib/resumeData";
import { showToast } from "@/lib/undo";

/** Delete an application, or remove a saved role, after asking. Undo brings it back. `fromSaved`: it began as a saved role. */
export function RemoveJobButton({ job, fromSaved }: { job: JobTarget; fromSaved: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const app = job.kind === "application";
  const w = removalWords({ organization: job.company, role: job.position, applied: app, fromSaved });
  return (
    <>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <button type="button" className="btn btn-sm btn-ghost" style={{ color: "var(--danger)" }} onClick={() => setAsking(true)}>
          {app ? "Delete application" : "Remove from saved"}
        </button>
      </div>
      {asking && (
        <ConfirmSheet
          title={w.title}
          confirmLabel={w.confirm}
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            const r = app ? await applicationsApi.remove(job.id) : await remindersApi.dismiss(job.id);
            if (r.status !== "saved") return showToast({ text: "Failed", tone: "error" });
            router.push("/tabs/applications");
          }}
        >
          {w.body}
        </ConfirmSheet>
      )}
    </>
  );
}
