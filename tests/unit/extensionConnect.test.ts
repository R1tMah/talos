// The "Connect extension" hand-off: the manifest's fixed ID and page allowlist, the extension's
// onMessageExternal handler (extension/connect.js), and the page's helpers.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { handleExternal } from "../../extension/connect.js";
import { ALLOWED_BASES } from "../../extension/settings.js";
import { CONNECTABLE_ORIGINS } from "@/lib/extension/CONNECTABLE_ORIGINS";
import { connectExtension } from "@/lib/extension/connectExtension";
import { EXTENSION_ID } from "@/lib/extension/extensionId";
import { pingExtension } from "@/lib/extension/pingExtension";

const dir = new URL("../../extension/", import.meta.url).pathname;
const manifest = JSON.parse(readFileSync(`${dir}manifest.json`, "utf8"));
const TOKEN = `talos_ext_${"ab".repeat(32)}`;
const PROD = "https://t4l0s.vercel.app";
const OLD_PROD = "https://talos-ap6p.vercel.app";
const STAGING = "https://talos-staging.vercel.app";
const LOCAL = "http://localhost:3000";

describe("manifest", () => {
  it("has a public key, and the exported ID is the one Chrome derives from it", () => {
    expect(typeof manifest.key).toBe("string");
    expect(manifest.key).not.toMatch(/PRIVATE/);
    // Chrome's ID: the first 128 bits of SHA-256 of the DER public key, each hex digit 0-f written a-p.
    const hex = createHash("sha256").update(Buffer.from(manifest.key, "base64")).digest("hex").slice(0, 32);
    expect([...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("")).toBe(EXTENSION_ID);
  });
  it("only production (and its old address), staging and the main checkout's dev server can message the extension", () => {
    expect(manifest.externally_connectable).toEqual({ matches: [`${PROD}/*`, `${OLD_PROD}/*`, `${STAGING}/*`, `${LOCAL}/*`] });
  });
  it("the page's list of addresses that can connect is the manifest's and the add-on's", () => {
    expect(manifest.externally_connectable.matches.map((m: string) => m.replace(/\/\*$/, ""))).toEqual([...CONNECTABLE_ORIGINS]);
    expect(ALLOWED_BASES).toEqual([...CONNECTABLE_ORIGINS]);
  });
});

describe("extension: onMessageExternal", () => {
  const storage = () => ({ set: vi.fn(async () => {}) });

  it("stores a valid token and the sender's origin, and replies ok", async () => {
    for (const origin of [PROD, OLD_PROD, STAGING, LOCAL]) {
      const s = storage();
      expect(await handleExternal({ type: "connect", token: TOKEN, base: origin }, { origin }, s, "0.3.0")).toEqual({ ok: true, version: "0.3.0" });
      expect(s.set).toHaveBeenCalledWith({ base: origin, token: TOKEN });
    }
  });
  it("refuses a sender origin outside the allowlist, whatever the message claims", async () => {
    for (const sender of [{ origin: "https://evil.example" }, { origin: "http://localhost:3001" }, { url: `${PROD}/settings` }, {}, undefined]) {
      const s = storage();
      expect(await handleExternal({ type: "connect", token: TOKEN, base: PROD }, sender, s, "0.3.0")).toEqual({ ok: false, error: "origin" });
      expect(await handleExternal({ type: "ping" }, sender, s, "0.3.0")).toEqual({ ok: false, error: "origin" });
      expect(s.set).not.toHaveBeenCalled();
    }
  });
  it("refuses a malformed token", async () => {
    for (const token of ["talos_ext_short", `talos_ext_${"AB".repeat(32)}`, "", null, 42]) {
      const s = storage();
      expect(await handleExternal({ type: "connect", token, base: PROD }, { origin: PROD }, s, "0.3.0")).toEqual({ ok: false, error: "token" });
      expect(s.set).not.toHaveBeenCalled();
    }
  });
  it("refuses a base other than the sender's own origin", async () => {
    for (const base of [LOCAL, "", undefined, "https://evil.example"]) {
      const s = storage();
      expect(await handleExternal({ type: "connect", token: TOKEN, base }, { origin: PROD }, s, "0.3.0")).toEqual({ ok: false, error: "base" });
      expect(s.set).not.toHaveBeenCalled();
    }
  });
  it("answers a ping with its version and stores nothing; refuses other messages", async () => {
    const s = storage();
    expect(await handleExternal({ type: "ping" }, { origin: PROD }, s, "0.3.0")).toEqual({ ok: true, version: "0.3.0" });
    expect(await handleExternal({ type: "steal" }, { origin: PROD }, s, "0.3.0")).toEqual({ ok: false, error: "type" });
    expect(await handleExternal(null, { origin: PROD }, s, "0.3.0")).toEqual({ ok: false, error: "type" });
    expect(s.set).not.toHaveBeenCalled();
  });
  it("background.js hands every external message to handleExternal", () => {
    const bg = readFileSync(`${dir}background.js`, "utf8");
    expect(bg).toMatch(/chrome\.runtime\.onMessageExternal\.addListener\(\(message, sender, sendResponse\) => \{\n\s*handleExternal\(message, sender, chrome\.storage\.local,/);
  });
});

describe("page: pingExtension", () => {
  it("is the version on an ok reply, else null", async () => {
    expect(await pingExtension(async () => ({ ok: true, version: "0.3.0" }))).toBe("0.3.0");
    expect(await pingExtension(async () => null)).toBeNull();
    expect(await pingExtension(async () => ({ ok: false, error: "origin" }))).toBeNull();
    expect(await pingExtension(async () => "yes")).toBeNull();
  });
});

describe("page: connectExtension", () => {
  const deps = (replies: Record<string, unknown>, opts: { created?: { id: string; token: string } | null; revoke?: () => Promise<boolean> } = {}) => {
    const send = vi.fn(async (m: object) => replies[(m as { type: string }).type] ?? null);
    const createToken = vi.fn(async () => (opts.created === undefined ? { id: "row-1", token: TOKEN } : opts.created));
    const revokeToken = vi.fn(opts.revoke ?? (async () => true));
    return { send, createToken, revokeToken, base: PROD };
  };

  it("not installed: creates no token", async () => {
    const d = deps({});
    expect(await connectExtension(d)).toEqual({ status: "not_installed" });
    expect(d.createToken).not.toHaveBeenCalled();
    expect(d.send).toHaveBeenCalledTimes(1);
  });
  it("ok: sends the new token with the page's origin, revokes nothing", async () => {
    const d = deps({ ping: { ok: true, version: "0.3.0" }, connect: { ok: true } });
    expect(await connectExtension(d)).toEqual({ status: "connected", version: "0.3.0" });
    expect(d.send).toHaveBeenLastCalledWith({ type: "connect", token: TOKEN, base: PROD });
    expect(d.revokeToken).not.toHaveBeenCalled();
  });
  it("token creation fails: sends nothing", async () => {
    const d = deps({ ping: { ok: true, version: "0.3.0" } }, { created: null });
    expect(await connectExtension(d)).toEqual({ status: "create_failed" });
    expect(d.send).toHaveBeenCalledTimes(1);
  });
  it("the extension refuses or doesn't answer: the new token is revoked", async () => {
    for (const connect of [{ ok: false, error: "token" }, null, { ok: "true" }]) {
      const d = deps({ ping: { ok: true, version: "0.3.0" }, connect });
      expect(await connectExtension(d)).toEqual({ status: "send_failed", revoked: true });
      expect(d.revokeToken).toHaveBeenCalledWith("row-1");
    }
  });
  it("says so when revoking fails or throws", async () => {
    for (const revoke of [async () => false, async () => { throw new Error("offline"); }]) {
      const d = deps({ ping: { ok: true, version: "0.3.0" }, connect: null }, { revoke });
      expect(await connectExtension(d)).toEqual({ status: "send_failed", revoked: false });
    }
  });
});
