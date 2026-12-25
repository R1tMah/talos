// Copy app context carries the four product docs, unchanged and in order, through the
// owner-only /api/product-docs; Copy user context never carries them. The route runs for real
// against the repo's .md files, with only the session and the Supabase reads faked.

import { readFileSync } from "node:fs";
import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildAppContext } from "@/lib/buildAppContext";
import { PRODUCT_DOCS } from "@/lib/PRODUCT_DOCS";
import nextConfig from "@/next.config";

const who = vi.hoisted(() => ({ owner: true }));
vi.mock("@/lib/access/ownerDb", () => ({
  ownerDb: async () => (who.owner ? { db: {}, userId: "owner" } : NextResponse.json({ error: "only the owner can do this" }, { status: 403 })),
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        maybeSingle: async () => ({ data: null, error: null }),
        then: (ok: (r: unknown) => unknown) => ok({ data: [], error: null }),
      };
      return q;
    },
  }),
}));

const docText = (name: string) => readFileSync(new URL(`../../${name}`, import.meta.url), "utf8").trimEnd();

let fetches: string[];
beforeEach(() => {
  who.owner = true;
  fetches = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    fetches.push(url);
    const { GET } = await import("@/app/api/product-docs/route");
    return GET();
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("Copy app context", () => {
  it("ends with NOW, PRODUCT, DECISIONS and ROADMAP, each whole and under its own heading", async () => {
    const text = await buildAppContext("all");
    expect(text.startsWith("General:\n")).toBe(true);
    let at = text.indexOf("# TALOS: how it works");
    expect(at).toBeGreaterThan(0);
    for (const name of ["NOW.md", "PRODUCT.md", "DECISIONS.md", "ROADMAP.md"]) {
      const next = text.indexOf(`# ${name}\n\n${docText(name)}`, at);
      expect(next, name).toBeGreaterThan(at);
      at = next;
    }
  });

  it("fails rather than copying without the docs when the route refuses", async () => {
    who.owner = false;
    await expect(buildAppContext("all")).rejects.toThrow("403");
  });

  it("traces every doc into the route's serverless bundle", () => {
    expect(nextConfig.outputFileTracingIncludes?.["/api/product-docs"]).toEqual(PRODUCT_DOCS.map((n) => `./${n}`));
  });
});

describe("Copy user context", () => {
  it("carries none of the product docs and never asks for them", async () => {
    const text = await buildAppContext("users");
    expect(fetches).toEqual([]);
    for (const name of PRODUCT_DOCS) {
      expect(text, name).not.toContain(`# ${name}`);
      expect(text, name).not.toContain(docText(name).split("\n")[0]);
    }
  });
});
