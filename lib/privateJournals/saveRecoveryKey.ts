/** What `saveRecoveryKey` did: the share sheet took it, they closed the sheet, or it downloaded. */
export type SaveOutcome = "shared" | "cancelled" | "downloaded" | "failed";

type Nav = Partial<Pick<Navigator, "share" | "canShare">>;
type Download = (file: File) => void;

const download: Download = (file) => {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * Saves the recovery key as a small text file: through the share sheet where there is one (on an
 * iPhone that's Save to Files, Notes or AirDrop), otherwise as a download. Call it straight from
 * a tap: Safari only opens the sheet inside the tap's user gesture.
 */
export async function saveRecoveryKey(recoveryKey: string, nav: Nav = navigator, save: Download = download): Promise<SaveOutcome> {
  const file = new File(
    [`TALOS recovery key\n\n${recoveryKey}\n\nKeep this somewhere safe. If you lose every passkey, this is the only way to read your private Seasons and journals.\n`],
    "talos-recovery-key.txt",
    { type: "text/plain" },
  );
  const data = { files: [file], title: "TALOS recovery key" };
  if (typeof nav.share === "function" && nav.canShare?.(data)) {
    try {
      await nav.share(data);
      return "shared";
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return "cancelled";
    }
  }
  try {
    save(file);
    return "downloaded";
  } catch {
    return "failed";
  }
}
