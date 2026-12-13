import nodemailer from "nodemailer";
import type { InlineImage } from "./InlineImage";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  inline?: InlineImage[];
}

/**
 * Sends one email through Gmail SMTP (smtp.gmail.com:465). Fails with a clear error log
 * when SMTP_USER or SMTP_PASS is missing so callers never mark an unsent message as sent.
 */
export async function sendEmail({ to, subject, text, html, inline }: EmailMessage): Promise<void> {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!user || !pass?.trim()) {
    console.error("[email] SMTP_USER or SMTP_PASS is not set");
    throw new Error("SMTP_USER or SMTP_PASS is not set");
  }
  if (!to.trim()) {
    console.error("[email] recipient email is missing");
    throw new Error("recipient email is missing");
  }
  const from = process.env.SMTP_FROM?.trim() || `TALOS <${user}>`;
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
  });
  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
    ...(inline?.length
      ? {
          attachments: inline.map((img) => ({
            filename: img.filename,
            content: Buffer.from(img.data),
            contentType: img.contentType,
            cid: img.cid,
            contentDisposition: "inline" as const,
          })),
        }
      : {}),
  });
}
