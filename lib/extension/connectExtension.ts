import { pingExtension } from "./pingExtension";
import type { ExtensionSend } from "./sendToExtension";

export type ConnectDeps = {
  send: ExtensionSend;
  /** create_extension_token: the new token and its row id, or null when it failed. */
  createToken: () => Promise<{ id: string; token: string } | null>;
  /** revoke_extension_token: true when it's revoked. */
  revokeToken: (id: string) => Promise<boolean>;
  /** The TALOS the extension is to use: the page's own origin. */
  base: string;
};

export type ConnectResult =
  | { status: "connected"; version: string }
  | { status: "not_installed" }
  | { status: "create_failed" }
  /** The extension didn't take the token. `revoked` false means the token is still live. */
  | { status: "send_failed"; revoked: boolean };

/**
 * Settings > Extension's Connect button: checks the extension answers, creates a token and
 * hands it over. The token never reaches the screen. If the hand-off fails, the token is
 * revoked so no live token is left that nothing holds. When the reply was lost but the
 * extension did store it, it now holds a revoked token, which fails closed: Connect again.
 */
export async function connectExtension({ send, createToken, revokeToken, base }: ConnectDeps): Promise<ConnectResult> {
  const version = await pingExtension(send);
  if (!version) return { status: "not_installed" };
  const created = await createToken();
  if (!created) return { status: "create_failed" };
  const reply = (await send({ type: "connect", token: created.token, base })) as { ok?: unknown } | null;
  if (reply?.ok === true) return { status: "connected", version };
  let revoked = false;
  try {
    revoked = await revokeToken(created.id);
  } catch {
    revoked = false;
  }
  return { status: "send_failed", revoked };
}
