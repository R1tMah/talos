import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn(async (..._a: unknown[]) => ({ messageId: "1" }));
const createTransport = vi.fn((..._a: unknown[]) => ({ sendMail }));

vi.mock("nodemailer", () => ({
  default: { createTransport: (...a: unknown[]) => createTransport(...a) },
}));

const { sendEmail } = await import("@/lib/email/send");

const ENV = { ...process.env };

beforeEach(() => {
  process.env = { ...ENV, SMTP_USER: "talos@gmail.com", SMTP_PASS: "app-password" };
  delete process.env.SMTP_FROM;
  vi.clearAllMocks();
});

afterEach(() => {
  process.env = { ...ENV };
  vi.restoreAllMocks();
});

describe("sendEmail", () => {
  it("sends through Gmail SMTP (port 465, secure) with default TALOS <SMTP_USER> sender", async () => {
    await sendEmail({
      to: "beta@example.com",
      subject: "Subject",
      text: "Hello",
      html: "<p>Hello</p>",
      inline: [{ cid: "picture-1@talos", contentType: "image/jpeg", filename: "picture-1.jpg", data: new Uint8Array([1, 2, 3]) }],
    });

    expect(createTransport).toHaveBeenCalledWith({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: "talos@gmail.com", pass: "app-password" },
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: "TALOS <talos@gmail.com>",
      to: "beta@example.com",
      subject: "Subject",
      text: "Hello",
      html: "<p>Hello</p>",
      attachments: [
        {
          filename: "picture-1.jpg",
          content: Buffer.from([1, 2, 3]),
          contentType: "image/jpeg",
          cid: "picture-1@talos",
          contentDisposition: "inline",
        },
      ],
    });
  });

  it("uses SMTP_FROM when set", async () => {
    process.env.SMTP_FROM = "Talos Mail <noreply@example.com>";
    await sendEmail({ to: "beta@example.com", subject: "Hi", text: "t", html: "<p>t</p>" });
    expect(sendMail.mock.calls[0][0]).toMatchObject({ from: "Talos Mail <noreply@example.com>" });
  });

  it("fails cleanly and logs an error when SMTP_USER or SMTP_PASS is missing", async () => {
    const errLog = vi.spyOn(console, "error").mockImplementation(() => {});
    delete process.env.SMTP_USER;
    await expect(sendEmail({ to: "beta@example.com", subject: "Hi", text: "t", html: "<p>t</p>" })).rejects.toThrow("SMTP_USER or SMTP_PASS is not set");
    expect(createTransport).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
    expect(errLog).toHaveBeenCalled();

    errLog.mockClear();
    process.env.SMTP_USER = "talos@gmail.com";
    delete process.env.SMTP_PASS;
    await expect(sendEmail({ to: "beta@example.com", subject: "Hi", text: "t", html: "<p>t</p>" })).rejects.toThrow("SMTP_USER or SMTP_PASS is not set");
    expect(createTransport).not.toHaveBeenCalled();
    expect(errLog).toHaveBeenCalled();
  });

  it("rejects an empty recipient without connecting to SMTP", async () => {
    const errLog = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(sendEmail({ to: "  ", subject: "Hi", text: "t", html: "<p>t</p>" })).rejects.toThrow("recipient email is missing");
    expect(createTransport).not.toHaveBeenCalled();
    expect(errLog).toHaveBeenCalled();
  });
});
