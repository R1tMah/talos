import type { ChatCard, ChatResponse, ConfirmResponse } from "@/lib/agent/cards";
import { chatStore } from "@/lib/chatStore";
import { postJson } from "./postJson";
import type { SaveOutcome } from "./SaveOutcome";
import { settleSave } from "./settleSave";

const inFlight = new Set<string>();
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
// About half a minute of tries before saying it isn't confirmed: past a blip, short of a wait.
const TRIES = 12;
const GAP_MS = 2500;

/** The proposal sent until the server answers; the same id again replays, never writes twice. */
async function confirmProposal(proposalId: string, values?: Record<string, unknown>): Promise<SaveOutcome> {
  for (let i = 0; i < TRIES; i++) {
    const res = await postJson<ConfirmResponse>("/api/confirm", { proposalId, values });
    if (res && res.status !== "working") return { type: "answered", cards: res.cards, retryable: !!res.retryable };
    await pause(GAP_MS);
  }
  return { type: "unreachable" };
}

/**
 * The message sent again with its journal. The id stays the same until the server answers, so
 * a lost response is fetched (GET), not saved a second time; a request that never arrived is
 * sent again under the same id.
 */
async function saveJournal(text: string, clientMsgId: string, journal: string, journalDate: string): Promise<SaveOutcome> {
  const body = { text, clientMsgId, journal, journalDate };
  let res = await postJson<ChatResponse>("/api/chat", body);
  for (let i = 0; !res && i < TRIES; i++) {
    await pause(GAP_MS);
    const r = await fetch(`/api/chat?clientMsgId=${encodeURIComponent(clientMsgId)}`)
      .then((x) => (x.ok ? (x.json() as Promise<{ status: string } & Partial<ChatResponse>>) : null))
      .catch(() => null);
    if (r?.status === "done" && r.cards?.length) res = { cards: r.cards };
    else if (r?.status === "failed") res = { cards: [{ kind: "failed" }] };
    else if (r?.status === "unknown") res = await postJson<ChatResponse>("/api/chat", body);
  }
  return res?.cards?.length ? { type: "answered", cards: res.cards, retryable: true } : { type: "unreachable" };
}

/**
 * Sends the request a card is saving (SaveState.saving) and settles the card with the answer
 * (settleSave). Started by a tap, or on load for a card a reload left saving. Once per card at a
 * time. Gives back the server's cards, or null when there was no answer (or nothing to send).
 */
export async function runSave(id: string): Promise<ChatCard[] | null> {
  if (inFlight.has(id)) return null;
  const msgs = chatStore.msgs();
  const i = msgs.findIndex((m) => m.id === id);
  const m = msgs[i];
  if (m?.role !== "app" || !("saving" in m.card) || !m.card.saving) return null;
  const request = m.card.saving;
  inFlight.add(id);
  try {
    let outcome: SaveOutcome;
    if ("proposalId" in request) {
      outcome = await confirmProposal(request.proposalId, request.values);
    } else {
      // The words are the message the card answers: the last one sent before it.
      const prompt = msgs.slice(0, i).findLast((x) => x.role === "user");
      const card = m.card as Extract<ChatCard, { kind: "journal_pick" }>;
      outcome = prompt?.role === "user"
        ? await saveJournal(prompt.text, `${id}:journal:${card.attempt ?? 0}`, request.journal, card.receipt.date)
        : { type: "answered", cards: [{ kind: "failed" }] };
    }
    chatStore.setMsgs((xs) => settleSave(xs, id, outcome));
    return outcome.type === "answered" ? outcome.cards : null;
  } finally {
    inFlight.delete(id);
  }
}
