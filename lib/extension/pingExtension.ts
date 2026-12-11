import type { ExtensionSend } from "./sendToExtension";

/** The installed extension's version, or null when it isn't installed or didn't answer. */
export async function pingExtension(send: ExtensionSend): Promise<string | null> {
  const reply = (await send({ type: "ping" })) as { ok?: unknown; version?: unknown } | null;
  return reply?.ok === true && typeof reply.version === "string" ? reply.version : null;
}
