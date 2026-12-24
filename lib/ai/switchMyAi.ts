import { showToast } from "@/lib/undo";
import { setMyAi } from "./setMyAi";

/**
 * Turns this user's AI on or off and says so with Undo, then Redo, as the bar does after a save.
 * The shared Undo can't revert it (settings changes are logged without a row id), so each step
 * flips it back through set_my_ai, which logs that too.
 */
export async function switchMyAi(on: boolean, kind: "saved" | "undid" | "redid" = "saved"): Promise<boolean> {
  if (!(await setMyAi(on))) {
    showToast({ text: `Couldn't turn AI ${on ? "on" : "off"}. Try again.`, tone: "error" });
    return false;
  }
  const state = on ? "AI on" : "AI off";
  showToast({
    text: kind === "undid" ? `Undid: ${state}` : kind === "redid" ? `Redid: ${state}` : state,
    action: kind === "undid"
      ? { label: "Redo", run: () => void switchMyAi(!on, "redid") }
      : { label: "Undo", run: () => void switchMyAi(!on, "undid") },
  });
  return true;
}
