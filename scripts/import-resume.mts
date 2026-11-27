// One-time import of the SWE and AI/ML resumes into Resume Studio's bullet bank.
//
//   node scripts/import-resume.mts --swe ~/resumes/swe.tex --aiml ~/resumes/aiml.tex --dry-run
//   node --env-file=.env.local scripts/import-resume.mts --swe ~/resumes/swe.tex --aiml ~/resumes/aiml.tex
//
// Reads the two .tex files (kept OUTSIDE the repo: the header holds contact details), parses
// them by matching braces, merges them (lib/resumeTex), and checks that each template
// regenerates its own file (a layout-only match is accepted). No model is called.
//   --dry-run prints counts by tag, merged duplicates, every warning and skipped item, links
//             with your-link-here, and the golden check, and writes nothing.
//   otherwise, if every check passes, it calls import_resume_bank once with the service key
//             (as import-letters.mts does): one transaction, with an actions row per row it
//             adds or changes. Running it again with the same files changes nothing.
// An entry in both files with a different link or tech line fails the import: fix the
// source files so they agree, then run it again.
// Nothing here prints or logs resume text: counts, keys, line numbers and codes only.

import { readFileSync, realpathSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// lib/ uses extensionless relative imports (for Next's bundler); let Node find the .ts files.
registerHooks({
  resolve(spec, ctx, next) {
    try {
      return next(spec, ctx);
    } catch (e) {
      if (/^\.\.?\//.test(spec) && !/\.[cm]?[jt]sx?$/.test(spec)) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});

// A path in a variable: Node needs the .ts extension, and TypeScript only allows it this way.
const lib = "../lib/resumeImport.ts";
const { planImport, formatReport } = (await import(lib)) as typeof import("../lib/resumeImport");

const usage = "usage: node [--env-file=.env.local] scripts/import-resume.mts --swe <swe.tex> --aiml <aiml.tex> [--dry-run]";
const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const swePath = opt("--swe");
const aimlPath = opt("--aiml");
const dryRun = args.includes("--dry-run");
if (!swePath || !aimlPath || swePath.startsWith("--") || aimlPath.startsWith("--")) {
  console.error(usage);
  process.exit(1);
}

// Refuse files inside the repo, so a resume never ends up committed.
const repo = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
function readOutside(p: string, label: string): string {
  let real: string;
  try {
    real = realpathSync(resolve(p));
  } catch {
    console.error(`${label}: file not found.`);
    process.exit(1);
  }
  if (real === repo || real.startsWith(repo + sep)) {
    console.error(`${label}: keep the .tex files outside the repo (the header holds your contact details).`);
    process.exit(1);
  }
  return readFileSync(real, "utf8");
}

const plan = planImport(readOutside(swePath, "--swe"), readOutside(aimlPath, "--aiml"));
for (const line of formatReport(plan)) console.log(line);

if (dryRun) {
  console.log("Dry run: nothing was written.");
  process.exit(plan.problems.length ? 1 : 0);
}
if (plan.problems.length) {
  console.error("Nothing was written.");
  process.exit(1);
}

const { createClient } = await import("@supabase/supabase-js");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set (run with --env-file=.env.local).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data, error } = await db.rpc("import_resume_bank", { p_payload: plan.payload });
if (error) {
  // The function's own errors name positions and keys only; anything else (a constraint's
  // "failing row" detail could quote a bullet) is reduced to its code.
  const own = typeof error.message === "string" && error.message.startsWith("import_resume_bank:");
  console.error(`Import failed, nothing was written: ${own ? error.message : `database error ${error.code ?? "unknown"}`}`);
  process.exit(1);
}
const counts = (data as { counts?: Record<string, number> } | null)?.counts ?? {};
console.log("Imported:");
for (const [k, v] of Object.entries(counts)) console.log(`  ${k.replace(/_/g, " ")}: ${v}`);
