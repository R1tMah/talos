import { createClient } from "@/utils/supabase/client";
import { connectExtension, type ConnectResult } from "./connectExtension";
import { sendToExtension } from "./sendToExtension";

const rpc = (f: string, a: object) =>
  (createClient().rpc as unknown as (f: string, a: object) => Promise<{ data: unknown; error: unknown }>)(f, a);

export const connectNotice = (r: ConnectResult): { text: string; ok: boolean } => {
  switch (r.status) {
    case "connected":
      return { text: "Connected. The add-on is signed in to your TALOS.", ok: true };
    case "not_installed":
      return { text: "The add-on didn't answer. Check it's installed and turned on in this browser, then try again.", ok: false };
    case "create_failed":
      return { text: "Couldn't sign the add-on in, so nothing was sent to it. Try again.", ok: false };
    case "send_failed":
      return r.revoked
        ? { text: "The add-on didn't sign in. Nothing was left behind; try again.", ok: false }
        : { text: "The add-on didn't sign in, and cleaning up failed. Revoke the newest active token in Settings > Integrations > Chrome add-on, then try again.", ok: false };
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
