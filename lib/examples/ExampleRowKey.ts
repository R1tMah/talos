import type { HOME_CARDS } from "../homeCards";
import type { ExampleCard } from "./ExampleCard";

/** The row keys a card can show (lib/homeCards.ts), so an example can't miss one or invent one. */
export type ExampleRowKey<C extends ExampleCard> = Extract<(typeof HOME_CARDS)[number], { key: C }>["rows"][number]["key"];
