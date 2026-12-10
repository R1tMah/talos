// Creates the demo account and fills it with ~90 days of made-up data, for a demo video.
//
//   DEMO_PASSWORD=... npm run demo-seed            first run
//   DEMO_PASSWORD=... npm run demo-seed -- --reset  wipe the demo user's rows and reseed
//
// Reads NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY
// from .env.local. DEMO_EMAIL defaults to demo@talos.app. Rows are written signed in as the
// demo user (RLS applies); the service key only finds or creates the user and deletes on
// --reset, by user_id = the demo user's id and nothing else.

import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { logicalDateIn } from "../lib/date.ts";
import { buildDemoData, DEMO_TIMEZONE } from "./demo/demoData.mjs";
import { resetDemoUser } from "./demo/resetDemoUser.mjs";
import { seedDemo } from "./demo/seedDemo.mjs";
import { supabaseAdapter } from "./demo/supabaseAdapter.mjs";

const die = (msg) => {
  console.error(msg);
  process.exit(1);
};

const envFile = new URL("../.env.local", import.meta.url).pathname;
if (existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY;
const email = (process.env.DEMO_EMAIL || "demo@talos.app").trim().toLowerCase();
const password = process.env.DEMO_PASSWORD;
const reset = process.argv.includes("--reset");

if (!url || !publishable || !secret) die("Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY (in .env.local).");
if (!password || password.length < 8) die("Set DEMO_PASSWORD (8+ characters): the demo account's sign-in password.");

const session = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secret, session);

async function findUser() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) die(`Listing users failed: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit || data.users.length < 200) return hit ?? null;
  }
}

let user = await findUser();
if (user) {
  // The password given is the one to sign in with, so it's set on every run.
  const { error } = await admin.auth.admin.updateUserById(user.id, { password, email_confirm: true });
  if (error) die(`Setting the demo password failed: ${error.message}`);
} else {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) die(`Creating the demo user failed: ${error.message}`);
  user = data.user;
  console.log(`Created ${email}`);
}

const asUser = createClient(url, publishable, session);
const { data: signedIn, error: signInError } = await asUser.auth.signInWithPassword({ email, password });
if (signInError) die(`Signing in as the demo user failed: ${signInError.message}`);
if (signedIn.user.id !== user.id) die("Signed in as a different user than the one found. Stopping.");

const db = supabaseAdapter({ admin, asUser });
// Settings alone don't count: every new user is provisioned with them on sign-up.
if (!reset && (await db.countRows("food_log", { user_id: user.id }))) {
  die(`${email} already has data. Run with --reset to wipe it and reseed.`);
}
// On a first run this clears only what provisioning wrote, which the demo data replaces.
const deleted = await resetDemoUser(db, user.id);
if (reset) console.log(`Reset: deleted ${Object.values(deleted).reduce((a, n) => a + n, 0)} rows of ${email}'s.`);

const today = logicalDateIn(DEMO_TIMEZONE);
const written = await seedDemo(db, buildDemoData({ userId: user.id, today }));

const width = Math.max(...Object.keys(written).map((t) => t.length));
for (const [t, n] of Object.entries(written)) console.log(`  ${t.padEnd(width)}  ${n}`);
console.log(`\n${Object.values(written).reduce((a, n) => a + n, 0)} rows, history through ${today}.`);
console.log(`Sign in at /login as ${email} with DEMO_PASSWORD.`);
