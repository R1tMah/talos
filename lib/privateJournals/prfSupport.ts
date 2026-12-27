/**
 * Whether this browser can give a passkey's PRF result: false when it says it can't (or has no
 * passkeys at all), true when it says it can, null when it doesn't say (older Safari and Chrome
 * have no getClientCapabilities). turnOn finds out for sure: a passkey made without a PRF result
 * marks the device unsupported.
 */
export async function prfSupport(): Promise<boolean | null> {
  if (typeof window === "undefined" || !window.PublicKeyCredential || !navigator.credentials) return false;
  const pkc = window.PublicKeyCredential as typeof PublicKeyCredential & { getClientCapabilities?: () => Promise<Record<string, boolean>> };
  try {
    const caps = await pkc.getClientCapabilities?.();
    if (caps && "extension:prf" in caps) return caps["extension:prf"] === true;
  } catch {}
  return null;
}
