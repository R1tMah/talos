import { describe, expect, it, vi } from "vitest";
import { renderLetter } from "@/lib/email/letter";
import { mimeMessage } from "@/lib/google/gmail";
import { letterEmailPictures } from "@/lib/letterPictures";
import {
  bindPictureMarkers, draftPictureNumbers, insertPictureMarker, keepPictureMarkers, letterParts, letterPlainText, ownPicture, picturePath, postponeProblem,
  removePictureMarker, sealProblem, stripFutureMeChrome, unlockAt, untilText, writtenAt,
} from "@/lib/letters";

const now = new Date(2026, 10, 6, 22, 32, 15); // Nov 6, 10:32:15 PM

describe("Future letters: when they unlock", () => {
  it("unlocks on its date at the time of day it was sealed", () => {
    expect(unlockAt("2027-11-06", now)).toEqual(new Date(2027, 10, 6, 22, 32, 15));
  });

  it("dates an imported letter on its day, never in the future", () => {
    expect(writtenAt("2024-01-01", now)).toEqual(new Date(2024, 0, 1, 22, 32, 15));
    expect(writtenAt(null, now)).toBe(now);
  });

  it("only seals letters that unlock later", () => {
    const ok = { body: "hi", deliverDate: "2026-11-07", writtenDate: null };
    expect(sealProblem(ok, now)).toBeNull();
    // Same day: the unlock time is now, which isn't later.
    expect(sealProblem({ ...ok, deliverDate: "2026-11-06" }, now)).toMatch(/later date/);
    expect(sealProblem({ ...ok, deliverDate: "2026-11-01" }, now)).toMatch(/later date/);
    expect(sealProblem({ ...ok, body: "   " }, now)).toMatch(/empty/);
    expect(sealProblem({ ...ok, deliverDate: "" }, now)).toMatch(/Pick when/);
  });

  it("postpones, never brings forward", () => {
    const at = new Date(2027, 0, 1, 9, 0);
    expect(postponeProblem(at, "2027-02-01")).toBeNull();
    expect(postponeProblem(at, "2027-01-01")).toMatch(/later/);
    expect(postponeProblem(at, "2026-12-31")).toMatch(/later/);
    expect(postponeProblem(at, "")).toMatch(/Pick/);
  });

  it("says how far off a letter is", () => {
    const d = (days: number) => new Date(now.getTime() + days * 86_400_000);
    expect(untilText(d(1), now)).toBe("tomorrow");
    expect(untilText(d(10), now)).toBe("in 10 days");
    expect(untilText(d(120), now)).toBe("in 4 months");
    expect(untilText(d(365 * 3), now)).toBe("in 3 years");
  });
});

describe("Future letters: pasting a FutureMe page", () => {
  const footer = "\n\nShare letter\nGenerate a unique URL where your friends and family can read your letter.\n\nPrivacy\nThis letter is currently not visible to the public.\n\nHome\nSupport\n";

  it("cuts the share panel and footer, keeping the letter", () => {
    expect(stripFutureMeChrome(`Dear me,\n\nHello.\n\nThanks,\nMe${footer}`)).toBe("Dear me,\n\nHello.\n\nThanks,\nMe");
  });

  it("cuts the page header above the letter too", () => {
    const head = "Write a Letter to the Future\nSign Out\nTime Travelling — almost 3 years\n\nA letter from May 27th, 2024\nMay 27, 2024\nMay 27, 2027\n\n3733 words\n\nRecipients:  \nme@example.com\nVisibility:  \nPrivate\n";
    expect(stripFutureMeChrome(`${head}Dear FutureMe,\n\nHello.${footer}`)).toBe("Dear FutureMe,\n\nHello.");
  });

  it("leaves a letter without the panel alone, even one that says 'share letter'", () => {
    const own = "Dear me,\nShare letter\nwith Rohan someday.";
    expect(stripFutureMeChrome(own)).toBe(own);
  });
});

describe("Future letters: the email", () => {
  it("keeps the words as written and escapes them in HTML", () => {
    const mail = renderLetter({ body: "Dear me,\n\nAre you <still> coding?", written_at: "2024-01-01T17:00:00Z" }, "America/New_York", "https://talos.app");
    expect(mail.subject).toBe("A letter from you, written Monday, January 1, 2024");
    expect(mail.text).toContain("Dear me,\n\nAre you <still> coding?");
    expect(mail.html).toContain("Are you &lt;still&gt; coding?");
    expect(mail.html).not.toContain("<still>");
    expect(mail.html).toContain("https://talos.app/tabs/letters");
  });
});

const ID = "0b1c2d3e-4f50-4617-8899-aabbccddeeff";
const PIC = `${ID}/1a2b3c4d-0000-4000-8000-000000000001.jpg`;
const PIC2 = `${ID}/1a2b3c4d-0000-4000-8000-000000000002.jpg`;
const WRITER = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
/** Sealed since folders are per user: the writer's folder first. */
const MINE = `${WRITER}/${ID}/1a2b3c4d-0000-4000-8000-000000000003.jpg`;

describe("Future letters: pictures in the body", () => {
  it("splits a body into text and pictures, the picture's own line breaks dropped", () => {
    expect(letterParts(`Dear me,\n[[picture:${PIC}]]\nLook at this.`)).toEqual([
      { kind: "text", text: "Dear me," },
      { kind: "picture", path: PIC },
      { kind: "text", text: "Look at this." },
    ]);
    expect(letterParts(`[[picture:${PIC}]]\n[[picture:${PIC2}]]`)).toEqual([
      { kind: "picture", path: PIC },
      { kind: "picture", path: PIC2 },
    ]);
    expect(letterParts("Just words.\n\nTwo paragraphs.")).toEqual([{ kind: "text", text: "Just words.\n\nTwo paragraphs." }]);
  });

  it("keeps a malformed marker as text", () => {
    for (const bad of [
      "[[picture:1]]",
      "[[picture:not-a-uuid/x.jpg]]",
      `[[picture:${ID}/x.png]]`,
      `[[picture:${ID}/a/b.jpg]]`,
      `[[picture:${ID}/x.jpg]`,
      `[[picture: ${ID}/x.jpg]]`,
      `[[picture:${ID}/../x.jpg]]`,
    ]) {
      expect(letterParts(`a\n${bad}\nb`)).toEqual([{ kind: "text", text: `a\n${bad}\nb` }]);
    }
  });

  it("knows a letter's own pictures from another letter's", () => {
    expect(ownPicture(ID, PIC)).toBe(true);
    expect(ownPicture("11111111-2222-4333-8444-555555555555", PIC)).toBe(false);
  });

  it("reads a marker in the writer's folder, and the server takes only the writer's", () => {
    expect(letterParts(`a\n[[picture:${MINE}]]\nb`)).toEqual([{ kind: "text", text: "a" }, { kind: "picture", path: MINE }, { kind: "text", text: "b" }]);
    expect(ownPicture(ID, MINE)).toBe(true);
    expect(ownPicture(ID, MINE, WRITER)).toBe(true);
    // Someone else's folder for this letter id, or the writer's folder for another letter.
    expect(ownPicture(ID, MINE, "0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d")).toBe(false);
    expect(ownPicture("11111111-2222-4333-8444-555555555555", MINE, WRITER)).toBe(false);
    // An old path stays the letter's own, whoever the writer.
    expect(ownPicture(ID, PIC, WRITER)).toBe(true);
    expect(letterPlainText(`[[picture:${MINE}]]`)).toBe("[picture]");
  });

  it("uploads a new picture into the writer's folder, which the letter then shows", () => {
    const path = picturePath(WRITER, ID, "1a2b3c4d-0000-4000-8000-000000000003");
    expect(path).toBe(MINE);
    expect(ownPicture(ID, path, WRITER)).toBe(true);
    expect(letterParts(`[[picture:${path}]]`)).toEqual([{ kind: "picture", path }]);
  });

  it("shows [picture] where only text is shown", () => {
    expect(letterPlainText(`a\n[[picture:${PIC}]]\nb [[picture:1]]`)).toBe("a\n[picture]\nb [[picture:1]]");
  });
});

describe("Future letters: the writer's picture markers", () => {
  it("inserts a marker on its own line at the cursor", () => {
    expect(insertPictureMarker("", 0, 1)).toEqual({ body: "[[picture:1]]\n", cursor: 14 });
    expect(insertPictureMarker("Hello world", 5, 2)).toEqual({ body: "Hello\n[[picture:2]]\n world", cursor: 20 });
    expect(insertPictureMarker("Line\n", 5, 3)).toEqual({ body: "Line\n[[picture:3]]\n", cursor: 19 });
    // Just before a line break: the caret goes past it, to the start of the next line.
    expect(insertPictureMarker("Line\nnext", 4, 1)).toEqual({ body: "Line\n[[picture:1]]\nnext", cursor: 19 });
    // No cursor yet (never focused) or out of range: the end.
    expect(insertPictureMarker("abc", -1, 1).body).toBe("abc\n[[picture:1]]\n");
    expect(insertPictureMarker("abc", 99, 1).body).toBe("abc\n[[picture:1]]\n");
  });

  it("removes a marker with its line, and only that picture's", () => {
    expect(removePictureMarker("a\n[[picture:1]]\nb", 1)).toBe("a\nb");
    expect(removePictureMarker("[[picture:1]]\n", 1)).toBe("");
    expect(removePictureMarker("a\n[[picture:1]]", 1)).toBe("a");
    expect(removePictureMarker("a [[picture:1]] b", 1)).toBe("a  b");
    expect(removePictureMarker("[[picture:1]]\n[[picture:12]]\n", 1)).toBe("[[picture:12]]\n");
    expect(removePictureMarker("no markers", 3)).toBe("no markers");
  });

  it("insert then remove gives the text back", () => {
    const start = "Dear me,\nthis is it.";
    const { body } = insertPictureMarker(start, 8, 4);
    expect(removePictureMarker(body, 4)).toBe(start);
  });

  it("finds the pictures still in the text, and binds them to their files on sealing", () => {
    const body = "a\n[[picture:1]]\nb\n[[picture:3]]\n[[picture:9]]";
    expect(draftPictureNumbers(body)).toEqual(new Set([1, 3, 9]));
    const bound = bindPictureMarkers(body, new Map([[1, PIC], [3, PIC2]]));
    expect(bound).toBe(`a\n[[picture:${PIC}]]\nb\n[[picture:${PIC2}]]\n[[picture:9]]`);
    expect(letterParts(bound).filter((p) => p.kind === "picture")).toHaveLength(2);
  });
});

describe("Future letters: the email with pictures", () => {
  const letter = { body: `Dear me,\n[[picture:${PIC}]]\nAnd <this>:\n[[picture:${PIC2}]]`, written_at: "2024-01-01T17:00:00Z" };

  it("puts each attached picture in place by cid, and says when one is missing", () => {
    const mail = renderLetter(letter, "America/New_York", "https://talos.app", new Map([[PIC, "picture-1@talos"]]));
    expect(mail.html).toContain('<img src="cid:picture-1@talos"');
    expect(mail.html.indexOf("Dear me,")).toBeLessThan(mail.html.indexOf("cid:picture-1@talos"));
    expect(mail.html.indexOf("cid:picture-1@talos")).toBeLessThan(mail.html.indexOf("And &lt;this&gt;:"));
    expect(mail.html).toContain("[picture unavailable]");
    expect(mail.html).not.toContain("[[picture:");
    expect(mail.text).toContain("Dear me,\n[picture]\nAnd <this>:\n[picture unavailable]");
    expect(mail.text).not.toContain("[[picture:");
  });

  it("without attachments every picture reads unavailable", () => {
    const mail = renderLetter(letter, "America/New_York", "https://talos.app");
    expect(mail.html).not.toContain("<img");
    expect(mail.text.match(/\[picture unavailable\]/g)).toHaveLength(2);
  });
});

describe("Future letters: MIME with inline pictures", () => {
  const data = new Uint8Array(4000).map((_, i) => i % 256);
  const raw = mimeMessage("me@gmail.com", "A letter", "hi [picture]", '<p>hi</p><img src="cid:picture-1@talos">', [
    { cid: "picture-1@talos", contentType: "image/jpeg", filename: "picture-1.jpg", data },
  ]);
  const top = raw.match(/^Content-Type: multipart\/related; type="multipart\/alternative"; boundary="([^"]+)"\r$/m)?.[1];
  const alt = raw.match(/^Content-Type: multipart\/alternative; boundary="([^"]+)"\r$/m)?.[1];

  it("wraps the text and HTML alternatives and each picture in multipart/related", () => {
    expect(top).toBeTruthy();
    expect(alt).toBeTruthy();
    expect(top).not.toBe(alt);
    const relParts = raw.split(`--${top}`);
    // preamble, alternative, image, closing
    expect(relParts).toHaveLength(4);
    expect(relParts[1]).toContain(`--${alt}\r\nContent-Type: text/plain`);
    expect(relParts[1]).toContain(`--${alt}\r\nContent-Type: text/html`);
    expect(relParts[1]).toContain(`--${alt}--`);
    expect(relParts[2]).toContain("Content-Type: image/jpeg");
    expect(relParts[2]).toContain("Content-ID: <picture-1@talos>");
    expect(relParts[2]).toContain('Content-Disposition: inline; filename="picture-1.jpg"');
    expect(relParts[3].startsWith("--")).toBe(true);
    expect(raw.endsWith(`--${top}--\r\n`)).toBe(true);
  });

  it("base64s the picture in lines of at most 76 characters, decoding back to the bytes", () => {
    const body = raw.split(`--${top}`)[2].split("\r\n\r\n")[1];
    const lines = body.split("\r\n").filter(Boolean);
    expect(lines.every((l) => l.length <= 76)).toBe(true);
    expect(lines.length).toBeGreaterThan(1);
    expect(new Uint8Array(Buffer.from(lines.join(""), "base64"))).toEqual(data);
  });

  it("references the picture from the HTML by the same cid", () => {
    const html = raw.split(`--${alt}`)[2].split("\r\n\r\n")[1];
    expect(Buffer.from(html.replace(/\r\n/g, ""), "base64").toString()).toContain('src="cid:picture-1@talos"');
  });

  it("without pictures the message is the plain alternative it always was", () => {
    const plain = mimeMessage("me@gmail.com", "Hi", "t", "<p>t</p>");
    expect(plain).toMatch(/^To: me@gmail\.com\r\nFrom: TALOS <me@gmail\.com>\r\nSubject: Hi\r\nMIME-Version: 1\.0\r\nContent-Type: multipart\/alternative; boundary="talos-[a-z0-9]+"\r\n\r\n--/);
    expect(plain).not.toContain("multipart/related");
  });
});

describe("Future letters: pictures survive the FutureMe strip", () => {
  const head = "Write a Letter to the Future\nSign Out\n\nRecipients:  \nme@example.com\nVisibility:  \nPrivate\n";
  const footer = "\n\nShare letter\nGenerate a unique URL where your friends and family can read your letter.\n\nHome\n";

  it("puts back a picture added after the pasted page's footer", () => {
    const body = insertPictureMarker(`Dear me,\nhello.${footer}`, -1, 1).body;
    const stripped = stripFutureMeChrome(body);
    expect(draftPictureNumbers(stripped).size).toBe(0);
    expect(keepPictureMarkers(body, stripped)).toBe("Dear me,\nhello.\n[[picture:1]]");
  });

  it("puts back one added above the page's header, and keeps those inside the letter where they are", () => {
    const body = `[[picture:1]]\n${head}Dear me,\n[[picture:2]]\nbye.${footer}[[picture:3]]\n`;
    expect(keepPictureMarkers(body, stripFutureMeChrome(body))).toBe("[[picture:1]]\nDear me,\n[[picture:2]]\nbye.\n[[picture:3]]");
  });

  it("changes nothing when nothing was stripped", () => {
    const body = "a\n[[picture:1]]\n";
    expect(keepPictureMarkers(body, stripFutureMeChrome(body))).toBe(body);
  });
});

describe("Future letters: the email's pictures", () => {
  const admin = (download: (path: string) => Promise<unknown>) =>
    ({ storage: { from: () => ({ download }) } }) as unknown as Parameters<typeof letterEmailPictures>[0];

  it("attaches the letter's own pictures, and skips a failed or thrown download without failing", async () => {
    const OTHER = "11111111-2222-4333-8444-555555555555/x.jpg";
    const body = `[[picture:${PIC}]]\n[[picture:${PIC2}]]\n[[picture:${OTHER}]]\n[[picture:${ID}/thrown.jpg]]`;
    const download = vi.fn(async (path: string) => {
      if (path === PIC) return { data: new Blob([new Uint8Array([1, 2, 3])]), error: null };
      if (path === PIC2) return { data: null, error: new Error("not found") };
      throw new Error("connection dropped");
    });
    const out = await letterEmailPictures(admin(download), { id: ID, user_id: WRITER, body });
    expect([...out.cids.keys()]).toEqual([PIC]);
    expect(out.inline).toHaveLength(1);
    expect([...out.inline[0].data]).toEqual([1, 2, 3]);
    // Another letter's folder is never fetched.
    expect(download.mock.calls.map((c) => c[0])).not.toContain(OTHER);
  });

  it("fetches the writer's own folder, never another user's folder for the same letter id", async () => {
    const theirs = `0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d/${ID}/1a2b3c4d-0000-4000-8000-000000000004.jpg`;
    const download = vi.fn(async () => ({ data: new Blob([new Uint8Array([9])]), error: null }));
    const out = await letterEmailPictures(admin(download), { id: ID, user_id: WRITER, body: `[[picture:${MINE}]]\n[[picture:${theirs}]]` });
    expect(download.mock.calls.map((c) => (c as unknown[])[0])).toEqual([MINE]);
    expect([...out.cids.keys()]).toEqual([MINE]);
  });
});
