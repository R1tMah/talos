"use client";

import { documentFileUrl } from "@/lib/documents/documentFileUrl";
import { opensInBrowser } from "@/lib/jobAttachments";

/**
 * Opens a job's document file through a 60-second signed link: in a new tab when the browser
 * shows that type, otherwise (or with `download`) as a download under its own name. The tab
 * is opened during the tap, before the link is fetched, so mobile Safari doesn't block it.
 */
export async function openDocumentFile(file: { path: string; fileName: string | null; fileType: string | null }, download = false): Promise<boolean> {
  const tab = !download && opensInBrowser(file.fileType) ? window.open("", "_blank") : null;
  const got = await documentFileUrl(file, { download });
  if (!got) {
    tab?.close();
    return false;
  }
  if (tab) {
    tab.opener = null;
    tab.location.href = got.url;
  } else {
    window.location.assign(got.url);
  }
  return true;
}
