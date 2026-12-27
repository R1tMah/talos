import { createClient } from "@/utils/supabase/client";
import { b64 } from "./b64";
import { createPrfPasskey } from "./createPrfPasskey";
import { getPrf } from "./getPrf";
import { makeKeys } from "./makeKeys";
import type { PrivateJournals } from "./PrivateJournals";
import { privateKeyring } from "./privateKeyring";
import { PrivateLockedError } from "./PrivateLockedError";
import { readRecoveryKey } from "./readRecoveryKey";
import { unwrapKeys } from "./unwrapKeys";
import { wrapForPasskey } from "./wrapForPasskey";

let unsupported = false;

async function account(): Promise<{ userId: string; name: string }> {
  const user = (await createClient().auth.getSession()).data.session?.user;
  if (!user) throw new Error("private journals: signed out");
  return { userId: user.id, name: user.email ?? "TALOS" };
}

async function unlockedState() {
  const s = await privateKeyring.get();
  if (!s.record || !s.keys) throw new PrivateLockedError();
  return { record: s.record, keys: s.keys };
}

/**
 * What the screens call (the PrivateJournals contract, less `status`, which the provider derives
 * from the keyring). Every way in ends with the keys in the keyring, kept on this device until
 * sign out. Nothing here sends the server anything it could decrypt with.
 */
export const privateJournalsController = {
  /** This device made a passkey that gave no PRF result: hide the switch. */
  isUnsupported: () => unsupported,

  async turnOn(): ReturnType<PrivateJournals["turnOn"]> {
    if ((await privateKeyring.get()).record) return { cancelled: true };
    const prfSalt = crypto.getRandomValues(new Uint8Array(32));
    const passkey = await createPrfPasskey(await account(), prfSalt);
    if (passkey === "unsupported") unsupported = true;
    if (typeof passkey === "string") return { cancelled: true };
    const { keys, recoveryKey, record } = await makeKeys({ ...passkey, prfSalt });
    const { data, error } = await createClient().rpc("turn_on_private_journals", {
      p_public_key: record.publicKey,
      p_wrapped_private_key: record.wrappedPrivateKey,
      p_recovery_wrapped_data_key: record.recoveryWrappedDataKey,
      p_wrapped_recovery_key: record.wrappedRecoveryKey,
      p_credential_id: record.passkeys[0].credentialId,
      p_prf_salt: record.passkeys[0].prfSalt,
      p_wrapped_data_key: record.passkeys[0].wrappedDataKey,
    });
    const status = (data as { status?: string } | null)?.status;
    if (status === "already_on") {
      // Turned on from another device meanwhile: this one unlocks like any other.
      await privateKeyring.reload();
      return { cancelled: true };
    }
    if (error || status !== "saved") throw new Error("private journals: couldn't turn it on");
    await privateKeyring.unlocked(record, keys);
    return { recoveryKey };
  },

  async unlock(): Promise<boolean> {
    const { record } = await privateKeyring.get();
    if (!record?.passkeys.length) return false;
    const answer = await getPrf(record.passkeys);
    const passkey = answer && record.passkeys.find((p) => p.credentialId === answer.credentialId);
    if (!answer || !passkey) return false;
    const keys = await unwrapKeys(record, { passkey: { prf: answer.prf, wrappedDataKey: passkey.wrappedDataKey } });
    if (!keys) return false;
    await privateKeyring.unlocked(record, { dataKey: keys.dataKey, privateKey: keys.privateKey });
    return true;
  },

  async unlockWithRecoveryKey(typed: string): Promise<boolean> {
    const { record } = await privateKeyring.get();
    if (!record) return false;
    const keys = await unwrapKeys(record, { recoveryKey: typed });
    if (!keys) return false;
    keys.raw.fill(0);
    await privateKeyring.unlocked(record, { dataKey: keys.dataKey, privateKey: keys.privateKey });
    return true;
  },

  async showRecoveryKey(): Promise<string> {
    const { record, keys } = await unlockedState();
    return readRecoveryKey(record, keys);
  },

  async addPasskey(): Promise<boolean> {
    const { record, keys } = await unlockedState();
    const prfSalt = crypto.getRandomValues(new Uint8Array(32));
    const passkey = await createPrfPasskey(await account(), prfSalt, record.passkeys.map((p) => p.credentialId));
    if (typeof passkey === "string") return false;
    // The device's data key can't be read back, by design; its recovery-key copy gives the bytes
    // to wrap for the new passkey, and they're wiped straight after.
    const opened = await unwrapKeys(record, { recoveryKey: await readRecoveryKey(record, keys) });
    if (!opened) return false;
    const wrappedDataKey = await wrapForPasskey(opened.raw, passkey.prf);
    opened.raw.fill(0);
    const added = { credentialId: passkey.credentialId, prfSalt: b64.encode(prfSalt), wrappedDataKey };
    const { data, error } = await createClient().rpc("add_private_journal_passkey", {
      p_credential_id: added.credentialId, p_prf_salt: added.prfSalt, p_wrapped_data_key: added.wrappedDataKey,
    });
    if (error || (data as { status?: string } | null)?.status !== "saved") return false;
    await privateKeyring.setRecord({ ...record, passkeys: [...record.passkeys, added] });
    return true;
  },
};
