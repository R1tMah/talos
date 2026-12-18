// 2G-07: example numbers exist only at render time. They come from lib/examples, which reads and
// writes nothing, reach only card props through lib/useDashboardCards.tsx, and are switched on
// only by onboarding's dashboard step. These read the import graph, so a new path in fails here.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url).pathname;
const SKIP = new Set(["node_modules", ".next", ".git", ".claude", "tests", "scripts", "supabase", "public", "data"]);

function sources(dir = ROOT): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return SKIP.has(name) ? [] : sources(p);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts") ? [relative(ROOT, p)] : [];
  });
}

/** A file's value imports (type-only imports are erased), resolved to repo paths. */
function imports(file: string): string[] {
  const text = readFileSync(join(ROOT, file), "utf8");
  const specs = [...text.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm)].map((m) => m[1]);
  return specs.flatMap((s) => {
    const base = s.startsWith("@/") ? join(ROOT, s.slice(2)) : s.startsWith(".") ? join(ROOT, dirname(file), s) : null;
    if (!base) return [];
    const hit = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((ext) => base + ext).find((p) => existsSync(p) && statSync(p).isFile());
    return hit ? [relative(ROOT, hit)] : [];
  });
}

function closure(start: string[]): Set<string> {
  const seen = new Set<string>();
  const todo = [...start];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    todo.push(...imports(f));
  }
  return seen;
}

const all = sources();
const isExamples = (f: string) => f.startsWith("lib/examples/");

describe("example numbers are never persisted", () => {
  it("the example layer reaches no database client, fetch or write", () => {
    const reach = closure(all.filter(isExamples));
    const offenders = [...reach].filter((f) => f.startsWith("utils/supabase/") || /\bfetch\(|\.rpc\(|\.insert\(|\.upsert\(|\.update\(/.test(readFileSync(join(ROOT, f), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("only the dashboard's cards and onboarding's switch import it", () => {
    const importers = all.filter((f) => !isExamples(f) && imports(f).some(isExamples));
    expect(importers.sort()).toEqual(["components/onboarding/WithExamples.tsx", "lib/useDashboardCards.tsx"]);
  });

  it("no save path reaches it: the dashboard draft, its writes, exports, Chat or the connector", () => {
    const writers = all.filter((f) => /^lib\/(useDashboardDraft|homeCardsData|dashboardOrder|exports\/|connector\/|agent)|^app\/(api|chat)\//.test(f));
    expect(writers.length).toBeGreaterThan(10);
    expect([...closure(writers)].filter(isExamples)).toEqual([]);
  });

  it("only onboarding's dashboard step switches examples on, and Home never does", () => {
    const switchers = all.filter((f) => /<WithExamples\b|ExamplesContext\.Provider/.test(readFileSync(join(ROOT, f), "utf8")));
    expect(switchers.sort()).toEqual(["components/onboarding/OnboardingFlow.tsx", "components/onboarding/WithExamples.tsx"]);
    const home = closure(["app/tabs/page.tsx", "app/tabs/layout.tsx"].filter((f) => existsSync(join(ROOT, f))));
    expect(home.has("components/onboarding/WithExamples.tsx")).toBe(false);
  });
});
