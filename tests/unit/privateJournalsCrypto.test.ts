// Private journals' crypto, run on Node's WebCrypto (the same API Safari and Chrome give).
import { describe, expect, it } from "vitest";
import { encryptText } from "@/lib/privateJournals/encryptText";
import { isEnvelope } from "@/lib/privateJournals/isEnvelope";
import { makeKeys } from "@/lib/privateJournals/makeKeys";
import { openText } from "@/lib/privateJournals/openText";
import { readRecoveryKey } from "@/lib/privateJournals/readRecoveryKey";
import { recoveryKey } from "@/lib/privateJournals/recoveryKey";
import { sealText } from "@/lib/privateJournals/sealText";
import { unwrapKeys } from "@/lib/privateJournals/unwrapKeys";
import { wrapForPasskey } from "@/lib/privateJournals/wrapForPasskey";

const bytes = (n: number, fill: number) => new Uint8Array(n).fill(fill);
const first = () => makeKeys({ credentialId: "cred-1", prfSalt: bytes(32, 1), prf: bytes(32, 7) });
const TEXT = "Rough day 😮‍💨\n\n  called mom, felt better.  ";

describe("private journals crypto", () => {
  it("device text and server-sealed text both open, byte for byte, with the device's keys", async () => {
    const { keys, record } = await first();
    const sym = await encryptText(keys.dataKey, TEXT);
    const sealed = await sealText(record.publicKey, TEXT);
    expect(isEnvelope(sym) && sym.startsWith("talos-private:v1:sym:")).toBe(true);
    expect(isEnvelope(sealed) && sealed.startsWith("talos-private:v1:sealed:")).toBe(true);
    expect(sym).not.toContain("mom");
    expect(await openText(keys, sym)).toBe(TEXT);
    expect(await openText(keys, sealed)).toBe(TEXT);
    expect(await encryptText(keys.dataKey, TEXT)).not.toBe(sym);
  });

  it("nothing the server holds is extractable from the device's keys", async () => {
    const { keys } = await first();
    expect(keys.dataKey.extractable).toBe(false);
    expect(keys.privateKey.extractable).toBe(false);
  });

  it("a second device unlocks with the passkey or the recovery key; a wrong one opens nothing", async () => {
    const { keys, record, recoveryKey: rk } = await first();
    const sealed = await sealText(record.publicKey, TEXT);
    const sym = await encryptText(keys.dataKey, TEXT);
    const byPasskey = await unwrapKeys(record, { passkey: { prf: bytes(32, 7), wrappedDataKey: record.passkeys[0].wrappedDataKey } });
    const byRecovery = await unwrapKeys(record, { recoveryKey: rk.toLowerCase().replace(/-/g, " ") });
    for (const k of [byPasskey!, byRecovery!]) {
      expect(await openText(k, sym)).toBe(TEXT);
      expect(await openText(k, sealed)).toBe(TEXT);
    }
    expect(await unwrapKeys(record, { passkey: { prf: bytes(32, 8), wrappedDataKey: record.passkeys[0].wrappedDataKey } })).toBeNull();
    expect(await unwrapKeys(record, { recoveryKey: recoveryKey.make() })).toBeNull();
    expect(await unwrapKeys(record, { recoveryKey: "not a key" })).toBeNull();
  });

  it("another account's keys don't open this account's text", async () => {
    const a = await first();
    const b = await first();
    await expect(openText(b.keys, await encryptText(a.keys.dataKey, TEXT))).rejects.toThrow();
    await expect(openText(b.keys, await sealText(a.record.publicKey, TEXT))).rejects.toThrow();
  });

  it("the recovery key reads back while unlocked, and a new passkey can be wrapped from it", async () => {
    const { keys, record, recoveryKey: rk } = await first();
    expect(await readRecoveryKey(record, keys)).toBe(rk);
    expect(rk).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
    const raw = (await unwrapKeys(record, { recoveryKey: rk }))!.raw;
    const wrapped = await wrapForPasskey(raw, bytes(32, 9));
    const viaNew = await unwrapKeys(record, { passkey: { prf: bytes(32, 9), wrappedDataKey: wrapped } });
    expect(await openText(viaNew!, await encryptText(keys.dataKey, TEXT))).toBe(TEXT);
  });

  it("recovery keys tolerate case, dashes, spaces and look-alike letters", () => {
    const k = recoveryKey.make();
    const parsed = recoveryKey.parse(k)!;
    expect(parsed).toHaveLength(20);
    expect(recoveryKey.parse(` ${k.toLowerCase().replace(/-/g, "  ")} `)).toEqual(parsed);
    expect(recoveryKey.parse(k.replace(/0/g, "O").replace(/1/g, "l"))).toEqual(parsed);
    expect(recoveryKey.parse(k.slice(0, -1))).toBeNull();
  });
});
