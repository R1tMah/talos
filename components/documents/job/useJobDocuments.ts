"use client";

import { useCallback, useEffect, useState } from "react";
import type { LibraryDocument, OpportunityDocument } from "@/lib/documents/LibraryDocument";
import { loadDocumentLibrary } from "@/lib/documents/loadDocumentLibrary";
import { loadOpportunityDocuments } from "@/lib/documents/loadOpportunityDocuments";
import { useDataChanged } from "@/lib/undo";

export type JobDocuments = {
  /** "loading" only before the first answer: the section shows nothing until it knows the library exists. */
  state: "loading" | "ready" | "unavailable" | "failed";
  links: OpportunityDocument[];
  /** Null while it loads or when its read failed (`libraryFailed`): the links still show. */
  library: LibraryDocument[] | null;
  libraryFailed: boolean;
  reload: () => Promise<void>;
};

/** A job's linked documents and the library to choose from, reloaded after any Undo or Redo. */
export function useJobDocuments(recordId: string): JobDocuments {
  const [state, setState] = useState<JobDocuments["state"]>("loading");
  const [links, setLinks] = useState<OpportunityDocument[]>([]);
  const [library, setLibrary] = useState<LibraryDocument[] | null>(null);
  const [libraryFailed, setLibraryFailed] = useState(false);

  const reload = useCallback(async () => {
    const [l, lib] = await Promise.all([loadOpportunityDocuments(recordId), loadDocumentLibrary()]);
    if (l.status === "unavailable" || lib.status === "unavailable") return setState("unavailable");
    if (l.status !== "ready") return setState("failed");
    setLinks(l.data);
    setState("ready");
    setLibrary(lib.status === "ready" ? lib.data : null);
    setLibraryFailed(lib.status !== "ready");
  }, [recordId]);

  useDataChanged(reload);
  useEffect(() => {
    void reload();
  }, [reload]);

  return { state, links, library, libraryFailed, reload };
}
