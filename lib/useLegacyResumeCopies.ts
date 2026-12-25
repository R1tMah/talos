"use client";

import { useCallback, useEffect, useState } from "react";
import type { LegacyDocumentFile } from "./documents/LibraryDocument";
import { loadLegacyDocumentFiles } from "./documents/loadLegacyDocumentFiles";
import { useDataChanged } from "./undo";

/**
 * The job page's resume PDFs as 9C sees them (list_legacy_document_files), by row id: what
 * "Add to Documents" copies, and whether a copy is already in the library. Null until read, or
 * when the library isn't on this database (then the button doesn't show).
 */
export function useLegacyResumeCopies(): { byId: Map<string, LegacyDocumentFile> | null; reload: () => Promise<void> } {
  const [byId, setById] = useState<Map<string, LegacyDocumentFile> | null>(null);
  const reload = useCallback(async () => {
    const res = await loadLegacyDocumentFiles();
    if (res.status !== "ready") return setById(null);
    setById(new Map(res.data.filter((f) => f.sourceTable === "application_resumes").map((f) => [f.sourceId, f])));
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { byId, reload };
}
