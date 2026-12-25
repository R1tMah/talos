"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import type { ResumeOwner } from "./resumeData";
import { snapshotText } from "./snapshotText";
import { useDataChanged } from "./undo";

/** A resume saved with a job by Copy LaTeX: frozen, read here and never written. */
export interface SavedVersion {
  id: string;
  created: string;
  templateId: string | null;
  selection: Json;
  /** Its readable text (toPlainText of the frozen selection). */
  text: string;
}

/**
 * The job's saved versions, newest first: list_resume_files (which follows a to-apply item to its
 * application and back), keeping rows with a readable snapshot. PDF-only rows are on the job page.
 */
export function useSavedVersions({ kind, id }: ResumeOwner): { data: SavedVersion[] | null; failed: boolean; reload: () => Promise<void> } {
  const [data, setData] = useState<SavedVersion[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const { data: rows, error } = await createClient().rpc("list_resume_files", {
      p_application_id: kind === "application" ? id : null,
      p_reminder_id: kind === "reminder" ? id : null,
    });
    if (error || !rows) return setFailed(true);
    setFailed(false);
    setData(rows.flatMap((r) => {
      const text = snapshotText(r.selection);
      return text === null || r.selection === null ? [] : [{ id: r.id, created: r.created_at, templateId: r.template_id, selection: r.selection, text }];
    }));
  }, [kind, id]);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, failed, reload };
}
