"use client";

import { PROMPT_NOTE, STARTER_PROMPT } from "@/lib/resume";
import { resumeApi } from "@/lib/resumeData";
import { TextEditor } from "./TextEditor";

/**
 * The Copy as prompt wording, for every job: Resume › Files & prompt opens it, and so does
 * Edit prompt beside Copy as prompt. Saves on Done (and when the app goes to the background),
 * with Undo; Reset puts back the starter wording.
 */
export function PromptEditor({ initial, onDone }: { initial: string; onDone: () => void }) {
  return (
    <TextEditor
      title="Prompt wording"
      initial={initial}
      placeholder="Wording for Copy as prompt"
      // Saving the starter wording unchanged keeps following it (stored as none).
      save={(t) => resumeApi.setPrompt(t === STARTER_PROMPT ? "" : t)}
      onDone={onDone}
      note={PROMPT_NOTE}
      left={(set) => (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => set(STARTER_PROMPT)}>
          Reset
        </button>
      )}
    />
  );
}
