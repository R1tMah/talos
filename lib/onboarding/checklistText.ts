import type { ChecklistItem } from "./types";

/** Each checklist item's label, a line on how, and where to do it in Talos (if anywhere). */
export const checklistText: Record<ChecklistItem, { label: string; hint: string; href?: string }> = {
  home_screen: {
    label: "Add Talos to your Home Screen",
    hint: "iPhone: in Safari, tap ☰ (or •••), then Share, View More, Add to Home Screen. Android: in Chrome, tap ⋮, then Install app. Then open Talos from there.",
  },
  notifications: { label: "Turn on notifications", hint: "For the nudge on days you haven't logged.", href: "/settings/notifications" },
  connector: { label: "Connect Claude or Gemini", hint: "Log and ask about your data by talking to Claude or Gemini. Once added, it works in their phone apps too.", href: "/onboarding/connector" },
  extension: { label: "Add the Chrome extension", hint: "Save job postings to Applications in one click, from the page you're on.", href: "/settings/extension" },
};
