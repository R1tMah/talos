/**
 * One view of any Chat card, for how it's presented (docs/chat/receipt-contract.md). Built by
 * receiptOf() from the card alone: it never changes what was written, the action ids, or what a
 * pending proposal does.
 *
 * - `state`: `saved` and `undone` are records of a confirmed write; `needs_input` waits on an
 *   answer before anything is written; `confirmation` waits on a yes; `summary` is read-only
 *   data from the database; `error` says nothing (or not everything) was written.
 * - `source`: `model` when what the card offers is a model's reading (the options under "Where
 *   does this go?", an estimate, an end-of-day split). Only those carry TALOS's avatar and
 *   name: everything else is built by code and reads as a record, not a reply.
 * - `open`: still waiting on the user. A closed question collapses to its title.
 * - `estimate`: the values are a model's estimate (to confirm, or confirmed), never exact.
 * - `tab`, `date`, `recordId`, `journalKey`: where the record lives, for receiptHref().
 */
export interface ReceiptView {
  state: "saved" | "undone" | "needs_input" | "confirmation" | "summary" | "error";
  source: "code" | "model";
  title: string;
  value?: string;
  detail?: string;
  estimate?: true;
  open: boolean;
  canUndo: boolean;
  tab?: string;
  date?: string;
  recordId?: string;
  journalKey?: string;
}
