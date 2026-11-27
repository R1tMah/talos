// A small ZIP writer, store only (no compression: PDFs are already compressed), for
// "Download all resumes". Writes a local header before each file, then the central
// directory and the end record, with UTF-8 names (general purpose flag bit 11) and the
// CRC-32 of each file. No ZIP64: at most 65,535 files and 4 GB in all, far past what a
// folder of resumes reaches; anything bigger is refused rather than written wrong.

export interface ZipEntry {
  /** The name inside the zip, e.g. ritvik_mahapatra_resume_11_25_2026_ramp.pdf. */
  name: string;
  data: Uint8Array;
  /** Shown as the file's date when unzipped. Defaults to now. */
  modified?: Date;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (the ZIP and PNG one: reflected, polynomial 0xEDB88320). */
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** MS-DOS time and date, as ZIP stores them (local time, 2-second steps, 1980 to 2107). */
export function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, d.getFullYear()));
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return year === d.getFullYear() ? { time, date } : { time: 0, date: ((year - 1980) << 9) | (1 << 5) | 1 };
}

const MAX_U32 = 0xffffffff;
const UTF8 = 0x0800;

/** A plain file name: no folders, no "..", nothing a zip tool would put outside the folder. */
function checkName(name: string) {
  if (!name || name.length > 255 || /[\\/:\u0000-\u001f]/.test(name) || name === "." || name === "..") {
    throw new Error("zip: bad file name");
  }
}

/**
 * The zip's bytes, as parts to hand to `new Blob(parts)` (so each file's data isn't
 * copied again). Names must be unique.
 */
export function zipParts(entries: ZipEntry[]): Uint8Array[] {
  if (entries.length > 0xffff) throw new Error("zip: too many files");
  const enc = new TextEncoder();
  const seen = new Set<string>();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    checkName(e.name);
    if (seen.has(e.name)) throw new Error("zip: duplicate file name");
    seen.add(e.name);
    const name = enc.encode(e.name);
    const size = e.data.length;
    if (size > MAX_U32 || offset + 30 + name.length + size > MAX_U32) throw new Error("zip: too large");
    const crc = crc32(e.data);
    const { time, date } = dosDateTime(e.modified ?? new Date());

    const local = new Uint8Array(30 + name.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true); // local file header signature
    l.setUint16(4, 20, true); // version needed (2.0)
    l.setUint16(6, UTF8, true);
    l.setUint16(8, 0, true); // method: stored
    l.setUint16(10, time, true);
    l.setUint16(12, date, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, size, true); // compressed size
    l.setUint32(22, size, true); // uncompressed size
    l.setUint16(26, name.length, true);
    l.setUint16(28, 0, true); // extra field length
    local.set(name, 30);

    const cd = new Uint8Array(46 + name.length);
    const c = new DataView(cd.buffer);
    c.setUint32(0, 0x02014b50, true); // central directory header signature
    c.setUint16(4, 20, true); // version made by (2.0, MS-DOS attributes)
    c.setUint16(6, 20, true); // version needed
    c.setUint16(8, UTF8, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, size, true);
    c.setUint32(24, size, true);
    c.setUint16(28, name.length, true);
    c.setUint16(30, 0, true); // extra
    c.setUint16(32, 0, true); // comment
    c.setUint16(34, 0, true); // disk number start
    c.setUint16(36, 0, true); // internal attributes
    c.setUint32(38, 0, true); // external attributes
    c.setUint32(42, offset, true); // where the local header starts
    cd.set(name, 46);

    parts.push(local, e.data);
    central.push(cd);
    offset += local.length + size;
  }

  const cdSize = central.reduce((n, p) => n + p.length, 0);
  if (offset + cdSize + 22 > MAX_U32) throw new Error("zip: too large");
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); // end of central directory signature
  v.setUint16(4, 0, true); // this disk
  v.setUint16(6, 0, true); // disk with the central directory
  v.setUint16(8, entries.length, true);
  v.setUint16(10, entries.length, true);
  v.setUint32(12, cdSize, true);
  v.setUint32(16, offset, true);
  v.setUint16(20, 0, true); // comment length
  return [...parts, ...central, end];
}

/** The zip as a Blob for a download. */
export const zipBlob = (entries: ZipEntry[]) => new Blob(zipParts(entries) as BlobPart[], { type: "application/zip" });
