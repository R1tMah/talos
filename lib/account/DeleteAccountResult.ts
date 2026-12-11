export type DeleteAccountStep = "grants" | "files" | "rows" | "auth";

/** What happened, in words the user reads: either all of it, or what's still there. */
export type DeleteAccountResult =
  | { status: "deleted" }
  | { status: "refused"; detail: string }
  | { status: "failed"; step: DeleteAccountStep; detail: string };
