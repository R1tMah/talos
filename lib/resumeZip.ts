// "Download all resumes": fetching every live resume PDF and zipping them under their saved
// names, in the browser. No Supabase import here, so the loop is unit-tested with a fake
// fetch; lib/resumeData.ts supplies the real one (Storage download, owner-only).

import { PDF_NAME_PREFIX } from "./resume";
import { zipBlob, type ZipEntry } from "./zip";

export interface ZipSource {
  id: string;
  /** The saved name, e.g. ritvik_mahapatra_resume_11_25_2026_ramp.pdf. */
  name: string;
  path: string;
  created: string;
}

/** ritvik_mahapatra_resumes_11_26_2026.zip for "2026-11-26" (the owner's date). */
export function resumesZipName(day: string): string {
  const [y, m, d] = day.split("-");
  return `${PDF_NAME_PREFIX}s_${m}_${d}_${y}.zip`;
}

export interface FetchProgress {
  done: number;
  total: number;
}

export interface FetchOutcome {
  /** Fetched bytes by file id (including any passed in from an earlier try). */
  got: Map<string, Uint8Array>;
  /** Files that failed this time, in list order. */
  failed: ZipSource[];
}

/**
 * Fetches each file not already in `have`, a few at a time, reporting "done of total" as
 * each one finishes (success or not). A failure is recorded, never skipped silently.
 */
export async function fetchAll(
  files: ZipSource[],
  fetchOne: (path: string) => Promise<Uint8Array | null>,
  onProgress: (p: FetchProgress) => void,
  have: Map<string, Uint8Array> = new Map(),
  parallel = 3,
): Promise<FetchOutcome> {
  const got = new Map(have);
  const todo = files.filter((f) => !got.has(f.id));
  const bad = new Set<string>();
  let done = files.length - todo.length;
  onProgress({ done, total: files.length });
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const f = todo[next++];
      let bytes: Uint8Array | null = null;
      try {
        bytes = await fetchOne(f.path);
      } catch {
        bytes = null;
      }
      if (bytes) got.set(f.id, bytes);
      else bad.add(f.id);
      done++;
      onProgress({ done, total: files.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, worker));
  return { got, failed: files.filter((f) => bad.has(f.id)) };
}

/** The zip of every file that was fetched, in list order, each under its saved name. */
export function buildResumesZip(files: ZipSource[], got: Map<string, Uint8Array>): Blob {
  const entries: ZipEntry[] = [];
  const used = new Set<string>();
  for (const f of files) {
    const data = got.get(f.id);
    if (!data) continue;
    // pdf_name is unique in the database; this only guards a zip tool against a repeat.
    let name = f.name;
    for (let n = 2; used.has(name); n++) name = f.name.replace(/\.pdf$/, "") + `_${n}.pdf`;
    used.add(name);
    entries.push({ name, data, modified: new Date(f.created) });
  }
  return zipBlob(entries);
}
