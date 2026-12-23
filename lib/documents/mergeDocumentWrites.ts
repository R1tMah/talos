// No "use client": pure, so it's unit tested.

import type { DocumentWriteSaved } from "./parseDocumentWrite";

/**
 * Several saved writes made for one tap (link the new version, then unlink the old) as one,
 * so announceDocumentWrite gives them a single Undo that reverts them all, newest first.
 * The row and ids are the first write's: the one the tap was about.
 */
export function mergeDocumentWrites(first: DocumentWriteSaved, ...rest: DocumentWriteSaved[]): DocumentWriteSaved {
  const actionIds = [first, ...rest].flatMap((w) => w.actionIds);
  return { ...first, actionIds, actionId: actionIds[actionIds.length - 1] ?? null };
}
