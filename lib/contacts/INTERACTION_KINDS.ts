import type { InteractionKind } from "./Contact";

/** What happened, in picker order, with the word the screens show. Mirrors the migration's check. */
export const INTERACTION_KINDS: readonly { key: InteractionKind; label: string }[] = [
  { key: "message_sent", label: "Message sent" },
  { key: "message_received", label: "Message received" },
  { key: "call", label: "Call" },
  { key: "meeting", label: "Meeting" },
  { key: "coffee_chat", label: "Coffee chat" },
  { key: "other", label: "Other" },
];
