"use client";

import { NotepadScreen } from "@/components/Notepad";

/** System Design: summaries of mock system design rounds. */
export function SystemDesignScreen({ back = "/tabs" }: { back?: string }) {
  return <NotepadScreen kind="sysdesign" title="System Design" back={back} />;
}
