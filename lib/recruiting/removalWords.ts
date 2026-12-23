/**
 * What removing an opportunity asks and does, the same from its row and from its page. Deleting an
 * application leaves the saved role it came from in place, so that role is Saved again.
 */
export function removalWords(o: { organization: string; role: string; applied: boolean; fromSaved: boolean }) {
  const what = `${o.organization} · ${o.role}`;
  if (!o.applied) return { title: "Remove saved role?", confirm: "Remove", body: `${what} leaves your list. Undo brings it back.` };
  return {
    title: "Delete application?",
    confirm: "Delete",
    body: o.fromSaved
      ? `${what} goes back to Saved, as it was before you applied. Undo brings the application back.`
      : `${what} leaves your list. Undo brings it back, with its notes and files.`,
  };
}
