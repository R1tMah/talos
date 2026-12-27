/** What `shareInvite` did: the share sheet sent it, the owner closed it, or it went to the clipboard. */
export type ShareOutcome = "shared" | "cancelled" | "copied" | "failed";

type Nav = Pick<Navigator, "share" | "canShare"> & { clipboard?: Pick<Clipboard, "writeText"> };

/**
 * Opens the phone's share sheet with the invite message, or copies it where there's no share
 * sheet (most desktop browsers). Must be called straight from a tap: Safari only opens the sheet
 * inside the tap's user gesture. A share the browser refuses outright (not the owner closing it)
 * falls back to copying.
 */
export async function shareInvite(message: string, nav: Nav = navigator): Promise<ShareOutcome> {
  const data = { text: message };
  if (typeof nav.share === "function" && (!nav.canShare || nav.canShare(data))) {
    try {
      await nav.share(data);
      return "shared";
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return "cancelled";
    }
  }
  try {
    await nav.clipboard!.writeText(message);
    return "copied";
  } catch {
    return "failed";
  }
}
