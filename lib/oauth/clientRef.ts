import { createHash } from "node:crypto";

/** A short stand-in for a (long) client_id inside codes and tokens: binds them to the client that asked. */
export const clientRef = (clientId: string) => createHash("sha256").update(clientId).digest("base64url").slice(0, 22);
