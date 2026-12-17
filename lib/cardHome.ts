import { groupableCard } from "./groupableCards";

/** Cards that start in Once in a while are marked `once` in lib/groupableCards.ts. Everything else, and every custom group, starts on the Dashboard. */
export const cardHome = (id: string): "main" | "once" => (groupableCard(id)?.once ? "once" : "main");
