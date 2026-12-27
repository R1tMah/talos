import { b64 } from "./b64";
import { getPrf } from "./getPrf";
import { prfOutput } from "./prfOutput";
import type { PrfResult } from "./PrfResult";

/**
 * Makes a passkey (Face ID) that can give a PRF result for `salt`. Some browsers give the result
 * only on use, not on creation, so then it's used once straight away. "unsupported" when the
 * browser gives none either way: the passkey it may have saved holds nothing (no key is ever
 * wrapped under it), and the browser is told to forget it where it can be.
 */
export async function createPrfPasskey(
  account: { userId: string; name: string },
  salt: Uint8Array<ArrayBuffer>,
  exclude: readonly string[] = [],
): Promise<PrfResult | "cancelled" | "unsupported"> {
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: "TALOS" },
        user: { id: new TextEncoder().encode(account.userId), name: account.name, displayName: account.name },
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        excludeCredentials: exclude.map((id) => ({ type: "public-key" as const, id: b64.decode(id) })),
        extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch (e) {
    return e instanceof DOMException && e.name === "NotSupportedError" ? "unsupported" : "cancelled";
  }
  if (!cred) return "cancelled";
  const credentialId = b64.url(new Uint8Array(cred.rawId));
  const prf = prfOutput(cred);
  if (prf) return { credentialId, prf };
  const enabled = (cred.getClientExtensionResults() as { prf?: { enabled?: boolean } }).prf?.enabled === true;
  const used = enabled ? await getPrf([{ credentialId, prfSalt: b64.encode(salt) }]) : null;
  if (used) return used;
  const pkc = PublicKeyCredential as unknown as { signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void> };
  await pkc.signalUnknownCredential?.({ rpId: location.hostname, credentialId }).catch(() => {});
  return enabled ? "cancelled" : "unsupported";
}
