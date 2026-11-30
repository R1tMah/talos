// /api/letters/remove with the session and the service-role client faked: a deleted
// letter reports deleted even when its pictures can't go yet, its own folder is cleared
// before any backlog, and a failed seal's cleanup never touches an id a letter has used.

import { beforeEach, describe, expect, it, vi } from "vitest";

const ID = "0b1c2d3e-4f50-4617-8899-aabbccddeeff";
const OLD = "11111111-2222-4333-8444-555555555555";

const state = vi.hoisted(() => ({
  deleted: [] as string[], // ids the owner's delete returns
  deleteError: null as unknown,
  ids: new Map<string, { deleted_at: string | null; pictures_removed_at: string | null }>(),
  files: new Map<string, string[]>(), // folder -> file names
  listFails: false,
  removed: [] as string[],
}));

vi.mock("@/lib/agent/server", () => ({
  ownerDb: async () => ({
    from: () => ({
      delete: () => ({ eq: () => ({ select: async () => ({ data: state.deleteError ? null : state.deleted.map((id) => ({ id })), error: state.deleteError }) }) }),
    }),
  }),
}));

vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const f: { id?: string; pending?: boolean } = {};
      const rows = () => [...state.ids.entries()].filter(([id, r]) =>
        (f.id == null || id === f.id) && (!f.pending || (r.deleted_at != null && r.pictures_removed_at == null)));
      const q = {
        select: () => q,
        eq: (_c: string, v: string) => ((f.id = v), q),
        not: () => ((f.pending = true), q),
        is: () => q,
        order: () => q,
        // Oldest deletions first, at most n: as the real query.
        limit: async (n: number) => ({
          data: rows().sort((a, b) => String(a[1].deleted_at).localeCompare(String(b[1].deleted_at))).slice(0, n).map(([id]) => ({ id })),
          error: null,
        }),
        maybeSingle: async () => ({ data: rows()[0] ? { id: rows()[0][0], ...rows()[0][1] } : null, error: null }),
        update: (patch: { pictures_removed_at: string }) => ({
          eq: async (_c: string, id: string) => {
            Object.assign(state.ids.get(id)!, patch);
            return { error: null };
          },
        }),
      };
      return q;
    },
    storage: {
      from: () => ({
        list: async (folder: string) =>
          state.listFails ? { data: null, error: { message: "down" } } : { data: (state.files.get(folder) ?? []).map((name) => ({ id: name, name })), error: null },
        remove: async (paths: string[]) => {
          state.removed.push(...paths);
          for (const p of paths) {
            const [folder, name] = p.split("/");
            state.files.set(folder, (state.files.get(folder) ?? []).filter((n) => n !== name));
          }
          return { data: paths.map((name) => ({ name })), error: null };
        },
      }),
    },
  }),
}));

import { POST } from "@/app/api/letters/remove/route";

const call = (body: unknown) => POST(new Request("http://x/api/letters/remove", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  state.deleted = [ID];
  state.deleteError = null;
  state.ids = new Map([[ID, { deleted_at: "2026-11-29T00:00:00Z", pictures_removed_at: null }]]);
  state.files = new Map([[ID, ["a.jpg", "b.jpg"]]]);
  state.listFails = false;
  state.removed = [];
});

describe("/api/letters/remove", () => {
  it("deletes the letter and its pictures", async () => {
    const res = await call({ id: ID });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true, pending: false });
    expect(state.removed).toEqual([`${ID}/a.jpg`, `${ID}/b.jpg`]);
    expect(state.ids.get(ID)!.pictures_removed_at).not.toBeNull();
  });

  it("still reports the letter deleted when its pictures can't go yet", async () => {
    state.listFails = true;
    const res = await call({ id: ID });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true, pending: true });
    expect(state.ids.get(ID)!.pictures_removed_at).toBeNull();
  });

  it("clears this letter's folder even behind a backlog", async () => {
    for (let i = 0; i < 25; i++) state.ids.set(`${OLD.slice(0, -2)}${String(i).padStart(2, "0")}`, { deleted_at: "2026-01-01T00:00:00Z", pictures_removed_at: null });
    expect(await (await call({ id: ID })).json()).toEqual({ deleted: true, pending: false });
    expect(state.removed).toContain(`${ID}/a.jpg`);
  });

  it("a failed seal's cleanup keeps the pictures of an id a letter has used", async () => {
    const res = await call({ id: ID, discard: true });
    expect(await res.json()).toEqual({ removed: 0, kept: true });
    expect(state.removed).toEqual([]);
  });

  it("a failed seal's cleanup removes the pictures of an id never used", async () => {
    state.ids.clear();
    const res = await call({ id: ID, discard: true });
    expect(await res.json()).toEqual({ removed: 2 });
  });

  it("refuses a bad id", async () => {
    expect((await call({ id: "../x" })).status).toBe(400);
  });
});
