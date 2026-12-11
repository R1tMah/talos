import { EXTENSION_ID } from "./extensionId";

/** Sends one message to the extension: its reply, or null when nothing answered. */
export type ExtensionSend = (message: object) => Promise<unknown>;

type Runtime = { sendMessage?: (id: string, message: object, callback: (reply: unknown) => void) => void; lastError?: unknown };

/**
 * The browser's way to the extension. Chrome exposes chrome.runtime to a page only when an
 * installed extension lists the page in externally_connectable, so in other browsers, or with
 * the extension missing, this resolves to null. A worker that never replies also gives null.
 */
export const sendToExtension: ExtensionSend = (message) =>
  new Promise((resolve) => {
    const runtime = (globalThis as { chrome?: { runtime?: Runtime } }).chrome?.runtime;
    if (!runtime?.sendMessage) return resolve(null);
    const timer = setTimeout(() => resolve(null), 3000);
    try {
      runtime.sendMessage(EXTENSION_ID, message, (reply) => {
        clearTimeout(timer);
        // Reading lastError marks it handled; it's set when no extension has that ID.
        resolve(runtime.lastError ? null : (reply ?? null));
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
