import type { ChatCard } from "./cards";
import type { JournalRoute } from "./journalRoute";
import { commitCard, type Propose } from "./run";
import type { Ctx } from "./tools/Ctx";

/**
 * A routed journal entry's cards. A save goes through the same commit as every Chat write (archived
 * tabs refused, sealed for private journals, Undo logged). A question stores nothing: no proposal,
 * so no copy of the words waits on the server; the client holds the message and sends it again.
 * Either way /api/chat is told the words, to keep them out of Chat history.
 */
export async function journalCards(route: JournalRoute, ctx: Ctx, propose: Propose): Promise<ChatCard[]> {
  if (route.kind === "failed") return [{ kind: "failed", detail: route.detail }];
  ctx.onJournalText?.(route.body);
  if (route.kind === "ask") {
    return [{
      kind: "journal_pick",
      receipt: { status: "needs_category", destination: null, date: route.date, actionId: null, noteId: null },
      options: route.options.map((d) => ({ key: d.key, label: d.label })),
    }];
  }
  const d = route.destination;
  return commitCard("add_note", {
    kind: d.kind, date: route.date, body: route.body,
    ...(d.journalId ? { journal_id: d.journalId, journal_name: d.receiptLabel } : {}),
  }, ctx, propose);
}
