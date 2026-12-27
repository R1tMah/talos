import type { CardPart } from "./CardPart";

/** One part of one card renamed; an empty name puts the built-in text back. */
export type CardNameChange = { card: string; part: CardPart; name: string };
