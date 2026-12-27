import { b64 } from "./b64";
import { ENVELOPE_PREFIX } from "./ENVELOPE_PREFIX";
import { gcm } from "./gcm";
import { hkdfKey } from "./hkdfKey";
import type { PrivateKeys } from "./PrivateKeys";

/** The text inside an envelope. Throws when it isn't one, or these keys don't open it. */
export async function openText(keys: PrivateKeys, envelope: string): Promise<string> {
  if (!envelope.startsWith(ENVELOPE_PREFIX)) throw new Error("not an envelope");
  const rest = envelope.slice(ENVELOPE_PREFIX.length);
  const cut = rest.indexOf(":");
  const kind = rest.slice(0, cut);
  const bytes = b64.decode(rest.slice(cut + 1));
  const decode = (b: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(b);
  if (kind === "sym") return decode(await gcm.open(keys.dataKey, bytes));
  if (kind !== "sealed") throw new Error(`unknown envelope ${kind}`);
  const ephRaw = bytes.slice(0, 65);
  const eph = await crypto.subtle.importKey("raw", ephRaw, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: eph }, keys.privateKey, 256));
  return decode(await gcm.open(await hkdfKey(shared, "talos-private sealed v1", ephRaw), bytes.slice(65)));
}
