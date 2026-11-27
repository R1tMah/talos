// The store-only ZIP writer behind "Download all resumes" (lib/zip.ts): CRC-32 against
// known values, the byte layout of each record, and a round trip through a minimal reader
// written here from the ZIP spec (APPNOTE 4.3), which walks the end record, the central
// directory and the local headers and checks they agree.

import { describe, expect, it } from "vitest";
import { crc32, dosDateTime, zipBlob, zipParts, type ZipEntry } from "@/lib/zip";

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, at), (at += p.length);
  return out;
}

interface Read {
  name: string;
  data: Uint8Array;
  crc: number;
  flags: number;
  method: number;
  time: number;
  date: number;
}

/** Reads a zip the way an unzip tool does: from the end record backwards. */
function readZip(z: Uint8Array): Read[] {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const eocd = z.length - 22; // no comment
  expect(v.getUint32(eocd, true)).toBe(0x06054b50);
  expect(v.getUint16(eocd + 4, true)).toBe(0);
  expect(v.getUint16(eocd + 6, true)).toBe(0);
  const count = v.getUint16(eocd + 8, true);
  expect(v.getUint16(eocd + 10, true)).toBe(count);
  const cdSize = v.getUint32(eocd + 12, true);
  const cdStart = v.getUint32(eocd + 16, true);
  expect(cdStart + cdSize).toBe(eocd);
  expect(v.getUint16(eocd + 20, true)).toBe(0);

  const out: Read[] = [];
  let p = cdStart;
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const time = v.getUint16(p + 12, true);
    const date = v.getUint16(p + 14, true);
    const crc = v.getUint32(p + 16, true);
    const csize = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true);
    const xlen = v.getUint16(p + 30, true);
    const clen = v.getUint16(p + 32, true);
    const at = v.getUint32(p + 42, true);
    const name = dec.decode(z.subarray(p + 46, p + 46 + nlen));
    expect(csize).toBe(usize);

    // The local header says the same thing.
    expect(v.getUint32(at, true)).toBe(0x04034b50);
    expect(v.getUint16(at + 6, true)).toBe(flags);
    expect(v.getUint16(at + 8, true)).toBe(method);
    expect(v.getUint16(at + 10, true)).toBe(time);
    expect(v.getUint16(at + 12, true)).toBe(date);
    expect(v.getUint32(at + 14, true)).toBe(crc);
    expect(v.getUint32(at + 18, true)).toBe(csize);
    expect(v.getUint32(at + 22, true)).toBe(usize);
    const lnlen = v.getUint16(at + 26, true);
    const lxlen = v.getUint16(at + 28, true);
    expect(dec.decode(z.subarray(at + 30, at + 30 + lnlen))).toBe(name);
    const start = at + 30 + lnlen + lxlen;
    const data = z.slice(start, start + csize);
    expect(crc32(data)).toBe(crc);

    out.push({ name, data, crc, flags, method, time, date });
    p += 46 + nlen + xlen + clen;
  }
  expect(p).toBe(eocd);
  return out;
}

describe("crc32", () => {
  it("matches the standard check values", () => {
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
    expect(crc32(enc.encode("The quick brown fox jumps over the lazy dog"))).toBe(0x414fa339);
    expect(crc32(new Uint8Array([0]))).toBe(0xd202ef8d);
  });

  it("is unsigned for inputs whose CRC has the top bit set", () => {
    const c = crc32(enc.encode("a"));
    expect(c).toBe(0xe8b7be43);
    expect(c).toBeGreaterThan(0);
  });
});

describe("dosDateTime", () => {
  it("packs local time in 2-second steps", () => {
    const { time, date } = dosDateTime(new Date(2026, 10, 25, 14, 30, 59));
    expect(time).toBe((14 << 11) | (30 << 5) | 29);
    expect(date).toBe(((2026 - 1980) << 9) | (11 << 5) | 25);
  });
  it("clamps a date before 1980 to the earliest a zip can hold", () => {
    expect(dosDateTime(new Date(1970, 0, 1))).toEqual({ time: 0, date: (1 << 5) | 1 });
  });
});

describe("zipParts", () => {
  const when = new Date(2026, 10, 25, 9, 15, 0);
  const pdf = (s: string) => enc.encode(`%PDF-1.7\n${s}\n%%EOF\n`);
  const entries: ZipEntry[] = [
    { name: "ritvik_mahapatra_resume_11_25_2026_ramp.pdf", data: pdf("ramp"), modified: when },
    { name: "ritvik_mahapatra_resume_11_25_2026_ramp_2.pdf", data: pdf("ramp two"), modified: when },
    { name: "ritvik_mahapatra_resume_03_04_2026_at_t.pdf", data: new Uint8Array(0), modified: when },
    // Not a name the app makes, but UTF-8 names must survive.
    { name: "résumé_東京.pdf", data: pdf("utf8"), modified: when },
  ];
  const z = concat(zipParts(entries));

  it("round-trips every file, in order, with its name and bytes", () => {
    const got = readZip(z);
    expect(got.map((g) => g.name)).toEqual(entries.map((e) => e.name));
    got.forEach((g, i) => expect(Array.from(g.data)).toEqual(Array.from(entries[i].data)));
  });

  it("stores without compression, flags UTF-8 names, and keeps the date", () => {
    const { time, date } = dosDateTime(when);
    for (const g of readZip(z)) {
      expect(g.method).toBe(0);
      expect(g.flags).toBe(0x0800);
      expect(g.time).toBe(time);
      expect(g.date).toBe(date);
    }
  });

  it("is exactly headers + data + central directory + end record in size", () => {
    const names = entries.reduce((n, e) => n + enc.encode(e.name).length, 0);
    const data = entries.reduce((n, e) => n + e.data.length, 0);
    expect(z.length).toBe(entries.length * (30 + 46) + 2 * names + data + 22);
  });

  it("starts with a local header and an empty zip is just the end record", () => {
    expect(Array.from(z.subarray(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const empty = concat(zipParts([]));
    expect(empty.length).toBe(22);
    expect(readZip(empty)).toEqual([]);
  });

  it("refuses duplicate names and names with folders or ..", () => {
    const d = pdf("x");
    expect(() => zipParts([{ name: "a.pdf", data: d }, { name: "a.pdf", data: d }])).toThrow(/duplicate/);
    for (const name of ["", "../a.pdf", "x/a.pdf", "x\\a.pdf", "/a.pdf", "..", "a\u0000.pdf", "C:a.pdf"]) {
      expect(() => zipParts([{ name, data: d }]), name).toThrow(/bad file name/);
    }
  });

  it("makes a zip Blob", async () => {
    const b = zipBlob(entries);
    expect(b.type).toBe("application/zip");
    const bytes = new Uint8Array(await b.arrayBuffer());
    expect(readZip(bytes).length).toBe(entries.length);
  });
});
