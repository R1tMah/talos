"use client";

import { NotepadScreen } from "@/components/Notepad";

/** AI-Assisted: summaries of mock AI-assisted coding rounds, pasted in afterwards. */
export function AiAssistedScreen({ back = "/tabs" }: { back?: string }) {
  return <NotepadScreen kind="aiassisted" title="AI-Assisted" back={back} />;
}
