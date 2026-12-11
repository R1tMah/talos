// Send feedback: what the request is cut down to, the owner's notification, the support
// number, the route (saved as the sender, pushed to the owner's devices only, saved even when
// the push fails) and the table's guarantees in its migration.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { feedbackInput, MESSAGE_MAX } from "@/lib/feedback/feedbackInput";
import { feedbackPush } from "@/lib/feedback/feedbackPush";
import { OWNER_ID } from "@/lib/ownerId";
import { supportPhone } from "@/lib/supportPhone";

describe("feedbackInput", () => {
  it("keeps the message as typed (trimmed), and only the page's path", () => {
    expect(feedbackInput({ message: "  Weight chart is blank \n", path: "/tabs/weight?token=abc#x" }, "Safari")).toEqual({
      message: "Weight chart is blank", path: "/tabs/weight", user_agent: "Safari",
    });
  });

  it("refuses an empty or too-long message instead of cutting it", () => {
    expect(feedbackInput({ message: "   " }, null)).toEqual({ error: "Write something first." });
    expect(feedbackInput(null, null)).toEqual({ error: "Write something first." });
    expect(feedbackInput({ message: 5 }, null)).toEqual({ error: "Write something first." });
    expect(feedbackInput({ message: "x".repeat(MESSAGE_MAX) }, null)).toMatchObject({ message: "x".repeat(MESSAGE_MAX) });
    expect(feedbackInput({ message: "x".repeat(MESSAGE_MAX + 1) }, null)).toEqual({ error: "Keep it under 4,000 characters." });
  });

  it("drops a page that isn't a same-site path, or is longer than the column allows", () => {
    for (const path of ["https://evil.example/x", "//evil.example", "tabs", 7, null, `/${"a".repeat(300)}`]) {
      expect(feedbackInput({ message: "hi", path }, null)).toMatchObject({ path: null });
    }
    expect(feedbackInput({ message: "hi", path: `/${"a".repeat(299)}` }, null)).toMatchObject({ path: `/${"a".repeat(299)}` });
  });

  it("clips the user agent to the column's 300", () => {
    expect(feedbackInput({ message: "hi" }, "u".repeat(500))).toMatchObject({ user_agent: "u".repeat(300) });
  });
});

describe("feedbackPush", () => {
  it("names the sender, falling back to email, then 'someone'", () => {
    expect(feedbackPush("1", { name: "Sam", email: "s@x.co" }, "hi", null).title).toBe("Feedback from Sam");
    expect(feedbackPush("1", { name: " ", email: "s@x.co" }, "hi", null).title).toBe("Feedback from s@x.co");
    expect(feedbackPush("1", { name: null, email: null }, "hi", null).title).toBe("Feedback from someone");
  });

  it("puts the message on one clipped line with the page, opens the inbox, and tags each one apart", () => {
    const p = feedbackPush("abc", { name: "Sam", email: null }, `Line one\n\nline two ${"x".repeat(300)}`, "/tabs/weight");
    expect(p.body.startsWith("Line one line two x")).toBe(true);
    expect(p.body).toMatch(/… \(\/tabs\/weight\)$/);
    expect(p.body.length).toBeLessThanOrEqual(140 + " (/tabs/weight)".length);
    expect(p).toMatchObject({ tag: "feedback:abc", url: "/settings/feedback" });
    expect(feedbackPush("abc", { name: "Sam", email: null }, "y".repeat(300), null).body).toHaveLength(180);
  });
});

describe("supportPhone", () => {
  it("is an sms: link to the digits, keeping the number as written for display", () => {
    expect(supportPhone("+1 (617) 555-0100")).toEqual({ display: "+1 (617) 555-0100", sms: "sms:+16175550100" });
  });

  it("is null (row hidden) when unset, blank or not a number", () => {
    for (const v of [undefined, "", "  ", "call me"]) expect(supportPhone(v)).toBeNull();
  });
});

describe("POST /api/feedback", () => {
  const inserted: unknown[] = [];
  const sent: { subs: unknown[]; title: string }[] = [];
  const subsQuery: [string, unknown][] = [];
  let pushFails = false;

  beforeEach(() => {
    vi.resetModules();
    inserted.length = sent.length = subsQuery.length = 0;
    pushFails = false;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "0123456789abcdef");
    vi.doMock("@/lib/sessionUser", () => ({
      sessionUser: async () => ({
        userId: "friend", email: "f@x.co", name: "Friend",
        db: { from: () => ({ insert: (row: unknown) => (inserted.push(row), { select: () => ({ single: async () => ({ data: { id: "fb1" }, error: null }) }) }) }) },
      }),
    }));
    vi.doMock("@/lib/push/vapid", () => ({ vapid: () => ({ subject: "s", publicKey: "p", privateKey: "k" }) }));
    vi.doMock("@/utils/supabase/serviceClientFor", () => ({
      serviceClientFor: () => {
        const q = {
          select: () => q,
          eq: (c: string, v: unknown) => (subsQuery.push([c, v]), q),
          is: async () => ({ data: [{ id: "d1" }], error: null }),
        };
        return { from: () => q };
      },
    }));
    vi.doMock("@/lib/push/sendPush", () => ({
      sendPush: async (_db: unknown, subs: unknown[], p: { title: string }) => {
        if (pushFails) throw new Error("push service down");
        sent.push({ subs, title: p.title });
      },
    }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.doUnmock("@/lib/sessionUser");
  });

  const post = async (body: unknown) => {
    const { POST } = await import("@/app/api/feedback/route");
    return POST(new Request("http://localhost/api/feedback", { method: "POST", body: JSON.stringify(body), headers: { "user-agent": "UA" } }));
  };

  it("saves through the sender's session and pushes only the owner's devices", async () => {
    const res = await post({ message: "Love it", path: "/watch" });
    expect(res.status).toBe(200);
    expect(inserted).toEqual([{ message: "Love it", path: "/watch", user_agent: "UA", app_version: "0123456789ab" }]);
    expect(subsQuery).toEqual([["user_id", OWNER_ID]]);
    expect(sent).toEqual([{ subs: [{ id: "d1" }], title: "Feedback from Friend" }]);
  });

  it("still reports sent when the push fails: the feedback is saved", async () => {
    pushFails = true;
    const res = await post({ message: "Broken" });
    expect(res.status).toBe(200);
    expect(inserted).toHaveLength(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("saved fb1, push failed: push service down"));
  });

  it("refuses an empty message without saving, and anyone signed out", async () => {
    expect((await post({ message: "" })).status).toBe(400);
    expect(inserted).toEqual([]);
    vi.doMock("@/lib/sessionUser", () => ({ sessionUser: async () => null }));
    vi.resetModules();
    expect((await post({ message: "hi" })).status).toBe(401);
  });
});

describe("the feedback migration", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261212160000_feedback.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");

  it("each person reads and inserts their own; the owner reads all and may only set read_at", () => {
    expect(sql).toContain("enable row level security");
    expect(sql).toMatch(/for select to authenticated\s+using \(user_id = \(select auth\.uid\(\)\) or \(select public\.is_owner\(\)\)\)/);
    expect(sql).toMatch(/for insert to authenticated\s+with check \(user_id = \(select auth\.uid\(\)\)\)/);
    expect(sql).toMatch(/for update to authenticated\s+using \(\(select public\.is_owner\(\)\)\)/);
    expect(sql).toMatch(/grant update \(read_at\) on public\.feedback to authenticated;/);
    expect(sql).not.toMatch(/grant[^;]*\bdelete\b[^;]*feedback/i);
  });

  it("a sender can't choose whose it is, who sent it, when, or mark it read", () => {
    const cols = sql.match(/grant insert \(([^)]*)\) on public\.feedback/)![1].split(",").map((c) => c.trim());
    expect(cols.sort()).toEqual(["app_version", "message", "path", "user_agent"]);
    expect(sql).toMatch(/user_id uuid not null default public\.default_user_id\(\) references auth\.users\(id\)/);
    expect(sql).toMatch(/create trigger feedback_sender before insert on public\.feedback/);
  });
});
