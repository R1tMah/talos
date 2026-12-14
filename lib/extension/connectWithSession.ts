import { createClient } from "@/utils/supabase/client";
import { connectExtension, type ConnectResult } from "./connectExtension";
import { sendToExtension } from "./sendToExtension";

const rpc = (f: string, a: object) =>
  (createClient().rpc as unknown as (f: string, a: object) => Promise<{ data: unknown; error: unknown }>)(f, a);

export const connectNotice = (r: ConnectResult): { text: string; ok: boolean } => {
  switch (r.status) {
    case "connected":
      return { text: "Connected. The extension is signed in to this TALOS.", ok: true };
    case "not_installed":
      return { text: "The extension didn't answer. Check it's installed and turned on in this browser, then try again.", ok: false };
    case "create_failed":
      return { text: "Failed to create a token, so nothing was sent to the extension.", ok: false };
    case "send_failed":
      return r.revoked
        ? { text: "The extension didn't take the token. That token was revoked; try again.", ok: false }
        : { text: "The extension didn't take the token, and revoking it failed. Revoke the newest active token in Settings > Extension, then try again.", ok: false };
  }
};

/** One-click extension connection using the signed-in browser session's RPCs. */
export function connectWithSession(base: string): Promise<ConnectResult> {
  return connectExtension({
    send: sendToExtension,
    createToken: async () => {
      const { data, error } = await rpc("create_extension_token", {});
      const out = data as { status?: string; token?: string; row?: { id?: string } } | null;
      return error || out?.status !== "saved" || !out.token || !out.row?.id ? null : { id: out.row.id, token: out.token };
    },
    revokeToken: async (id) => {
      const { data, error } = await rpc("revoke_extension_token", { p_id: id });
      return !error && (data as { status?: string } | null)?.status === "saved";
    },
    base,
  });
}
