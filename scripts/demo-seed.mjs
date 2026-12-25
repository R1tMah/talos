// Creates the demo account and fills it with ~90 days of made-up data, for a demo video.
//
//   DEMO_PASSWORD=... npm run demo-seed                      first run, on prod (.env.local)
//   DEMO_PASSWORD=... npm run demo-seed -- --reset            wipe the demo user's rows and reseed
//   DEMO_PASSWORD=... npm run demo-seed -- --staging          the same on staging (.env.staging.local)
//   npm run demo-seed -- --staging --owner [--reset]          the owner's own staging account
//   PERSONA_PASSWORD=... npm run demo-seed -- --staging --persona <name|all> [--reset]
//                                                            9I's test accounts on staging
//
// Reads NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY
// from .env.local, or with --staging from .env.staging.local alone. DEMO_EMAIL defaults to
// demo@talos.app. Rows are written signed in as the demo user (RLS applies); the service key
// only finds or creates the user and deletes on --reset, by user_id = the demo user's id and
// nothing else.
//
// --owner signs in as the owner with STAGING_OWNER_PASSWORD and leaves their password alone. It
// needs --staging and refuses any URL but staging's, so it can't write to prod's owner. Its reset
// clears only the tables the seed writes, so the owner's switches and onboarding stay.
//
// --persona makes 9I's test accounts (scripts/personas/), each 9i-<name>@talos.app with
// PERSONA_PASSWORD (from the environment or .env.staging.local). Staging only, like --owner. A
// persona is a real new account: sign-up provisions it, then its rows are written by the app's
// own write functions, signed in as it, so the actions log and Undo work. --reset deletes the
// persona's account (files, rows, sign-in) and makes it again; it never touches another account.

import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { logicalDateIn } from "../lib/date.ts";
import { buildDemoData, DEMO_TIMEZONE } from "./demo/demoData.mjs";
import { resetDemoUser } from "./demo/resetDemoUser.mjs";
import { seedDemo } from "./demo/seedDemo.mjs";
import { supabaseAdapter } from "./demo/supabaseAdapter.mjs";
import { isStagingUrl } from "./lib/staging.mjs";
import { PERSONAS } from "./personas/PERSONAS.mjs";
import { seedPersonas } from "./personas/seedPersonas.mjs";

const OWNER_ID = "440421a2-aa8b-4990-875e-f1433dd8be01";

const die = (msg) => {
  console.error(msg);
  process.exit(1);
};

const args = process.argv.slice(2);
const personaAt = args.indexOf("--persona");
const personaName = personaAt === -1 ? null : args[personaAt + 1];
const unknown = args.filter((a, i) => !["--reset", "--staging", "--owner", "--persona"].includes(a) && !(personaAt !== -1 && i === personaAt + 1));
if (unknown.length) die(`Unknown argument ${unknown.join(" ")}. Use --reset, --staging, --owner, --persona <name|all>.`);
const reset = args.includes("--reset");
const staging = args.includes("--staging");
const asOwner = args.includes("--owner");
if (asOwner && !staging) die("--owner seeds the owner's staging account, so it needs --staging. It never writes to prod's owner.");
const names = PERSONAS.map((p) => p.name);
if (personaAt !== -1 && !names.includes(personaName) && personaName !== "all") die(`--persona takes one of ${names.join(", ")}, or all.`);
if (personaName && !staging) die("--persona makes test accounts on staging, so it needs --staging. It never writes to prod.");
if (personaName && asOwner) die("--persona and --owner seed different accounts: use one.");

let env = process.env;
if (staging) {
  const file = new URL("../.env.staging.local", import.meta.url).pathname;
  if (!existsSync(file)) die("--staging needs .env.staging.local.");
  // Read on its own, never merged into process.env: loadEnvFile and --env-file don't override
  // what's already set, so a prod value in the environment would win.
  env = parseEnv(readFileSync(file, "utf8"));
} else {
  const file = new URL("../.env.local", import.meta.url).pathname;
  if (existsSync(file)) process.loadEnvFile(file);
}
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const session = { auth: { persistSession: false, autoRefreshToken: false } };
const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = env.SUPABASE_SECRET_KEY;
const email = (process.env.DEMO_EMAIL || "demo@talos.app").trim().toLowerCase();
const password = asOwner ? env.STAGING_OWNER_PASSWORD : process.env.DEMO_PASSWORD;

if (!url || !publishable || !secret) die(`Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY (in ${staging ? ".env.staging.local" : ".env.local"}).`);
if (staging && !isStagingUrl(url)) die(`--staging, but .env.staging.local's URL (${url}) isn't the staging project's. Stopping before anything is written.`);

if (personaName) {
  const personaPassword = process.env.PERSONA_PASSWORD || env.PERSONA_PASSWORD;
  if (!personaPassword || personaPassword.length < 8) die("Set PERSONA_PASSWORD (8+ characters), in the environment or .env.staging.local: every persona's sign-in password.");
  const personas = personaName === "all" ? PERSONAS : PERSONAS.filter((p) => p.name === personaName);
  console.log(`Target: STAGING (${new URL(url).hostname}), persona${personas.length > 1 ? "s" : ""} ${personas.map((p) => p.name).join(", ")}.`);
  try {
    const done = await seedPersonas({ admin: createClient(url, secret, session), url, publishable, personas, reset, password: personaPassword, log: console.log });
    console.log("\nSign in on talos-staging with PERSONA_PASSWORD as:");
    for (const { persona, email } of done) console.log(`  ${email.padEnd(24)} ${persona.test}`);
  } catch (e) {
    die(e.message);
  }
  process.exit(0);
}
console.log(`Target: ${staging ? "STAGING" : "PROD"} (${new URL(url).hostname}), ${asOwner ? "the owner's account" : email}.`);
if (asOwner && !password) die("Set STAGING_OWNER_PASSWORD in .env.staging.local: the owner's staging sign-in.");
if (!asOwner && (!password || password.length < 8)) die("Set DEMO_PASSWORD (8+ characters): the demo account's sign-in password.");

const admin = createClient(url, secret, session);

async function findUser() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) die(`Listing users failed: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit || data.users.length < 200) return hit ?? null;
  }
}

let user;
if (asOwner) {
  const { data, error } = await admin.auth.admin.getUserById(OWNER_ID);
  if (error || !data.user) die(`Finding the owner on staging failed: ${error?.message ?? "no such user"}`);
  user = data.user;
} else {
  user = await findUser();
  if (user?.id === OWNER_ID) die(`${email} is the owner's account. Stopping: the demo seed doesn't touch the owner without --staging --owner.`);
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
}

const asUser = createClient(url, publishable, session);
const { data: signedIn, error: signInError } = await asUser.auth.signInWithPassword({ email: user.email, password });
if (signInError) die(`Signing in as ${user.email} failed: ${signInError.message}`);
if (signedIn.user.id !== user.id) die("Signed in as a different user than the one found. Stopping.");

const db = supabaseAdapter({ admin, asUser });
// Settings alone don't count: every new user is provisioned with them on sign-up.
if (!reset && (await db.countRows("food_log", { user_id: user.id }))) {
  die(`${user.email} already has data. Run with --reset to wipe it and reseed.`);
}
const today = logicalDateIn(DEMO_TIMEZONE);
const data = buildDemoData({ userId: user.id, today });
// On a first run this clears only what provisioning wrote, which the demo data replaces.
const deleted = await resetDemoUser(db, user.id, asOwner ? { tables: data.tables.map(([t]) => t), ownerOn: url } : {});
if (reset) console.log(`Reset: deleted ${Object.values(deleted).reduce((a, n) => a + n, 0)} rows of ${user.email}'s.`);

const written = await seedDemo(db, data);

const width = Math.max(...Object.keys(written).map((t) => t.length));
for (const [t, n] of Object.entries(written)) console.log(`  ${t.padEnd(width)}  ${n}`);
console.log(`\n${Object.values(written).reduce((a, n) => a + n, 0)} rows, history through ${today}.`);
console.log(asOwner ? "Sign in on talos-staging as the owner." : `Sign in at /login as ${email} with DEMO_PASSWORD.`);
