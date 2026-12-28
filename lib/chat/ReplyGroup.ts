/**
 * A piece of one reply in Chat: consecutive saved (or undone) receipts as one tight list, or a
 * single other card. `talos`: this card carries TALOS's avatar and name, the first card of the
 * reply that offers a model's reading (ReceiptView.source).
 */
export type ReplyGroup<T> = { type: "receipts"; items: T[] } | { type: "card"; item: T; talos: boolean };
