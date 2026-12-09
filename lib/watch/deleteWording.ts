import type { WatchKind } from "./types";

// What each kind keeps besides its settings and latest snapshot, so the owner knows what goes.
const ALSO: Partial<Record<WatchKind, string>> = {
  espn_team: "That includes its followed players and saved stats.",
  jobs: "That includes every posting it has seen, so the next one starts fresh.",
  weather: "That includes all of its saved places.",
  calendar: "Your events stay in Google Calendar, and Google stays connected.",
};

/**
 * The question asked before a Watch source is deleted for good. Every kind can be deleted:
 * nothing else points at a source, and any kind can be added again.
 * "Hide instead" is offered while the source is shown, since hiding can be turned back.
 */
export function deleteWording(s: { kind: WatchKind; title: string; enabled: boolean }) {
  return {
    title: `Delete ${s.title} for good?`,
    body: ["This removes it and everything it saved.", ALSO[s.kind], "This can't be undone."].filter(Boolean).join(" "),
    hideInstead: s.enabled,
  };
}
