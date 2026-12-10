import { preflight } from "@/lib/extension/cors";
import { handleExtension } from "@/lib/extension/http";
import { MAX_RESUME_BYTES, resumeTarget, runResumeAttach } from "@/lib/extension/resume";

/**
 * A resume PDF from an Overleaf download, attached to the job just saved with the extension.
 * The body is the PDF's bytes; ?kind= and ?id= name the job, as the capture's answer gave them.
 */
export async function POST(req: Request) {
  return handleExtension(req, (db, pdf, userId) => runResumeAttach(db, userId, resumeTarget(req.url), pdf), { pdfUpTo: MAX_RESUME_BYTES });
}

export async function OPTIONS(req: Request) {
  return preflight(req);
}
