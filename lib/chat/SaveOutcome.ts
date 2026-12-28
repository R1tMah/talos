import type { ChatCard } from "@/lib/agent/cards";

/**
 * How a save request ended. `answered`: the server's cards; `retryable` when nothing was written
 * and the same question can be answered again. `unreachable`: no answer at all, so whether it
 * saved isn't known (trying again is safe: the same request replays, it doesn't write twice).
 */
export type SaveOutcome = { type: "answered"; cards: ChatCard[]; retryable?: boolean } | { type: "unreachable" };
