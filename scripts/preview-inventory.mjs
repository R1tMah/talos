// node scripts/preview-inventory.mjs [dpl_...] checks the current preview list.
// Set VERCEL_BIN to the installed CLI path if it is outside PATH.
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
if (args.some(id => !/^dpl_[a-zA-Z0-9]+$/.test(id))) throw new Error("Only deployment IDs are accepted");
const api = path => JSON.parse(execFileSync(process.env.VERCEL_BIN || "vercel",
  ["api", path, "--scope", "r1tmahs-projects"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));
const seen = new Set();
let until;
do {
  const page = api("/v6/deployments?projectId=talos-ap6p&limit=100&target=preview" + (until ? "&until=" + until : ""));
  for (const d of page.deployments) {
    if (seen.has(d.uid)) continue;
    seen.add(d.uid);
    const branch = d.meta?.githubCommitRef;
    if (args.length && !args.includes(d.uid)) continue;
    if (d.target !== null || !branch || ["main", "staging"].includes(branch)) {
      if (args.length) console.log(d.uid, "protected");
      continue;
    }
    const info = api("/v13/deployments/" + encodeURIComponent(d.uid));
    if (info.id !== d.uid || info.name !== "talos-ap6p" || info.target !== null ||
        info.meta?.githubCommitRef !== branch || !Array.isArray(info.alias)) throw new Error("Unverified preview " + d.uid);
    console.log(JSON.stringify({ id: d.uid, branch, created: new Date(d.created).toISOString(),
      url: info.url, aliases: info.alias, state: info.readyState }));
  }
  const next = page.pagination.next;
  if (next !== null && (!Number.isSafeInteger(next) || next <= 0 || next >= until)) throw new Error("Invalid preview cursor");
  until = next;
} while (until);
for (const id of args) if (!seen.has(id)) console.log(id, "absent from current previews");
