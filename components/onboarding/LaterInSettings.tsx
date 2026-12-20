"use client";

import { useAiOff } from "@/lib/ai/useAiOff";

/**
 * The one quiet line under the end of onboarding that says the optional extras exist, without
 * offering them as a step. Claude and Gemini are named only once AI is known to be on: the
 * connector refuses an account whose AI is off.
 */
export function LaterInSettings() {
  const aiOn = useAiOff() === false;
  return (
    <p className="ob-note ob-later">
      {aiOn
        ? "You can connect Claude or Gemini, or add the Chrome add-on for job applications, any time in Settings › Integrations."
        : "You can add the Chrome add-on for job applications any time in Settings › Integrations."}
    </p>
  );
}
