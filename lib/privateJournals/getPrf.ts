import { b64 } from "./b64";
import type { PrfResult } from "./PrfResult";
import { prfOutput } from "./prfOutput";

/**
 * Face ID (or Touch ID) with one of the account's passkeys, asking each for the PRF output of its
 * own salt. Null when cancelled, or when the browser gave no PRF result.
 */
export async function getPrf(passkeys: readonly { credentialId: string; prfSalt: string }[]): Promise<PrfResult | null> {
  try {
    const cred = (await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: passkeys.map((p) => ({ type: "public-key" as const, id: b64.decode(p.credentialId) })),
        userVerification: "required",
        extensions: {
          prf: { evalByCredential: Object.fromEntries(passkeys.map((p) => [p.credentialId, { first: b64.decode(p.prfSalt) }])) },
        } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
    if (!cred) return null;
    const prf = prfOutput(cred);
    return prf ? { credentialId: b64.url(new Uint8Array(cred.rawId)), prf } : null;
  } catch {
    return null;
  }
}
