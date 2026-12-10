// Push notifications' pure decisions and payloads (lib/push): what's overdue, when a repeat
// is due, quiet hours (across midnight too), the digest once a day at its time in the
// owner's timezone, the chess baseline and new games, and what each notification says.

import { describe, expect, it } from "vitest";
import type { ChessGame } from "@/lib/chess";
import { chessPayload } from "@/lib/push/chessPayload";
import { deviceState } from "@/lib/push/deviceState";
import { digestDue } from "@/lib/push/digestDue";
import { digestPayload } from "@/lib/push/digestPayload";
import { inQuietHours } from "@/lib/push/inQuietHours";
import { isOverdue } from "@/lib/push/isOverdue";
import { newChessGames } from "@/lib/push/newChessGames";
import { overduePayload } from "@/lib/push/overduePayload";
import { repeatDue } from "@/lib/push/repeatDue";
import { urlBase64ToUint8Array } from "@/lib/push/urlBase64ToUint8Array";
import { wallClock } from "@/lib/push/wallClock";

const H = 3_600_000;
const NIGHT = { start: "22:00", end: "08:00" };
const NONE = { start: "00:00", end: "00:00" };
/** A wall-clock moment ("2026-12-10 18:00"), as wallClock() gives it. */
const wall = (s: string) => Date.parse(`${s.replace(" ", "T")}:00Z`);
const never = () => false;

describe("isOverdue", () => {
  it("is due before today, not today and not undated", () => {
    expect(isOverdue("2026-12-09", "2026-12-10")).toBe(true);
    expect(isOverdue("2026-12-10", "2026-12-10")).toBe(false);
    expect(isOverdue("2026-12-11", "2026-12-10")).toBe(false);
    expect(isOverdue(null, "2026-12-10")).toBe(false);
  });
});

describe("repeatDue", () => {
  const now = Date.parse("2026-12-10T16:00:00Z");
  it("sends a never-sent item at once", () => expect(repeatDue(null, now, 4)).toBe(true));
  it("waits the interval since the last send", () => {
    expect(repeatDue(now - 3 * H, now, 4)).toBe(false);
    expect(repeatDue(now - 4 * H, now, 4)).toBe(true);
    expect(repeatDue(now - 1 * H, now, 1)).toBe(true);
  });
  it("lets a tick a minute early count, not one five minutes early", () => {
    expect(repeatDue(now - 4 * H + 60_000, now, 4)).toBe(true);
    expect(repeatDue(now - 4 * H + 5 * 60_000, now, 4)).toBe(false);
  });
});

describe("inQuietHours", () => {
  it("covers a window crossing midnight, start included, end not", () => {
    for (const t of ["22:00", "23:30", "00:00", "03:15", "07:59"]) expect(inQuietHours(t, NIGHT), t).toBe(true);
    for (const t of ["08:00", "12:00", "21:59"]) expect(inQuietHours(t, NIGHT), t).toBe(false);
  });
  it("covers a window inside one day", () => {
    const nap = { start: "13:00", end: "14:30" };
    expect(inQuietHours("12:59", nap)).toBe(false);
    expect(inQuietHours("13:00", nap)).toBe(true);
    expect(inQuietHours("14:29", nap)).toBe(true);
    expect(inQuietHours("14:30", nap)).toBe(false);
    expect(inQuietHours("23:00", nap)).toBe(false);
  });
  it("has none when start and end are the same", () => {
    for (const t of ["00:00", "12:00", "23:59"]) expect(inQuietHours(t, NONE)).toBe(false);
  });
});

describe("wallClock", () => {
  it("reads the owner's wall clock, through daylight saving", () => {
    expect(new Date(wallClock("America/New_York", new Date("2026-12-10T23:00:00Z"))).toISOString()).toBe("2026-12-10T18:00:00.000Z");
    expect(new Date(wallClock("America/New_York", new Date("2026-07-10T22:00:00Z"))).toISOString()).toBe("2026-07-10T18:00:00.000Z");
    expect(new Date(wallClock("America/New_York", new Date("2026-12-11T03:30:00Z"))).toISOString()).toBe("2026-12-10T22:30:00.000Z");
  });
});

describe("digestDue", () => {
  it("is due at its time, keyed by that day, and not before", () => {
    expect(digestDue(wall("2026-12-10 18:00"), "18:00", NIGHT, never)).toBe("2026-12-10");
    expect(digestDue(wall("2026-12-10 17:55"), "18:00", NIGHT, never)).toBeNull();
    expect(digestDue(wall("2026-12-10 09:00"), "18:00", NIGHT, never)).toBeNull();
  });
  it("goes once a day", () => {
    const sent = (k: string) => k === "2026-12-10";
    expect(digestDue(wall("2026-12-10 18:05"), "18:00", NIGHT, sent)).toBeNull();
    expect(digestDue(wall("2026-12-11 18:00"), "18:00", NIGHT, sent)).toBe("2026-12-11");
  });
  it("still goes a little late, but not hours late", () => {
    expect(digestDue(wall("2026-12-10 19:55"), "18:00", NIGHT, never)).toBe("2026-12-10");
    expect(digestDue(wall("2026-12-10 20:05"), "18:00", NIGHT, never)).toBeNull();
  });
  it("in quiet hours, waits for them to end, under the day it was due", () => {
    expect(digestDue(wall("2026-12-10 23:00"), "23:00", NIGHT, never)).toBeNull();
    expect(digestDue(wall("2026-12-11 03:00"), "23:00", NIGHT, never)).toBeNull();
    expect(digestDue(wall("2026-12-11 08:00"), "23:00", NIGHT, never)).toBe("2026-12-10");
    expect(digestDue(wall("2026-12-11 09:30"), "23:00", NIGHT, never)).toBe("2026-12-10");
    expect(digestDue(wall("2026-12-11 10:05"), "23:00", NIGHT, never)).toBeNull();
    expect(digestDue(wall("2026-12-11 08:00"), "23:00", NIGHT, (k) => k === "2026-12-10")).toBeNull();
  });
  it("a time just after midnight belongs to its own date", () => {
    expect(digestDue(wall("2026-12-11 00:30"), "00:30", NONE, never)).toBe("2026-12-11");
  });
  it("uses the owner's timezone: 6 PM in Boston is 23:00 UTC", () => {
    const at = (iso: string) => digestDue(wallClock("America/New_York", new Date(iso)), "18:00", NIGHT, never);
    expect(at("2026-12-10T23:00:00Z")).toBe("2026-12-10");
    expect(at("2026-12-10T18:00:00Z")).toBeNull();
  });
});

const game = (end: number, extra: Partial<ChessGame> = {}): ChessGame => ({
  url: `https://www.chess.com/game/live/${end}`, end, cls: "blitz", rated: true, color: "white", outcome: "win", rating: 1200, opp: "rival", oppRating: 1190, ...extra,
});

describe("newChessGames", () => {
  it("the first run announces nothing and marks the newest game", () => {
    expect(newChessGames([game(100), game(300), game(200)], null, 1_000)).toEqual({ since: 300, fresh: [] });
  });
  it("the first run with no games marks now", () => {
    expect(newChessGames([], null, 1_000)).toEqual({ since: 1_000, fresh: [] });
  });
  it("then announces each newer game once, oldest first", () => {
    const r = newChessGames([game(100), game(400), game(300)], 200, 1_000);
    expect(r.fresh.map((g) => g.end)).toEqual([300, 400]);
    expect(r.since).toBe(400);
    expect(newChessGames([game(100), game(400), game(300)], r.since, 1_000)).toEqual({ since: 400, fresh: [] });
  });
});

describe("payloads", () => {
  it("one overdue item names it and its due day, and opens its page", () => {
    expect(overduePayload([{ id: "a", label: "Renew passport", due: "2026-12-08", url: "/tabs/applications/x" }])).toEqual({
      title: "Overdue", body: "Renew passport (due Dec 8)", tag: "overdue", url: "/tabs/applications/x",
    });
  });
  it("several overdue items go in one notification", () => {
    const p = overduePayload([
      { id: "a", label: "A", due: "2026-12-08", url: "/x" },
      { id: "b", label: "B", due: "2026-12-09", url: "/y" },
      { id: "c", label: "C", due: "2026-12-09", url: "/tabs" },
    ]);
    expect(p).toEqual({ title: "3 overdue", body: "A, B, C", tag: "overdue", url: "/tabs" });
  });
  it("long labels are clipped", () => {
    const p = overduePayload([{ id: "a", label: "x".repeat(300), due: "2026-12-08", url: "/tabs" }]);
    expect(p.body.length).toBeLessThan(150);
    expect(p.body).toContain("…");
  });
  it("the digest lists company and role, and is nothing when the list is empty", () => {
    expect(digestPayload([])).toBeNull();
    expect(digestPayload([{ company: "Stripe", position: "SWE Intern" }])).toEqual({
      title: "1 job to apply to", body: "Stripe · SWE Intern", tag: "digest", url: "/tabs/recruiting?tab=applications",
    });
    const many = digestPayload(Array.from({ length: 9 }, (_, i) => ({ company: `Co${i}`, position: "SWE" })))!;
    expect(many.title).toBe("9 jobs to apply to");
    expect(many.body.split("\n")).toHaveLength(7);
    expect(many.body).toMatch(/and 3 more$/);
  });
  it("a chess game says who, how and what time control, and opens its note", () => {
    const g = game(1_765_400_000, { opp: "hikaru", outcome: "loss", cls: "rapid" });
    expect(chessPayload(g)).toEqual({
      title: "Game vs hikaru ended (Loss, Rapid)",
      body: "Add a note?",
      tag: `chess:${g.url}`,
      url: `/tabs/chess?game=${encodeURIComponent(g.url)}&end=1765400000`,
    });
  });
});

describe("deviceState", () => {
  const base = { ios: false, standalone: false, supported: true, permission: "default" as NotificationPermission, subscribed: false };
  it("asks an iPhone in Safari to add TALOS to the Home Screen", () => {
    expect(deviceState({ ...base, ios: true, supported: false })).toBe("install");
    expect(deviceState({ ...base, ios: true, standalone: true })).toBe("off");
  });
  it("tells unsupported, blocked, on and off apart", () => {
    expect(deviceState({ ...base, supported: false })).toBe("unsupported");
    expect(deviceState({ ...base, permission: "denied", subscribed: true })).toBe("blocked");
    expect(deviceState({ ...base, permission: "granted", subscribed: true })).toBe("on");
    expect(deviceState({ ...base, permission: "granted" })).toBe("off");
    expect(deviceState({ ...base, subscribed: true })).toBe("off");
  });
});

describe("urlBase64ToUint8Array", () => {
  it("decodes URL-safe base64 without padding", () => {
    expect([...urlBase64ToUint8Array("_-8")]).toEqual([0xff, 0xef]);
  });
});
