// The Chrome add-on download (Settings > Chrome add-on): a zip a beta user unzips and loads
// unpacked, holding exactly the extension folder.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { extensionPackage } from "@/lib/extension/extensionPackage";

/** Reads a stored zip back through its central directory, checking each entry's CRC. */
function unzip(zip: Buffer): Map<string, Buffer> {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    expect(zip.readUInt32LE(at)).toBe(0x02014b50);
    const size = zip.readUInt32LE(at + 20), nameLen = zip.readUInt16LE(at + 28), local = zip.readUInt32LE(at + 42);
    const name = zip.subarray(at + 46, at + 46 + nameLen).toString("utf8");
    const dataAt = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(dataAt, dataAt + size);
    expect(crc32(data) >>> 0, name).toBe(zip.readUInt32LE(at + 16));
    out.set(name, data);
    at += 46 + nameLen;
  }
  return out;
}

describe("the add-on download", () => {
  const { name, zip } = extensionPackage();
  const version = JSON.parse(readFileSync("extension/manifest.json", "utf8")).version;

  it("holds every extension file, byte for byte, in one folder, named for its version", () => {
    expect(name).toBe(`talos-chrome-add-on-${version}.zip`);
    const files = unzip(zip);
    const expected = readdirSync("extension").filter((f) => !f.startsWith(".")).sort();
    expect([...files.keys()]).toEqual(expected.map((f) => `talos-chrome-add-on/${f}`));
    for (const f of expected) expect(files.get(`talos-chrome-add-on/${f}`)?.equals(readFileSync(join("extension", f))), f).toBe(true);
  });

  it("is a zip the system unzip tool reads", () => {
    let unzipTool = true;
    try {
      execFileSync("unzip", ["-v"], { stdio: "ignore" });
    } catch {
      unzipTool = false;
    }
    if (!unzipTool) return;
    const path = join(mkdtempSync(join(tmpdir(), "talos-ext-")), name);
    writeFileSync(path, zip);
    expect(execFileSync("unzip", ["-tq", path]).toString()).toMatch(/No errors/);
  });

  it("needs a session, is outside the token-only /api/extension/ path, and is traced into the deploy", () => {
    expect(readFileSync("app/api/extension-package/route.ts", "utf8")).toMatch(/if \(!\(await sessionUser\(\)\)\) return NextResponse\.json\([^)]*\{ status: 401 \}\)/);
    expect(readFileSync("next.config.ts", "utf8")).toContain('"/api/extension-package": ["./extension/**"]');
  });
});
