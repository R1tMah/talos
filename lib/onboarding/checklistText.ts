import type { ChecklistItem } from "./types";

/** Each checklist item's label, a line on how, and where to do it in Talos (if anywhere). */
export const checklistText: Record<ChecklistItem, { label: string; hint: string; href?: string }> = {
  home_screen: {
    label: "Add Talos to your Home Screen",
    hint: "iPhone: in Safari, tap ☰ (or •••), then Share, View More, Add to Home Screen. Android: in Chrome, tap ⋮, then Install app. Then open Talos from there.",
  },
  notifications: { label: "Turn on notifications", hint: "For the nudge on days you haven't logged.", href: "/settings/notifications" },
  // No longer checklist steps (checklistItems), but saved ticks still name them.
  connector: { label: "Log from Claude or Gemini", hint: "Log and ask about your data by talking to Claude or Gemini.", href: "/settings/integrations/claude" },
  extension: { label: "Chrome add-on for job applications", hint: "Save job postings to Applications in one click, from the page you're on.", href: "/settings/extension" },
};
