// Links to a user's recruiting files (library documents, resume PDFs, job attachments) are signed
// by Storage for the signed-in user's own session, so its policies decide what can be signed
// (only the caller's own folder: scripts/check-document-library.mjs and check-user-storage.mjs),
// and they last a minute. A link signed with the service key would skip those policies.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { documentFileUrl } from "@/lib/documents/documentFileUrl";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => { throw new Error("tests pass their own client"); } }));

const ROOT = join(__dirname, "../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const walk = (dir: string): string[] => readdirSync(join(ROOT, dir)).flatMap((f) => {
  const p = join(dir, f);
  return statSync(join(ROOT, p)).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
});

function storage(signed: { data: { signedUrl: string } | null; error: unknown }) {
  const calls: { bucket: string; path: string; expires: number }[] = [];
  const db = {
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string, expires: number) => (calls.push({ bucket, path, expires }), signed),
      }),
    },
  };
  return { db: db as unknown as Parameters<typeof documentFileUrl>[2], calls };
}

describe("document file links", () => {
  it("signs the caller's path for 60 seconds through the client it's given", async () => {
    const { db, calls } = storage({ data: { signedUrl: "https://s.test/o?token=t" }, error: null });
    const got = await documentFileUrl({ path: "u1/d1/v1", fileName: "r.pdf", fileType: "application/pdf" }, {}, db);
    expect(calls).toEqual([{ bucket: "documents", path: "u1/d1/v1", expires: 60 }]);
    expect(got).toEqual({ url: "https://s.test/o?token=t", opens: "preview" });
  });

  it("gives no link when Storage refuses (another user's file, a guessed path)", async () => {
    const { db } = storage({ data: null, error: { message: "Object not found" } });
    expect(await documentFileUrl({ path: "someone-else/d/v", fileName: "x.pdf", fileType: "application/pdf" }, {}, db)).toBeNull();
  });

  it("every recruiting file link is signed for at most 60 seconds, and nothing signs with the service key", () => {
    const signers = [...walk("lib"), ...walk("app"), ...walk("components"), ...walk("utils")]
      .filter((f) => /createSignedUrls?\(/.test(read(f)));
    for (const f of ["lib/documents/documentFileUrl.ts", "lib/resumeData.ts", "lib/jobAttachmentsData.ts"]) {
      expect(signers).toContain(f);
      expect(read(f)).toMatch(/createSignedUrl\([^,]+, 60\b/);
    }
    const withServiceKey = signers.filter((f) => /createAdminClient|serviceClientFor/.test(read(f)));
    expect(withServiceKey).toEqual([]);
  });
});
