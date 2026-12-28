/**
 * Where a Chat card stands (11C), from the card alone (lifecycleOf):
 *
 * - `pending`: a question waiting on the user; nothing written.
 * - `saving`: the user answered and the request is out; nothing is shown as saved yet.
 * - `retry`: the last try didn't save (refused value, network); still open, with why.
 * - `saved` / `undone`: the server confirmed the write / it was undone since.
 * - `answered`: a question closed by an answer; what it led to is the card after it.
 * - `cancelled`: closed without writing (Cancel, Edit, Skip, Stop).
 * - `failed`: an error line.
 * - `info`: read-only data or a pointer elsewhere; nothing to answer.
 */
export type Lifecycle = "pending" | "saving" | "retry" | "saved" | "undone" | "answered" | "cancelled" | "failed" | "info";
