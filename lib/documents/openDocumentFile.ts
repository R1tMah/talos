"use client";

import { opensInBrowser } from "../jobAttachments";
import { documentFileUrl } from "./documentFileUrl";

/**
 * Opens a library or legacy file through a 60-second signed link: in a new tab when the browser
 * shows that type (and `download` isn't asked), else as a download under its own name. The tab
 * is opened during the tap, before the link is fetched, so mobile Safari doesn't block it as a
 * popup. False when the link couldn't be made.
 */
export async function openDocumentFile(
  file: { path: string; fileName: string | null; fileType: string | null; bucket?: "documents" | "resumes" | "job-attachments" },
  download = false,
): Promise<boolean> {
  const tab = !download && opensInBrowser(file.fileType) ? window.open("", "_blank") : null;
  const link = await documentFileUrl(file, { download });
  if (!link) {
    tab?.close();
    return false;
  }
  if (tab && link.opens === "preview") {
    tab.opener = null;
    tab.location.href = link.url;
  } else {
    tab?.close();
    window.location.assign(link.url);
  }
  return true;
}
