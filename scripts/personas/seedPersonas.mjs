import { createClient } from "@supabase/supabase-js";
import { logicalDateIn } from "../../lib/date.ts";
import { personaEmail } from "./personaEmail.mjs";
import { personaWriter } from "./personaWriter.mjs";
import { resetPersonaAccount } from "./resetPersonaAccount.mjs";
import { supabasePersonaDb } from "./supabasePersonaDb.mjs";

const OWNER_ID = "440421a2-aa8b-4990-875e-f1433dd8be01";
const session = { auth: { persistSession: false, autoRefreshToken: false } };

/**
 * Creates each persona's account on the project at `url` and seeds it, signed in as the persona.
 * The service key (`admin`) only finds, creates and (with `reset`) deletes persona accounts by
 * their `9i-…` email; an account that already exists is left alone unless `reset`.
 * Returns one line per persona for the summary.
 */
export async function seedPersonas({ admin, url, publishable, personas, reset, password, log }) {
  const users = await allUsers(admin);
  const done = [];
  for (const persona of personas) {
    const email = personaEmail(persona.name);
    const existing = users.find((u) => u.email?.toLowerCase() === email);
    if (existing?.id === OWNER_ID) throw new Error(`${email} is the owner's account. Stopping.`);
    if (existing && !reset) throw new Error(`${email} already exists. Run with --reset to delete and recreate it.`);
    if (existing) {
      const gone = await resetPersonaAccount(adminDb(admin), existing.id);
      log(`Reset ${email}: deleted ${gone.rows} rows and ${gone.files} files, and the account.`);
    }

    const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw new Error(`Creating ${email} failed: ${error.message}`);
    const asUser = createClient(url, publishable, session);
    const { data: signedIn, error: signInError } = await asUser.auth.signInWithPassword({ email, password });
    if (signInError) throw new Error(`Signing in as ${email} failed: ${signInError.message}`);
    if (signedIn.user.id !== created.user.id) throw new Error(`Signed in as someone other than ${email}. Stopping.`);

    const w = personaWriter(supabasePersonaDb(asUser), { userId: created.user.id, today: logicalDateIn(persona.timezone) });
    try {
      await persona.seed(w);
    } catch (e) {
      throw new Error(`Seeding ${email} stopped: ${e.message}. It's half seeded: run again with --reset.`);
    }
    const writes = Object.values(w.calls).reduce((a, n) => a + n, 0);
    log(`Seeded ${email}: ${writes} writes.`);
    done.push({ persona, email, writes });
  }
  return done;
}

async function allUsers(admin) {
  const out = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Listing users failed: ${error.message}`);
    out.push(...data.users);
    if (data.users.length < 200) return out;
  }
}

function adminDb(admin) {
  return {
    async storagePaths(userId) {
      const { data, error } = await admin.rpc("account_storage_paths", { p_user: userId });
      if (error) throw new Error(`account_storage_paths: ${error.message}`);
      return data;
    },
    async removeFiles(bucket, paths) {
      const { error } = await admin.storage.from(bucket).remove(paths);
      if (error) throw new Error(`Removing files from ${bucket}: ${error.message}`);
    },
    async deleteAccountRows(userId, files) {
      const { data, error } = await admin.rpc("delete_account_rows", { p_user: userId, p_files: files });
      if (error) throw new Error(`delete_account_rows: ${error.message}`);
      return data;
    },
    async deleteUser(userId) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw new Error(`Deleting the account failed: ${error.message}`);
    },
  };
}
