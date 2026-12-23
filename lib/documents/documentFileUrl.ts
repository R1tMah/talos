"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { opensInBrowser } from "../jobAttachments";

/**
 * A 60-second link to a library file (or, with `bucket`, a legacy resume PDF or job attachment
 * file). Types a browser shows safely (PDF, images, text) open in a tab (`opens: "preview"`);
 * the rest, or any with `download`, download under the file's own name. Null when Storage
 * refuses (another user's file, or a failed read). Works for a version that was archived or
 * removed, and for any link's snapshot path: removing is soft and the file stays.
 */
export async function documentFileUrl(
  file: { path: string; fileName: string | null; fileType: string | null; bucket?: "documents" | "resumes" | "job-attachments" },
  options: { download?: boolean } = {},
  db: SupabaseClient<Database> = createClient(),
): Promise<{ url: string; opens: "preview" | "download" } | null> {
  const { data, error } = await db.storage.from(file.bucket ?? "documents").createSignedUrl(file.path, 60);
  if (error || !data) return null;
  if (!options.download && opensInBrowser(file.fileType)) return { url: data.signedUrl, opens: "preview" };
  // Set here rather than through the SDK's `download` option, which encodes the name twice.
  const url = new URL(data.signedUrl);
  url.searchParams.set("download", file.fileName || "file");
  return { url: url.toString(), opens: "download" };
}
