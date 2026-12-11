import { beforeEach, describe, expect, it, vi } from "vitest";
import { wellFormed } from "@/lib/wellFormed";

// A plain function, not vi.fn: Vitest reports an error a vi.fn throws even when the code catches it.
let reply: () => Promise<unknown> = async () => ({ stop_reason: "end_turn", content: [] });
const sent: { messages: { content: string }[] }[] = [];
const create = async (body: (typeof sent)[number]) => {
  sent.push(body);
  return reply();
};
vi.mock("@/lib/agent/run", () => ({ MODEL: "m" }));
vi.mock("@/lib/claude/callClaude", () => ({ callClaude: (_db: unknown, _t: number, call: (c: unknown) => unknown) => call({ messages: { create } }) }));
const { classify } = await import("@/lib/agent/inbox");

const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const mail = (text: string) => ({ id: "1", from: "jobs@acme.com", subject: "Your application to Acme", text, date: new Date() });

describe("wellFormed", () => {
  it("keeps whole emoji and replaces half of one", () => {
    expect(wellFormed("ok 😀")).toBe("ok 😀");
    expect(wellFormed("cut 😀".slice(0, 5))).toBe("cut �");
    expect(wellFormed("\uDE00 tail")).toBe("� tail");
  });
});

describe("classify", () => {
  beforeEach(() => {
    sent.length = 0;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("never sends half an emoji, even when the email is cut in the middle of one", async () => {
    reply = async () => ({ stop_reason: "end_turn", content: [] });
    // 5,999 characters, then an emoji whose two halves straddle the 6,000 cut.
    await classify({} as never, mail("a".repeat(5999) + "😀 thanks"));
    expect(LONE.test(sent[0].messages[0].content)).toBe(false);
  });

  it("counts an email the API refuses (400) as irrelevant, so it isn't retried every scan", async () => {
    reply = async () => {
      throw Object.assign(new Error("invalid_request_error"), { status: 400 });
    };
    expect(await classify({} as never, mail("hi"))).toEqual({ kind: "irrelevant", company: null, role: null });
  });

  it("is null when the model is unreachable, to try again next scan", async () => {
    reply = async () => {
      throw Object.assign(new Error("overloaded"), { status: 529 });
    };
    expect(await classify({} as never, mail("hi"))).toBeNull();
  });
});
