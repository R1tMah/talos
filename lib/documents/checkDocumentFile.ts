// No "use client": pure, so it's unit tested.

import { attachmentType, MAX_ATTACHMENT_BYTES } from "../jobAttachments";

export type DocumentFileCheck = { ok: true; type: string } | { ok: false; reason: string };

/**
 * Whether a file can go into the library, and the type to upload it as. The same types and
 * 10 MB as job attachments (the bucket uses job_attachment_types()), and the same extension
 * fallback, since phones send a DOCX or HEIC with no type or a generic one. No HTML or SVG.
 */
export function checkDocumentFile(file: { name: string; type: string; size: number }): DocumentFileCheck {
  const type = attachmentType(file);
  if (!type) return { ok: false, reason: `${file.name} can't be added: use a PDF, Word or Pages document, image, or text file.` };
  if (file.size === 0) return { ok: false, reason: `${file.name} is empty.` };
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return { ok: false, reason: `${file.name} is ${(file.size / (1024 * 1024)).toFixed(1)} MB; the limit is 10 MB.` };
  }
  return { ok: true, type };
}
