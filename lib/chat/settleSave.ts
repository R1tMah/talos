import type { ChatCard } from "@/lib/agent/cards";
import type { Msg } from "@/lib/chatStore";
import type { SaveOutcome } from "./SaveOutcome";

export const UNREACHABLE = "Couldn't reach TALOS, so this isn't confirmed. Try again: it won't save twice.";

const failureText = (c: Extract<ChatCard, { kind: "failed" }>) => c.message ?? c.detail ?? "That didn't save.";

/** What a question is marked when its answer is final but wrote nothing. */
function answered(card: ChatCard): ChatCard {
  switch (card.kind) {
    case "unsure":
      return { ...card, resolved: "picked" };
    case "confirm":
      return { ...card, resolved: "confirmed" };
    case "estimate":
      return { ...card, resolved: card.saving && "values" in card.saving && card.saving.values ? "filled" : "confirmed" };
    case "missing":
      return { ...card, resolved: "filled" };
    case "warning":
    case "eod":
    case "journal_pick":
      return { ...card, resolved: "saved" };
    default:
      return card;
  }
}

/**
 * A save request on question `id` ended (SaveOutcome). One final state, never two:
 *
 * - something written (or a follow-up question): the question is replaced, in place, by the
 *   server's cards, so no "Missing"/"Are you sure?" lingers beside the receipt;
 * - nothing written, retryable: the question stays open with the reason;
 * - nothing written, final (used, expired, refused): it closes, the failure right under it,
 *   without Retry (that would resend the original message);
 * - unreachable: open again, saying it isn't confirmed.
 */
export function settleSave(msgs: Msg[], id: string, outcome: SaveOutcome): Msg[] {
  const i = msgs.findIndex((x) => x.id === id);
  const m = msgs[i];
  const toMsgs = (cards: ChatCard[]): Msg[] =>
    // Ids from the question's, so the page can find (and focus) what replaced it.
    cards.map((card, k) => ({ id: `${id}:${k}`, role: "app", card: card.kind === "failed" ? { ...card, retry: false } : card, ts: Date.now() }));
  if (m?.role !== "app" || !("saving" in m.card)) {
    // The question was dismissed meanwhile: what the server wrote still shows.
    return outcome.type === "answered" && outcome.cards.some((c) => c.kind !== "failed") ? [...msgs, ...toMsgs(outcome.cards)] : msgs;
  }
  const card = m.card;
  const reopen = (error: string, extra: Partial<ChatCard> = {}): Msg[] =>
    msgs.map((x) => (x === m ? { ...m, card: { ...card, ...extra, saving: undefined, error } as ChatCard } : x));

  if (outcome.type === "unreachable" || outcome.cards.length === 0) return reopen(UNREACHABLE);
  const { cards } = outcome;
  if (cards.some((c) => c.kind !== "failed")) return [...msgs.slice(0, i), ...toMsgs(cards), ...msgs.slice(i + 1)];

  const why = failureText(cards[0] as Extract<ChatCard, { kind: "failed" }>);
  if (outcome.retryable) {
    // A journal try the server answered is spent (its id returns that answer): the next is a new one.
    return reopen(why, card.kind === "journal_pick" ? { attempt: (card.attempt ?? 0) + 1, receipt: { ...card.receipt, status: "failed" } } as Partial<ChatCard> : {});
  }
  const closed = { ...answered(card), saving: undefined, error: undefined } as ChatCard;
  return [...msgs.slice(0, i), { ...m, card: closed }, ...toMsgs(cards), ...msgs.slice(i + 1)];
}
