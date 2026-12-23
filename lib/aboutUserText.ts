import { ABOUT_TABS, aboutSections, aboutText, type AboutEdits } from "./about";

/**
 * General as a beta user sees TALOS, for pasting into a planning chat: the owner-only tabs
 * and Watch are left out, and so are the owner's own archived marks, since a planning chat
 * would otherwise take the owner's setup for everyone's.
 */
export function aboutUserText(edits: AboutEdits): string {
  const ownerOnly = new Set(ABOUT_TABS.filter((t) => t.ownerOnly).map((t) => t.key));
  const sections = aboutSections(new Set(), [], edits)
    .filter((s) => s.title !== "Watch tabs")
    .map((s) => ({ ...s, items: s.items.filter((i) => !ownerOnly.has(i.key)) }));
  return [
    "This is TALOS as a beta user sees it. Features only the owner has (Watch, Finances, Learning, Behavioral Mocks, Portfolio and the admin screens) are left out. Where an entry still mentions the owner, that part is the owner's only.",
    aboutText(sections),
  ].join("\n\n");
}
