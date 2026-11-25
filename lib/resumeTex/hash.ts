// texHash(): SHA-256 of the generated .tex, as lowercase hex. Web Crypto, so it runs in the
// browser and on the server (Node 20+ has globalThis.crypto.subtle).

/** SHA-256 hex of `tex` encoded as UTF-8. Async because Web Crypto is. */
export async function texHash(tex: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(tex));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
