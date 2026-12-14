/**
 * Copies an async text promise to the clipboard without losing Safari's user-gesture window
 * (ClipboardItem accepts a Promise<Blob>, whereas awaiting text first forfeits the gesture).
 */
export async function copyPromise(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
  } else {
    await navigator.clipboard.writeText(await text);
  }
}
