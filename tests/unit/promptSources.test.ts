import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadPromptSources } from "@/lib/loadPromptSources";
import { loadSavedResumeTexts } from "@/lib/loadSavedResumeTexts";

// Copy as prompt may read only explicit career material: the prompt wording, base resumes and
// the job's own saved resumes. Never journals, Seasons, chat, callbacks/debriefs or another tracker.

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

const TABLES = new Set(["settings", "resume_templates"]);
const RPCS = new Set(["list_resume_files"]);

// Every table and function the database has whose name says it holds personal writing or another tracker.
const FORBIDDEN = [...read("lib/database.types.ts").matchAll(/^ {6}([a-z_]+): \{$/gm)]
  .map((m) => m[1])
  .filter((n) => /journal|season|chat|callback|debrief|note|letter|eod|mock/.test(n));

function recordingClient() {
  const tables: string[] = [];
  const rpcs: string[] = [];
  const chain = (data: unknown) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "order"]) b[m] = () => b;
    b.single = () => b;
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
    return b;
  };
  const client = {
    from: (t: string) => (tables.push(t), chain(t === "settings" ? { resume_prompt: null } : [])),
    rpc: async (fn: string) => (rpcs.push(fn), { data: [], error: null }),
  };
  return { client: client as never, tables, rpcs };
}

/** Every local module a file reaches through value imports (type-only imports carry no code). */
function importGraph(entries: string[]): string[] {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const m of read(file).matchAll(/^import\s+(type\s+)?[^;]*?from\s+"([^"]+)";/gms)) {
      if (m[1]) continue;
      const spec = m[2];
      if (!spec.startsWith(".") && !spec.startsWith("@/")) continue;
      const base = spec.startsWith("@/") ? resolve(ROOT, spec.slice(2)) : resolve(ROOT, dirname(file), spec);
      const rel = base.slice(ROOT.length + 1);
      const found = [".ts", ".tsx", "/index.ts"].map((x) => rel + x).find((p) => {
        try {
          read(p);
          return true;
        } catch {
          return false;
        }
      });
      expect(found, `${file} imports ${spec}`).toBeDefined();
      visit(found!);
    }
  };
  entries.forEach(visit);
  return [...seen];
}

describe("Copy as prompt reads only career material", () => {
  it("the forbidden list is real (journals, Seasons, chat and callbacks are all in it)", () => {
    for (const n of ["journals", "seasons", "season_notes", "chat_days", "callbacks", "notes"]) expect(FORBIDDEN).toContain(n);
  });

  it("its loaders touch exactly the wording, the base resumes and the job's saved resumes", async () => {
    const r = recordingClient();
    await loadPromptSources(r.client);
    await loadSavedResumeTexts(r.client, { kind: "application", id: "a1" });
    expect(new Set(r.tables)).toEqual(TABLES);
    expect(new Set(r.rpcs)).toEqual(RPCS);
  });

  it("nothing the loaders or the prompt builder import names another table or tracker", () => {
    const graph = importGraph([
      "lib/loadPromptSources.ts", "lib/loadSavedResumeTexts.ts", "lib/buildPrompt.ts", "lib/snapshotText.ts",
      "lib/promptMaterials.ts", "lib/pickPromptMaterial.ts",
    ]);
    expect(graph.length).toBeGreaterThan(6);
    for (const file of graph) {
      const src = read(file);
      for (const m of src.matchAll(/\.from\(\s*"([^"]+)"/g)) expect(TABLES, `${file} reads ${m[1]}`).toContain(m[1]);
      for (const m of src.matchAll(/\.rpc\(\s*"([^"]+)"/g)) expect(RPCS, `${file} calls ${m[1]}`).toContain(m[1]);
      for (const name of FORBIDDEN) expect(src.includes(`"${name}"`), `${file} names ${name}`).toBe(false);
    }
  });

  it("the hooks and the card read only through those loaders", () => {
    for (const file of ["lib/usePromptSources.ts", "lib/useSavedResumeTexts.ts", "components/resume/CopyPrompt.tsx"]) {
      expect(read(file)).not.toMatch(/\.(from|rpc)\s*\(/);
    }
    expect(read("lib/usePromptSources.ts")).toMatch(/loadPromptSources\(createClient\(\)\)/);
    expect(read("lib/useSavedResumeTexts.ts")).toMatch(/loadSavedResumeTexts\(createClient\(\), \{ kind, id \}\)/);
    const libImports = [...read("components/resume/CopyPrompt.tsx").matchAll(/from "@\/lib\/([^"]+)"/g)].map((m) => m[1]).sort();
    expect(libImports).toEqual(["buildPrompt", "pickPromptMaterial", "promptMaterials", "resume", "resumeData", "resumeTab", "usePromptSources", "useSavedResumeTexts"]);
  });
});
